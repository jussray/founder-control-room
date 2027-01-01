import { randomUUID } from "node:crypto";
import { supabase } from "../lib/supabaseClient.js";
import {
  assertFederatedProofReceiptMatchesInvocation,
  federatedProofReceiptFromMcpResult,
  summarizeFederatedProofReceipt,
  type FederatedMcpReceiptSummary,
} from "../proofFederation/mcpResult.js";
import { McpHttpClient } from "./client.js";
import { evaluateMcpPolicy } from "./policy.js";
import { McpRegistry } from "./registry.js";
import { assertNoSecretArguments, requestHash } from "./safety.js";
import type {
  McpCapabilitySnapshot,
  McpEvidenceInput,
  McpInvocationRequest,
  McpInvocationResult,
  McpPolicyResult,
  McpToolDefinition,
} from "./types.js";

const CAPABILITY_CACHE_MS = 5 * 60_000;

class McpInvocationBlockedError extends Error {}

interface McpEvidenceProject {
  id: string;
  repoIdentifier?: string;
}

function summarizeRequest(request: McpInvocationRequest): Record<string, unknown> {
  const serialized = JSON.stringify(request.arguments);
  return {
    argumentKeys: Object.keys(request.arguments).sort(),
    argumentBytes: Buffer.byteLength(serialized, "utf8"),
    hasMission: Boolean(request.missionId),
    hasApproval: Boolean(request.approvalId),
  };
}

function summarizeResponse(
  result: unknown,
  federatedProof?: FederatedMcpReceiptSummary,
): Record<string, unknown> {
  const serialized = JSON.stringify(result);
  return {
    type: Array.isArray(result) ? "array" : typeof result,
    bytes: Buffer.byteLength(serialized ?? "", "utf8"),
    ...(federatedProof ? { federatedProof } : {}),
  };
}

async function missionForProject(
  missionId: string,
  projectUuid: string,
  database = supabase,
): Promise<{ id: string; project_id: string }> {
  const { data, error } = await database
    .from("missions")
    .select("id, project_id")
    .eq("id", missionId)
    .maybeSingle();

  if (error) {
    throw new Error(`MCP mission lookup failed: ${error.message}`);
  }
  if (!data) {
    throw new Error(`MCP mission is not registered: ${missionId}`);
  }
  if (data.project_id !== projectUuid) {
    throw new Error(`MCP mission ${missionId} does not belong to the requested project`);
  }
  return data;
}

async function approvalForProject(
  approvalId: string,
  projectUuid: string,
  requestedMissionId?: string,
  database = supabase,
): Promise<void> {
  const { data: approval, error: approvalError } = await database
    .from("approvals")
    .select("id, mission_id, change_proposal_id")
    .eq("id", approvalId)
    .maybeSingle();

  if (approvalError) {
    throw new Error(`MCP approval lookup failed: ${approvalError.message}`);
  }
  if (!approval) {
    throw new Error(`MCP approval is not registered: ${approvalId}`);
  }

  let approvalMissionId = approval.mission_id ?? undefined;

  if (approval.change_proposal_id) {
    const { data: proposal, error: proposalError } = await database
      .from("change_proposals")
      .select("id, project_id, mission_id")
      .eq("id", approval.change_proposal_id)
      .maybeSingle();

    if (proposalError) {
      throw new Error(`MCP approval proposal lookup failed: ${proposalError.message}`);
    }
    if (!proposal) {
      throw new Error(
        `MCP approval ${approvalId} references a missing change proposal`,
      );
    }
    if (proposal.project_id !== projectUuid) {
      throw new Error(
        `MCP approval ${approvalId} does not belong to the requested project`,
      );
    }
    if (approvalMissionId && approvalMissionId !== proposal.mission_id) {
      throw new Error(
        `MCP approval ${approvalId} has inconsistent mission provenance`,
      );
    }
    approvalMissionId = approvalMissionId ?? proposal.mission_id;
  }

  if (!approvalMissionId) {
    throw new Error(
      `MCP approval ${approvalId} has no project-verifiable mission or change proposal`,
    );
  }

  await missionForProject(approvalMissionId, projectUuid, database);

  if (requestedMissionId && requestedMissionId !== approvalMissionId) {
    throw new Error(
      `MCP approval ${approvalId} does not belong to mission ${requestedMissionId}`,
    );
  }
}

