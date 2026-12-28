import { describe, expect, it } from "vitest";
import { L99_REPOSITORY_IDENTIFIER } from "../config/l99Repository.js";
import {
  buildDesignOsSummary,
  getDesignOsProject,
  PORTFOLIO_DESIGN_REGISTRY,
  validateDesignOsRegistry,
} from "./registry.js";
import type { PortfolioDesignProject } from "./types.js";
import { assessDesignClarityPacket, DESIGN_CLARITY_CONTRACT, describeDesignClarity, type DesignClarityReviewPacket } from "./clarity.js";

function mutableRegistry(): PortfolioDesignProject[] {
  return structuredClone(PORTFOLIO_DESIGN_REGISTRY) as unknown as PortfolioDesignProject[];
}

describe("Portfolio Design OS registry", () => {
  it("covers all seven active repositories with unique identities", () => {
    const result = validateDesignOsRegistry();

    expect(result).toEqual({ ok: true, errors: [] });
    expect(PORTFOLIO_DESIGN_REGISTRY).toHaveLength(7);
    expect(new Set(PORTFOLIO_DESIGN_REGISTRY.map((project) => project.slug)).size).toBe(7);
    expect(new Set(PORTFOLIO_DESIGN_REGISTRY.map((project) => project.repoIdentifier)).size).toBe(7);
  });

  it("tracks the renamed StoryEngine repository without changing the stable design slug", () => {
    const project = getDesignOsProject("l99-story-engine");

    expect(project?.repoIdentifier).toBe(L99_REPOSITORY_IDENTIFIER);
    expect(project?.capabilityPrUrl).toBe(
      `https://github.com/${L99_REPOSITORY_IDENTIFIER}/pull/28`,
    );
    expect(project?.verification[0]?.url).toBe(
      `https://github.com/${L99_REPOSITORY_IDENTIFIER}/pull/28`,
    );
  });

  it("tracks current runtime profiles without converting runtime existence into design proof", () => {
    const bip = getDesignOsProject("sekret-bip");
    const storyEngine = getDesignOsProject("l99-story-engine");
    const chief = getDesignOsProject("chief-ai-machine");
    const jbh = getDesignOsProject("juss-beautiful-hair-public");

    expect(bip?.runtimeProfile).toContain("React Native Web");
    expect(bip?.runtimeProfile).toContain("Python/FastAPI Piper TTS");
    expect(storyEngine?.runtimeProfile).toContain("Node.js 24");
    expect(storyEngine?.runtimeProfile).toContain("node:sqlite");
    expect(chief?.runtimeProfile).toContain("Cloudflare Worker backend/runtime");
    expect(chief?.runtimeProfile).not.toContain("remain planned");
    expect(jbh?.runtimeProfile).toContain("React, TypeScript, and Vite");
    expect(bip?.implementationState).toBe("not_started");
    expect(storyEngine?.implementationState).toBe("not_started");
    expect(chief?.implementationState).toBe("not_started");
    expect(jbh?.implementationState).toBe("not_started");
  });

  it("registers the Command Center Figma file without claiming implementation proof", () => {
    const project = getDesignOsProject("founder-control-room");

    expect(project?.figma?.fileKey).toBe("QevLkXHXSzXfEsqsZltGRJ");
    expect(project?.designState).toBe("registered");
    expect(project?.implementationState).toBe("not_started");
    expect(project?.codeConnectMappings).toBe(0);
    expect(project?.truthBoundaries.designIsNotRuntimeProof).toBe(true);
  });

  it("reports readiness dimensions separately", () => {
    expect(buildDesignOsSummary()).toEqual({
      totalProjects: 7,
      registeredFigmaFiles: 1,
      designReadyProjects: 0,
      exactHeadVerifiedProjects: 0,
      deployedObservedProjects: 0,
      codeConnectCompleteProjects: 0,
      driftDetectedProjects: 0,
      unregisteredProjects: 6,
      truthState: "valid",
    });
  });

  it("fails closed when a truth boundary is weakened", () => {
    const registry = mutableRegistry();
    registry[0] = {
      ...registry[0],
      truthBoundaries: {
        ...registry[0].truthBoundaries,
        designIsNotRuntimeProof: false,
      },
    } as unknown as PortfolioDesignProject;

    const result = validateDesignOsRegistry(registry);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("founder-control-room: required truth boundaries were weakened");
  });

  it("rejects exact-head and deployed claims without corresponding evidence", () => {
    const registry = mutableRegistry();
    registry[1] = {
      ...registry[1],
      implementationState: "deployed_observed",
      verification: [],
    };

    const result = validateDesignOsRegistry(registry);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain(
      "sekret-bip: deployed_observed requires exact-head proof with a SHA",
    );
    expect(result.errors).toContain(
      "sekret-bip: deployed observation state requires deployment evidence",
    );
  });

  it("rejects Code Connect completion without actual mappings", () => {
    const registry = mutableRegistry();
    registry[2] = {
      ...registry[2],
      codeConnectState: "complete",
      codeConnectMappings: 0,
    };

    const result = validateDesignOsRegistry(registry);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain(
      "l99-story-engine: complete Code Connect state requires at least one mapping",
    );
  });
});


