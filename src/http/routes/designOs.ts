import { Router } from "express";
import { DESIGN_CLARITY_CONTRACT, describeDesignClarity } from "../../design-os/clarity.js";
import {
  DESIGN_COMMAND_DECK_CONTRACT,
  DESIGN_COMMAND_SHARED_CAPABILITY,
  DESIGN_COMMANDS,
  getDesignCommand,
} from "../../design-os/commands.js";
import {
  buildDesignOsSummary,
  getDesignOsProject,
  PORTFOLIO_DESIGN_REGISTRY,
  validateDesignOsRegistry,
} from "../../design-os/registry.js";
import { requireFounder } from "../middleware/requireFounder.js";
import type { PortfolioDesignProject } from "../../design-os/types.js";
import { PRODUCT_DESIGNER_TEAM, validateProductDesignerTeam } from "../../design-os/team.js";

export const designOsRouter = Router();

designOsRouter.use(requireFounder);

designOsRouter.use((_req, res, next) => {
  if (!validateProductDesignerTeam()) return res.status(500).json({ error: "DESIGN_TEAM_INVALID" });
  next();
});

const DESIGN_COMMAND_CONTRACT = {
  contract: DESIGN_COMMAND_DECK_CONTRACT,
  count: DESIGN_COMMANDS.length,
  sharedCapability: DESIGN_COMMAND_SHARED_CAPABILITY,
  commandsAreOperationsNotAuthority: true,
  mutatingCommandsRequireFounderApproval: true,
  uiRuntimeClaimsRequireExactHeadPlaywright: true,
  productNativeGrammarRequired: true,
  scopeOwnershipIsExclusiveByDefault: true,
} as const;

// Raw review packets are never serialized in the API. Keep the existing
// project fields and expose only the separately bounded clarity summaries.
function projectMetadata(project: PortfolioDesignProject): Omit<PortfolioDesignProject, "screenClarityEvidence"> {
  return {
    slug: project.slug, name: project.name, repoIdentifier: project.repoIdentifier,
    runtimeProfile: project.runtimeProfile, dataBoundary: project.dataBoundary,
    capabilityBranch: project.capabilityBranch, capabilityPrUrl: project.capabilityPrUrl,
    repositoryProfilePath: project.repositoryProfilePath,
    ...(project.figma ? { figma: project.figma } : {}),
    designState: project.designState, implementationState: project.implementationState,
    codeConnectState: project.codeConnectState, codeConnectMappings: project.codeConnectMappings,
    driftState: project.driftState, verification: project.verification,
    truthBoundaries: project.truthBoundaries, notes: project.notes,
  };
}

/**
 * GET /design-os
 *
 * Read-only portfolio design registry. The response keeps design, code,
 * exact-head proof, deployment observation, Code Connect, and drift as
 * separate dimensions so a polished Figma file cannot become false-green
 * operational evidence.
 */
designOsRouter.get("/", (_req, res) => {
  const validation = validateDesignOsRegistry();

  if (!validation.ok) {
    return res.status(500).json({
      error: "DESIGN_OS_REGISTRY_INVALID",
      details: validation.errors,
    });
  }

  return res.json({
    summary: buildDesignOsSummary(),
    projects: PORTFOLIO_DESIGN_REGISTRY.map(projectMetadata),
    clarity: { contract: DESIGN_CLARITY_CONTRACT, projects: PORTFOLIO_DESIGN_REGISTRY.map(describeDesignClarity) },
    commands: DESIGN_COMMANDS,
    team: PRODUCT_DESIGNER_TEAM,
    commandContract: DESIGN_COMMAND_CONTRACT,
    truthBoundaries: {
      figmaIsNotRuntimeProof: true,
      designApprovalDoesNotAuthorizeImplementation: true,
      implementationDoesNotAuthorizeDeployment: true,
      noApprovalCarriesAcrossProjects: true,
    },
  });
});

/**
 * GET /design-os/commands
 *
 * Exposes the same 23 bounded design operations to every registered project
 * control room. This endpoint is descriptive only: it creates no approval,
 * mutation, deployment, or merge authority.
 */
designOsRouter.get("/commands", (_req, res) => {
  return res.json({
    commandContract: DESIGN_COMMAND_CONTRACT,
    clarityContract: DESIGN_CLARITY_CONTRACT,
    commands: DESIGN_COMMANDS,
    team: PRODUCT_DESIGNER_TEAM,
  });
});

/** Read-only founder-authenticated team registry. */
designOsRouter.get("/team", (_req, res) => res.json({ team: PRODUCT_DESIGNER_TEAM }));

/** GET /design-os/commands/:id — one bounded design operation. */
designOsRouter.get("/commands/:id", (req, res) => {
  const command = getDesignCommand(req.params.id);
  if (!command) {
    return res.status(404).json({
      error: "DESIGN_COMMAND_NOT_FOUND",
      commandId: req.params.id,
    });
  }

  return res.json({ command, commandContract: DESIGN_COMMAND_CONTRACT });
});

/**
 * GET /design-os/:slug
 *
 * Returns one repository's design contract and evidence state. Unknown slugs
 * fail closed instead of falling back to Founder Control Room or Se'kret Bip.
 */
designOsRouter.get("/:slug", (req, res) => {
  const validation = validateDesignOsRegistry();

  if (!validation.ok) {
    return res.status(500).json({
      error: "DESIGN_OS_REGISTRY_INVALID",
      details: validation.errors,
    });
  }

  const project = getDesignOsProject(req.params.slug);
  if (!project) {
    return res.status(404).json({
      error: "DESIGN_OS_PROJECT_NOT_FOUND",
      slug: req.params.slug,
    });
  }

  return res.json({
    project: projectMetadata(project),
    clarity: { contract: DESIGN_CLARITY_CONTRACT, evidence: describeDesignClarity(project) },
    commands: DESIGN_COMMANDS,
    team: PRODUCT_DESIGNER_TEAM,
    commandContract: DESIGN_COMMAND_CONTRACT,
  });
});