async function resolveEvidenceProject(
  projectId: string,
  missionId?: string,
  approvalId?: string,
  database = supabase,
): Promise<McpEvidenceProject> {
  const { data: project, error: projectError } = await database
    .from("projects")
    .select("id,repo_identifier")
    .eq("slug", projectId)
    .maybeSingle();

  if (projectError) {
    throw new Error(`MCP evidence project lookup failed: ${projectError.message}`);
  }
  if (!project) {
    throw new Error(`MCP evidence project is not registered: ${projectId}`);
  }

  if (missionId) {
    await missionForProject(missionId, project.id, database);
  }
  if (approvalId) {
    await approvalForProject(approvalId, project.id, missionId, database);
  }

  return {
    id: project.id,
    repoIdentifier:
      typeof project.repo_identifier === "string" && project.repo_identifier.trim()
        ? project.repo_identifier.trim()
        : undefined,
  };
}

export async function validateEvidenceReferences(
  projectId: string,
  missionId?: string,
  approvalId?: string,
  database = supabase,
): Promise<string> {
  const project = await resolveEvidenceProject(projectId, missionId, approvalId, database);
  return project.id;
}

async function writeEvidence(
  input: McpEvidenceInput,
  projectUuid: string,
  database = supabase,
): Promise<string> {
  const evidenceId = randomUUID();
  const { error } = await database.from("mcp_tool_calls").insert({
    id: evidenceId,
    project_id: projectUuid,
    mission_id: input.missionId ?? null,
    approval_id: input.approvalId ?? null,
    server_id: input.serverId,
    tool_name: input.toolName,
    risk: input.risk,
    policy_decision: input.policyDecision,
    status: input.status,
    request_hash: input.requestHash,
    request_summary: input.requestSummary,
    response_summary: input.responseSummary ?? {},
    duration_ms: input.durationMs ?? null,
    estimated_cost_usd: input.estimatedCostUsd ?? 0,
    error_code: input.errorCode ?? null,
  });

  if (error) throw new Error(`MCP evidence write failed: ${error.message}`);
  return evidenceId;
}

export class McpHub {
  private readonly cache = new Map<string, McpCapabilitySnapshot>();

  constructor(
    private readonly registry = new McpRegistry(),
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly database = supabase,
  ) {}

  listServers() {
    return this.registry.publicView(this.env);
  }

  private cacheKey(serverId: string, projectId: string): string {
    return `${serverId}:${projectId}`;
  }

  async discoverCapabilities(
    serverId: string,
    projectId: string,
    force = false,
    existingClient?: McpHttpClient,
  ): Promise<McpCapabilitySnapshot> {
    const server = this.registry.get(serverId);
    const probe = evaluateMcpPolicy({
      server,
      projectId,
      toolName: server.allowedToolPatterns[0] ?? "list_tools",
      env: this.env,
    });
    if (probe.decision !== "allow") throw new Error(probe.reason);

    const key = this.cacheKey(serverId, projectId);
    const cached = this.cache.get(key);
    if (!force && cached && Date.parse(cached.expiresAt) > Date.now()) {
      return cached;
    }

    const client = existingClient ?? new McpHttpClient(server, this.env);
    const tools = await client.listTools();
    const discoveredAt = new Date();
    const snapshot: McpCapabilitySnapshot = {
      serverId,
      projectId,
      tools,
      discoveredAt: discoveredAt.toISOString(),
      expiresAt: new Date(
        discoveredAt.getTime() + CAPABILITY_CACHE_MS,
      ).toISOString(),
    };
    this.cache.set(key, snapshot);
    return snapshot;
  }

  async preview(request: McpInvocationRequest): Promise<{
    policy: McpPolicyResult;
    discovered: boolean;
    evidenceId: string;
  }> {
    assertNoSecretArguments(request.arguments);
    const evidenceProject = await resolveEvidenceProject(
      request.projectId,
      request.missionId,
      request.approvalId,
      this.database,
    );
    const server = this.registry.get(request.serverId);
    const policy = evaluateMcpPolicy({
      server,
      projectId: request.projectId,
      toolName: request.toolName,
      env: this.env,
    });
    const hash = requestHash({
      serverId: request.serverId,
      projectId: request.projectId,
      toolName: request.toolName,
      arguments: request.arguments,
    });
    const evidenceId = await writeEvidence({
      projectId: request.projectId,
      missionId: request.missionId,
      approvalId: request.approvalId,
      serverId: request.serverId,
      toolName: request.toolName,
      risk: policy.risk,
      policyDecision: policy.decision,
      status: policy.decision === "allow" ? "previewed" : "blocked",
      requestHash: hash,
      requestSummary: summarizeRequest(request),
      estimatedCostUsd: 0,
    }, evidenceProject.id, this.database);

    return {
      policy,
      discovered: false,
      evidenceId,
    };
  }