describe("per-screen design clarity evidence", () => {
  const headSha = "a".repeat(40);
  function fixture(): { project: PortfolioDesignProject; packet: DesignClarityReviewPacket } {
    const project = { ...mutableRegistry()[0], verification: [{ kind: "exact_head" as const, label: "synthetic", sha: headSha }] };
    const scope = { projectSlug: project.slug, repoIdentifier: project.repoIdentifier, headSha, screenId: "fixture-home" };
    const kinds = ["approved_source", "asset_manifest", "desktop_capture", "mobile_capture", "interaction_test", "independent_review"] as const;
    const artifacts = kinds.map((kind, index) => ({ ...scope, id: kind, kind, digest: String(index + 1).repeat(64), environment: "local" as const }));
    const packet = { ...scope, screenKind: "other" as const, purpose: "Review a synthetic screen", primaryAction: { kind: "action" as const, label: "Continue" }, environment: "local" as const, assetContinuity: { manifestPath: "visual/project.asset-manifest.json" as const, manifestArtifactId: "asset_manifest", approvedSourceArtifactId: "approved_source", canonicalAssetIds: ["fixture-hero"] }, artifacts, reviews: DESIGN_CLARITY_CONTRACT.criteria.map((criterion) => ({ criterion: criterion.id, disposition: "reviewed_no_issue" as const, artifactIds: criterion.artifacts, reviewReceiptId: "independent_review" })) };
    return { project, packet };
  }

  it("keeps all existing projects unreviewed and never promotes references to design or release proof", () => {
    expect(PORTFOLIO_DESIGN_REGISTRY.map(describeDesignClarity).every((result) => result.status === "not_reviewed" && result.screeningPassed === false && result.releaseAuthorized === false)).toBe(true);
    const { project, packet } = fixture();
    expect(assessDesignClarityPacket(project, packet)).toMatchObject({ state: "references_present_unverified", problems: [], artifactContentsVerified: false, currentHeadVerified: false, independentReviewVerified: false, releaseAuthorized: false });
  });

  it("requires correct product, screen and registered exact head rather than accepting copied or stale references", () => {
    const { project, packet } = fixture();
    expect(assessDesignClarityPacket(project, { ...packet, headSha: "b".repeat(40) }).problems).toContain("registered_exact_head_unresolved");
    expect(assessDesignClarityPacket(project, { ...packet, repoIdentifier: "different/project" }).problems).toContain("scope_mismatch");
    expect(assessDesignClarityPacket(project, { ...packet, artifacts: packet.artifacts.map((a) => ({ ...a, screenId: "other-screen" })) }).state).toBe("incomplete");
    expect(assessDesignClarityPacket(project, { ...packet, environment: "production" }).state).toBe("incomplete");
    expect(describeDesignClarity({ ...project, screenClarityEvidence: [packet, packet] }).screens.every((screen) => screen.state === "incomplete")).toBe(true);
    expect(assessDesignClarityPacket({ ...project, verification: [] }, packet).state).toBe("incomplete");
    expect(assessDesignClarityPacket({ ...project, verification: [...project.verification, { kind: "exact_head", label: "another head", sha: "b".repeat(40) }] }, packet).state).toBe("incomplete");
  });

  it("holds missing mobile capture, interaction test, approved assets, review receipts and malformed/duplicate digests", () => {
    const { project, packet } = fixture();
    for (const kind of ["mobile_capture", "interaction_test", "approved_source", "asset_manifest", "independent_review"]) {
      expect(assessDesignClarityPacket(project, { ...packet, artifacts: packet.artifacts.filter((a) => a.kind !== kind) }).state).toBe("incomplete");
    }
    expect(assessDesignClarityPacket(project, { ...packet, artifacts: packet.artifacts.map((a) => ({ ...a, digest: "a".repeat(64) })) }).state).toBe("incomplete");
    expect(assessDesignClarityPacket(project, { ...packet, artifacts: packet.artifacts.map((a) => ({ ...a, digest: "claimed" })) }).state).toBe("incomplete");
    expect(assessDesignClarityPacket(project, { ...packet, assetContinuity: { ...packet.assetContinuity, canonicalAssetIds: [] } }).state).toBe("incomplete");
    expect(assessDesignClarityPacket(project, { ...packet, assetContinuity: { ...packet.assetContinuity, approvedSourceArtifactId: "mobile_capture" } }).state).toBe("incomplete");
    expect(assessDesignClarityPacket(project, { ...packet, reviews: packet.reviews.slice(0, 1) }).state).toBe("incomplete");
    expect(assessDesignClarityPacket(project, { ...packet, artifacts: true, reviews: true } as unknown as DesignClarityReviewPacket).state).toBe("incomplete");
  });

  it("distinguishes absent evidence and malformed collections or packets without throwing or hiding their scope", () => {
    const { project, packet } = fixture();
    expect(describeDesignClarity(project)).toMatchObject({ status: "not_reviewed", problems: [] });
    for (const bad of [{}, true, null, undefined]) {
      expect(describeDesignClarity({ ...project, screenClarityEvidence: bad } as unknown as PortfolioDesignProject)).toMatchObject({ status: "incomplete", problems: ["malformed_screen_clarity_evidence_collection"], screeningPassed: false });
    }
    for (const bad of [{}, true, null, undefined, { ...packet, artifacts: [null] }, { ...packet, reviews: [null] }, { ...packet, assetContinuity: null }]) {
      expect(assessDesignClarityPacket(project, bad)).toMatchObject({ state: "incomplete", problems: ["malformed_review_packet"], releaseAuthorized: false });
      expect(describeDesignClarity({ ...project, screenClarityEvidence: [bad] } as unknown as PortfolioDesignProject)).toMatchObject({ status: "incomplete", screens: [{ state: "incomplete", problems: ["malformed_review_packet"] }] });
    }
    expect(describeDesignClarity({ ...project, screenClarityEvidence: [packet] }).screens[0]).toMatchObject({ screenId: packet.screenId, screenKind: "other", headSha, environment: "local", currentHeadVerified: false });
    expect(assessDesignClarityPacket(project, { ...packet, artifacts: null })).toMatchObject({ headSha, environment: "local", state: "incomplete" });
    expect(assessDesignClarityPacket(project, { ...packet, headSha: {}, environment: "other" })).toMatchObject({ headSha: null, environment: null, state: "incomplete" });
    let invoked = false;
    const getter = { ...packet, get reviews() { invoked = true; throw new Error("private fixture"); } };
    expect(assessDesignClarityPacket(project, getter)).toMatchObject({ state: "incomplete", problems: ["malformed_review_packet"] });
    expect(invoked).toBe(false);
    expect(assessDesignClarityPacket(project, { ...packet, artifacts: new Array(1) }).state).toBe("incomplete");
  });

  it("requires welcome-specific immersive, real entrance and motion references only for explicitly classified welcome screens", () => {
    const { project, packet } = fixture();
    expect(assessDesignClarityPacket(project, packet).state).toBe("references_present_unverified");
    expect(assessDesignClarityPacket(project, { ...packet, screenKind: "welcome" }).problems).toContain("criteria_incomplete");
    expect(assessDesignClarityPacket(project, { ...packet, screenKind: undefined }).problems).toContain("screen_kind_missing");
    const welcomeReviews = DESIGN_CLARITY_CONTRACT.welcomeCriteria.map((criterion) => ({ criterion: criterion.id, disposition: "reviewed_no_issue" as const, artifactIds: criterion.artifacts, reviewReceiptId: "independent_review" }));
    const welcome = { ...packet, screenKind: "welcome" as const, reviews: [...packet.reviews, ...welcomeReviews] };
    expect(assessDesignClarityPacket(project, welcome)).toMatchObject({ screenKind: "welcome", state: "references_present_unverified", artifactContentsVerified: false, currentHeadVerified: false, releaseAuthorized: false });
    expect(assessDesignClarityPacket(project, { ...welcome, primaryAction: { kind: "read_only", reason: "Not an entrance" } }).problems).toContain("welcome_primary_entrance_missing");
    expect(assessDesignClarityPacket(project, { ...welcome, reviews: welcome.reviews.filter((review) => review.criterion !== "welcome-real-entrance") }).state).toBe("incomplete");
    expect(assessDesignClarityPacket(project, { ...welcome, reviews: welcome.reviews.map((review) => review.criterion === "welcome-motion-responsive" ? { ...review, artifactIds: ["desktop_capture"] } : review) }).state).toBe("incomplete");
  });

  it("requires one primary action or read-only rationale and preserves reported issues", () => {
    const { project, packet } = fixture();
    expect(assessDesignClarityPacket(project, { ...packet, primaryAction: { kind: "action", label: "" } }).state).toBe("incomplete");
    expect(assessDesignClarityPacket(project, { ...packet, primaryAction: { kind: "read_only", reason: "Overview only" } }).state).toBe("references_present_unverified");
    expect(assessDesignClarityPacket(project, { ...packet, reviews: packet.reviews.map((r) => ({ ...r, disposition: "needs_repair" })) })).toMatchObject({ state: "repair_reported", reportedIssues: 7, releaseAuthorized: false });
  });
});
