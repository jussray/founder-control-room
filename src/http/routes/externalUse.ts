import { Router, type Request, type Response } from "express";
import { randomUUID } from "node:crypto";
import { supabase } from "../../lib/supabaseClient.js";
import { requireFounder, type FounderRequest } from "../middleware/requireFounder.js";
import { rateLimitFounderPermissions } from "../middleware/security.js";
import { buildExternalUseSummary } from "../../external-use/summary.js";
import { classifyDiscoveryReceipt } from "../../external-use/discoveryScope.js";
import { BUILD_GIT_SHA } from "../../worker/buildIdentity.js";

export const externalUseRouter = Router();

const CLASSIFICATIONS = new Set(["confirmed", "probable", "possible", "dismissed"]);

function boundedLimit(value: unknown, fallback = 100): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, 200);
}

async function projectIdForSlug(slug: string): Promise<string | undefined> {
  const { data, error } = await supabase
    .from("projects")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error("external_use_project_lookup_failed");
  return data ? String(data.id) : undefined;
}

externalUseRouter.get("/discoveries", rateLimitFounderPermissions, requireFounder, async (req: Request, res: Response) => {
  try {
    const projectSlug = typeof req.query.project === "string" ? req.query.project.trim() : "";
    const classification = typeof req.query.classification === "string"
      ? req.query.classification.trim()
      : "";
    if (classification && !CLASSIFICATIONS.has(classification)) {
      return res.status(400).json({ error: "Unknown external-use classification" });
    }

    let projectId: string | undefined;
    if (projectSlug) {
      projectId = await projectIdForSlug(projectSlug);
      if (!projectId) return res.status(404).json({ error: "Project is not registered" });
    }

    let query = supabase
      .from("external_code_use_discoveries")
      .select("id,project_id,source,source_tool,evidence_url,external_owner,external_repository,title,evidence_summary,classification,confidence,who_text,what_text,where_text,when_text,why_text,how_text,first_seen_at,last_seen_at,last_digest_at")
      .order("last_seen_at", { ascending: false })
      .limit(boundedLimit(req.query.limit));
    if (projectId) query = query.eq("project_id", projectId);
    if (classification) query = query.eq("classification", classification);

    const { data, error } = await query;
    if (error) throw new Error("external_use_list_failed");
    return res.json({ discoveries: data ?? [] });
  } catch {
    return res.status(500).json({ error: "external_use_list_failed" });
  }
});

externalUseRouter.get("/summary", rateLimitFounderPermissions, requireFounder, async (_req: Request, res: Response) => {
  try {
    const { data, error, count } = await supabase
      .from("external_code_use_discoveries")
      .select("source,classification,last_seen_at", { count: "exact" })
      .order("last_seen_at", { ascending: false })
      .limit(5_000);
    if (error || !Array.isArray(data)) throw new Error("external_use_summary_failed");

    const { data: latestDigest, error: digestError } = await supabase
      .from("external_code_use_digest_runs")
      .select("status,completed_at,scan_coverage,warnings,source_counts")
      .order("digest_hour", { ascending: false }).limit(1).maybeSingle();
    res.setHeader("Cache-Control", "no-store");
    return res.json({
      ...buildExternalUseSummary(data, count),
      discoveryCoverage: classifyDiscoveryReceipt(digestError ? null : latestDigest, BUILD_GIT_SHA),
      digestRecipient: "sekretbip@gmail.com",
      cadence: "hourly",
    });
  } catch {
    return res.status(500).json({ error: "external_use_summary_failed" });
  }
});

externalUseRouter.get("/digests", rateLimitFounderPermissions, requireFounder, async (req: Request, res: Response) => {
  try {
    const { data, error } = await supabase
      .from("external_code_use_digest_runs")
      .select("id,digest_hour,recipient,status,attempt_count,item_count,new_item_count,source_counts,warnings,resend_email_id,error_code,started_at,completed_at")
      .order("digest_hour", { ascending: false })
      .limit(boundedLimit(req.query.limit, 48));
    if (error) throw new Error("external_use_digest_list_failed");
    return res.json({ digests: data ?? [] });
  } catch {
    return res.status(500).json({ error: "external_use_digest_list_failed" });
  }
});

// Initial owner control-room projection: the authenticated founder subject is
// the tenant namespace. The project slug selects a global registry row; only
// this founder subject’s own scoped grants are queried. This is not a general
// multi-tenant ownership/membership proof, and no write route is registered.
externalUseRouter.get("/ip-control/summary", rateLimitFounderPermissions, requireFounder, async (req: FounderRequest, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const tenantId = req.founder?.userId;
  if (!tenantId) return res.status(403).json({ error: "founder_identity_required" });
  const projectSlug = typeof req.query.project === "string" ? req.query.project.trim() : "";
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(projectSlug)) {
    return res.status(400).json({ error: "project_required" });
  }
  try {
    const projectId = await projectIdForSlug(projectSlug);
    if (!projectId) return res.status(404).json({ error: "Project is not registered" });
    const {data,error,count} = await supabase.from("ip_access_grants")
      .select("authority,state,pending_event_id", { count: "exact" })
      .eq("tenant_id", tenantId).eq("project_id", projectId).limit(5_000);
    if(error || !Array.isArray(data) || typeof count !== "number" || !Number.isSafeInteger(count) || count < data.length) {
      return res.status(503).json({error:"ip_control_storage_unverified"});
    }
    const breakdown={controlled:0,independentCopies:0,active:0,suspended:0,revoked:0,pending:0};
    for(const row of data){
      if(!row || !["fcr-mediated","independent-copy"].includes(row.authority) || !["active","suspended","revoked"].includes(row.state) || (row.pending_event_id !== null && typeof row.pending_event_id !== "string")) return res.status(503).json({error:"ip_control_storage_unverified"});
      if(row.authority === "independent-copy") {breakdown.independentCopies++;continue;}
      breakdown.controlled++;
      if(row.pending_event_id !== null)breakdown.pending++;
      else if(row.state === "active")breakdown.active++;
      else if(row.state === "suspended")breakdown.suspended++;
      else breakdown.revoked++;
    }
    const { error: auditError } = await supabase.from("project_events").insert({
      project_id: projectId,
      source_event_id: randomUUID(),
      event_type: "project_ip_control_summary_read",
      severity: "info",
      screen: "control-room-api",
      metadata: {
        route: "GET /external-use/ip-control/summary",
        actor: "founder",
        founder_user_id: tenantId,
      },
    });
    if (auditError) return res.status(503).json({error:"ip_control_audit_unavailable"});

    return res.json({project:projectSlug,total:count,breakdownSampleSize:data.length,breakdownComplete:count===data.length,breakdown,
      // Grant records do not establish current provider enforcement or permission.
      executionEnabled:false,providerOutcome:"unverified"});
  } catch {
    return res.status(503).json({error:"ip_control_storage_unverified"});
  }
});