  async invoke(request: McpInvocationRequest): Promise<McpInvocationResult> {
    assertNoSecretArguments(request.arguments);
    const evidenceProject = await resolveEvidenceProject(
      request.projectId,
      request.missionId,
      request.approvalId,
      this.database,
    );
    const server = this.registry.get(request.serverId);
    let policy = evaluateMcpPolicy({
      server,
      projectId: request.projectId,
      toolName: request.toolName,
      env: this.env,
    });
    const hash = requestHash({
      serverId: request.serverId,
      projectId: request.projectId,
      toolName: request.toolName,
      arguments: request.arguments,
    });

    if (policy.decision !== "allow") {
      const evidenceId = await writeEvidence({
        projectId: request.projectId,
        missionId: request.missionId,
        approvalId: request.approvalId,
        serverId: request.serverId,
        toolName: request.toolName,
        risk: policy.risk,
        policyDecision: policy.decision,
        status: "blocked",
        requestHash: hash,
        requestSummary: summarizeRequest(request),
        estimatedCostUsd: 0,
      }, evidenceProject.id, this.database);
      throw new Error(`MCP invocation blocked (${evidenceId}): ${policy.reason}`);
    }

    const started = Date.now();
    try {
      const client = new McpHttpClient(server, this.env);
      // Do not reuse cached metadata or switch sessions at the effect boundary.
      const capabilities = await this.discoverCapabilities(
        request.serverId,
        request.projectId,
        true,
        client,
      );
      const tool = capabilities.tools.find(
        (candidate) => candidate.name === request.toolName,
      );
      if (!tool) {
        throw new Error(
          `Tool ${request.toolName} was not advertised by ${request.serverId}`,
        );
      }

      policy = evaluateMcpPolicy({
        server,
        projectId: request.projectId,
        toolName: request.toolName,
        tool,
        env: this.env,
      });
      if (policy.decision !== "allow") {
        const evidenceId = await writeEvidence({
          projectId: request.projectId,
          missionId: request.missionId,
          approvalId: request.approvalId,
          serverId: request.serverId,
          toolName: request.toolName,
          risk: policy.risk,
          policyDecision: policy.decision,
          status: "blocked",
          requestHash: hash,
          requestSummary: summarizeRequest(request),
          durationMs: Date.now() - started,
          estimatedCostUsd: 0,
        }, evidenceProject.id, this.database);
        throw new McpInvocationBlockedError(
          `MCP invocation blocked (${evidenceId}) after capability discovery: ${policy.reason}`,
        );
      }

      const result = await client.callTool(request.toolName, request.arguments);
      const federatedReceipt = federatedProofReceiptFromMcpResult(result);
      if (federatedReceipt) {
        assertFederatedProofReceiptMatchesInvocation(federatedReceipt, {
          serverId: server.id,
          provider: server.federatedProof?.provider,
          allowedScopes: server.federatedProof?.allowedScopes,
          expectedRepository: evidenceProject.repoIdentifier,
          arguments: request.arguments,
        });
      }
      const federatedProof = federatedReceipt
        ? summarizeFederatedProofReceipt(federatedReceipt)
        : undefined;
      const durationMs = Date.now() - started;
      const evidenceId = await writeEvidence({
        projectId: request.projectId,
        missionId: request.missionId,
        approvalId: request.approvalId,
        serverId: request.serverId,
        toolName: request.toolName,
        risk: policy.risk,
        policyDecision: policy.decision,
        status: "passed",
        requestHash: hash,
        requestSummary: summarizeRequest(request),
        responseSummary: summarizeResponse(result, federatedProof),
        durationMs,
        estimatedCostUsd: 0,
      }, evidenceProject.id, this.database);

      return {
        serverId: request.serverId,
        projectId: request.projectId,
        toolName: request.toolName,
        policy,
        durationMs,
        result,
        evidenceId,
      };
    } catch (error) {
      if (error instanceof McpInvocationBlockedError) throw error;
      const durationMs = Date.now() - started;
      const message = error instanceof Error ? error.message : String(error);
      await writeEvidence({
        projectId: request.projectId,
        missionId: request.missionId,
        approvalId: request.approvalId,
        serverId: request.serverId,
        toolName: request.toolName,
        risk: policy.risk,
        policyDecision: policy.decision,
        status: "failed",
        requestHash: hash,
        requestSummary: summarizeRequest(request),
        responseSummary: {
          errorType: error instanceof Error ? error.name : typeof error,
        },
        durationMs,
        estimatedCostUsd: 0,
        errorCode: requestHash(message).slice(0, 16),
      }, evidenceProject.id, this.database);
      throw error;
    }
  }
}

export function advertisedToolNames(tools: McpToolDefinition[]): string[] {
  return tools.map((tool) => tool.name).sort();
}
