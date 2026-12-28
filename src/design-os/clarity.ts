import type { PortfolioDesignProject } from "./types.js";

const CRITERIA = [
  { id: "purpose-primary-action", requirement: "One visible screen purpose and primary action, or an explicitly read-only screen.", artifacts: ["desktop_capture", "mobile_capture", "interaction_test"] },
  { id: "progressive-disclosure", requirement: "Secondary actions are discoverable without crowding or hiding essential functionality.", artifacts: ["desktop_capture", "mobile_capture", "interaction_test"] },
  { id: "mobile-fit", requirement: "Readable mobile reflow, no unintended overflow or obscured controls.", artifacts: ["mobile_capture", "interaction_test"] },
  { id: "readable-glass", requirement: "Text, focus and control contrast remain readable over actual backgrounds; graphics and glass support hierarchy.", artifacts: ["desktop_capture", "mobile_capture", "interaction_test"] },
  { id: "accessible-controls", requirement: "Real named, reachable controls with keyboard, focus and touch behavior; truthful errors, progress and status. Artwork must not stand in for working controls.", artifacts: ["desktop_capture", "mobile_capture", "interaction_test"] },
  { id: "motion-without-obstruction", requirement: "Motion is purposeful, reduced-motion alternatives work, and skippable or pausable decoration never blocks the task.", artifacts: ["desktop_capture", "mobile_capture", "interaction_test"] },
  { id: "distinct-approved-identity", requirement: "Preserve the product's own approved visual/asset authority, including graphics, copy and motion, without cross-product substitution.", artifacts: ["approved_source", "asset_manifest", "desktop_capture", "mobile_capture"] },
] as const;

const WELCOME_CRITERIA = [
  { id: "welcome-immersive-native-art", requirement: "Use a full-screen immersive narrative rooted in that product's approved artwork; StoryEngine is a quality benchmark, not a shared composition or asset. No generic splash or flattened mockup.", artifacts: ["approved_source", "asset_manifest", "desktop_capture", "mobile_capture"] },
  { id: "welcome-real-entrance", requirement: "One clear working entrance, minimal readable glass controls and actual navigation or existing auth boundary; no simulated login, invented availability or misleading removal of preview status.", artifacts: ["desktop_capture", "mobile_capture", "interaction_test"] },
  { id: "welcome-motion-responsive", requirement: "Responsive approved motion or intentional still, reduced-motion alternative and skip/pause where needed, without obstructing the entrance. Video is not required unless the product's approved identity calls for it.", artifacts: ["desktop_capture", "mobile_capture", "interaction_test"] },
] as const;

export const DESIGN_CLARITY_CONTRACT = {
  contract: "juss/design-clarity-evidence@v1",
  appliesTo: "each reviewed screen of any portfolio product",
  criteria: CRITERIA,
  welcomeCriteria: WELCOME_CRITERIA,
  welcomeStandardAppliesOnlyToApplicableWelcomeScreens: true,
  referencesAreNotArtifactVerification: true,
  actualScreenshotAndTestInspectionRequired: true,
  independentReviewRequired: true,
  designStateUnchanged: true,
  createsReleaseAuthority: false,
} as const;

type CriterionId = typeof CRITERIA[number]["id"] | typeof WELCOME_CRITERIA[number]["id"];
type ArtifactKind = "approved_source" | "asset_manifest" | "desktop_capture" | "mobile_capture" | "interaction_test" | "independent_review";

/** Source-registered references only; never evidence that the bytes were retrieved or independently inspected. */
export interface DesignClarityReviewPacket {
  projectSlug: string;
  repoIdentifier: string;
  headSha: string;
  screenId: string;
  screenKind: "welcome" | "other";
  purpose: string;
  primaryAction: { kind: "action"; label: string } | { kind: "read_only"; reason: string };
  environment: "local" | "staging" | "production";
  assetContinuity: {
    manifestPath: "visual/project.asset-manifest.json";
    manifestArtifactId: string;
    approvedSourceArtifactId: string;
    canonicalAssetIds: readonly string[];
  };
  artifacts: readonly {
    id: string;
    kind: ArtifactKind;
    digest: string;
    projectSlug: string;
    repoIdentifier: string;
    headSha: string;
    screenId: string;
    environment: "local" | "staging" | "production";
  }[];
  reviews: readonly {
    criterion: CriterionId;
    disposition: "reviewed_no_issue" | "needs_repair";
    artifactIds: readonly string[];
    reviewReceiptId: string;
  }[];
}

const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/;
const KINDS = new Set<ArtifactKind>(["approved_source", "asset_manifest", "desktop_capture", "mobile_capture", "interaction_test", "independent_review"]);
const strictMatch = (pattern: RegExp, value: unknown): value is string => typeof value === "string" && pattern.test(value);
const boundedText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 240;

type Environment = DesignClarityReviewPacket["environment"];
type ScreenKind = DesignClarityReviewPacket["screenKind"];
const validScreenKind = (value: unknown): value is ScreenKind => value === "welcome" || value === "other";
const validEnvironment = (value: unknown): value is Environment => value === "local" || value === "staging" || value === "production";

// Registry references are source data, not executable objects. Copy only own data
// properties and reject malformed, sparse or accessor-backed collections before use.
function dataRecord(value: unknown): Record<string, unknown> | null {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const entries = Object.entries(Object.getOwnPropertyDescriptors(value));
    if (entries.some(([, descriptor]) => !("value" in descriptor))) return null;
    return Object.fromEntries(entries.map(([key, descriptor]) => [key, descriptor.value]));
  } catch { return null; }
}
function dataList(value: unknown, max = 128): unknown[] | null {
  try {
    if (!Array.isArray(value)) return null;
    const descriptors: Record<string, PropertyDescriptor> = Object.getOwnPropertyDescriptors(value as object);
    const length: unknown = descriptors.length?.value;
    if (typeof length !== "number" || !Number.isInteger(length) || length < 0 || length > max) return null;
    const result: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !("value" in descriptor)) return null;
      result.push(descriptor.value);
    }
    return result;
  } catch { return null; }
}
function normalizePacket(record: Record<string, unknown> | null): DesignClarityReviewPacket | null {
  if (!record) return null;
  const action = dataRecord(record.primaryAction);
  const asset = dataRecord(record.assetContinuity);
  const artifacts = dataList(record.artifacts)?.map(dataRecord);
  const reviews = dataList(record.reviews, CRITERIA.length + WELCOME_CRITERIA.length)?.map(dataRecord);
  const assetIds = dataList(asset?.canonicalAssetIds);
  if (!action || !asset || !assetIds || !artifacts || artifacts.some((entry) => entry === null) || !reviews || reviews.some((entry) => entry === null)) return null;
  const normalizedReviews = reviews.map((review) => {
    const artifactIds = dataList(review?.artifactIds);
    return review && artifactIds ? { ...review, artifactIds } : null;
  });
  if (normalizedReviews.some((entry) => entry === null)) return null;
  // Scalar values are still checked semantically by the assessment below.
  return { ...record, primaryAction: action, assetContinuity: { ...asset, canonicalAssetIds: assetIds }, artifacts, reviews: normalizedReviews } as unknown as DesignClarityReviewPacket;
}
function packetScope(record: Record<string, unknown> | null): Pick<DesignClarityAssessment, "screenId" | "headSha" | "environment" | "screenKind"> {
  return {
    screenId: strictMatch(ID, record?.screenId) ? record.screenId : "invalid",
    screenKind: validScreenKind(record?.screenKind) ? record.screenKind : null,
    headSha: strictMatch(SHA, record?.headSha) ? record.headSha : null,
    environment: validEnvironment(record?.environment) ? record.environment : null,
  };
}

export interface DesignClarityAssessment {
  screenId: string;
  screenKind: ScreenKind | null;
  headSha: string | null;
  environment: Environment | null;
  state: "incomplete" | "repair_reported" | "references_present_unverified";
  problems: readonly string[];
  reportedIssues: number;
  artifactContentsVerified: false;
  currentHeadVerified: false;
  independentReviewVerified: false;
  releaseAuthorized: false;
}

/** Checks reference completeness only, not artifact contents, actual reviewer identity, freshness or runtime. */
export function assessDesignClarityPacket(project: PortfolioDesignProject, input: unknown): DesignClarityAssessment {
  const record = dataRecord(input);
  const scope = packetScope(record);
  const packet = normalizePacket(record);
  if (!packet) return { ...scope, state: "incomplete", problems: ["malformed_review_packet"], reportedIssues: 0, artifactContentsVerified: false, currentHeadVerified: false, independentReviewVerified: false, releaseAuthorized: false };
  const problems: string[] = [];
  const exactRefs = new Set(project.verification.filter((ref) => ref.kind === "exact_head" && typeof ref.sha === "string" && SHA.test(ref.sha)).map((ref) => ref.sha));
  if (exactRefs.size !== 1 || !exactRefs.has(packet.headSha)) problems.push("registered_exact_head_unresolved");
  if (packet.projectSlug !== project.slug || packet.repoIdentifier !== project.repoIdentifier || !strictMatch(SHA, packet.headSha) || !strictMatch(ID, packet.screenId)) problems.push("scope_mismatch");
  if (!boundedText(packet.purpose) || !packet.primaryAction || !((packet.primaryAction.kind === "action" && boundedText(packet.primaryAction.label)) || (packet.primaryAction.kind === "read_only" && boundedText(packet.primaryAction.reason)))) problems.push("purpose_or_primary_action_missing");
  if (!validEnvironment(packet.environment)) problems.push("environment_missing");
  if (!validScreenKind(packet.screenKind)) problems.push("screen_kind_missing");
  if (packet.screenKind === "welcome" && packet.primaryAction.kind !== "action") problems.push("welcome_primary_entrance_missing");
  const requiredCriteria = packet.screenKind === "welcome" ? [...CRITERIA, ...WELCOME_CRITERIA] : CRITERIA;
  const artifacts = new Map<string, ArtifactKind>();
  const digests = new Set<string>();
  if (!Array.isArray(packet.artifacts)) problems.push("artifact_references_missing");
  for (const entry of Array.isArray(packet.artifacts) ? packet.artifacts : []) {
    if (!entry || typeof entry !== "object") { problems.push("artifact_reference_invalid_or_scope_mismatch"); continue; }
    if (!strictMatch(ID, entry.id) || !KINDS.has(entry.kind) || !strictMatch(DIGEST, entry.digest) || artifacts.has(entry.id) || digests.has(entry.digest) || entry.projectSlug !== packet.projectSlug || entry.repoIdentifier !== packet.repoIdentifier || entry.headSha !== packet.headSha || entry.screenId !== packet.screenId || entry.environment !== packet.environment) {
      problems.push("artifact_reference_invalid_or_scope_mismatch");
      continue;
    }
    artifacts.set(entry.id, entry.kind);
    digests.add(entry.digest);
  }
  const asset = packet.assetContinuity;
  if (!asset || asset.manifestPath !== "visual/project.asset-manifest.json" || artifacts.get(asset.manifestArtifactId) !== "asset_manifest" || artifacts.get(asset.approvedSourceArtifactId) !== "approved_source" || !Array.isArray(asset.canonicalAssetIds) || asset.canonicalAssetIds.length === 0 || asset.canonicalAssetIds.some((id) => !strictMatch(ID, id)) || new Set(asset.canonicalAssetIds).size !== asset.canonicalAssetIds.length) {
    problems.push("asset_manifest_and_approved_source_binding_missing");
  }
  const seen = new Set<CriterionId>();
  let reportedIssues = 0;
  if (!Array.isArray(packet.reviews)) problems.push("reviews_missing");
  for (const review of Array.isArray(packet.reviews) ? packet.reviews : []) {
    if (!review || typeof review !== "object") { problems.push("criterion_unknown_or_duplicate"); continue; }
    const criterion = requiredCriteria.find((item) => item.id === review.criterion);
    if (!criterion || seen.has(review.criterion)) {
      problems.push("criterion_unknown_or_duplicate");
      continue;
    }
    seen.add(review.criterion);
    if (review.disposition !== "reviewed_no_issue" && review.disposition !== "needs_repair") problems.push("review_disposition_missing");
    if (review.disposition === "needs_repair") reportedIssues += 1;
    if (artifacts.get(review.reviewReceiptId) !== "independent_review") problems.push("independent_review_reference_missing");
    const kinds = new Set((Array.isArray(review.artifactIds) ? review.artifactIds : []).map((id: string) => artifacts.get(id)));
    if (kinds.has(undefined) || criterion.artifacts.some((kind) => !kinds.has(kind))) problems.push(`criterion_evidence_missing:${criterion.id}`);
    if ((criterion.id === "distinct-approved-identity" || criterion.id === "welcome-immersive-native-art") && (!asset || !Array.isArray(review.artifactIds) || !review.artifactIds.includes(asset.manifestArtifactId) || !review.artifactIds.includes(asset.approvedSourceArtifactId))) problems.push("identity_review_missing_bound_asset_references");
  }
  if (seen.size !== requiredCriteria.length) problems.push("criteria_incomplete");
  return {
    ...scope,
    state: problems.length ? "incomplete" : reportedIssues ? "repair_reported" : "references_present_unverified",
    problems: [...new Set(problems)],
    reportedIssues,
    artifactContentsVerified: false,
    currentHeadVerified: false,
    independentReviewVerified: false,
    releaseAuthorized: false,
  } as const;
}

export interface DesignClarityDescription {
  projectSlug: string;
  status: "not_reviewed" | "source_references_only" | "incomplete";
  problems: readonly string[];
  screens: readonly DesignClarityAssessment[];
  screeningPassed: false;
  releaseAuthorized: false;
}

export function describeDesignClarity(project: PortfolioDesignProject): DesignClarityDescription {
  const descriptor = Object.getOwnPropertyDescriptor(project, "screenClarityEvidence");
  const packets = descriptor ? ("value" in descriptor ? dataList(descriptor.value) : null) : [];
  const malformedCollection = packets === null;
  const assessments = (packets ?? []).map((packet) => assessDesignClarityPacket(project, packet));
  const screens = assessments.map((assessment) => {
    if (assessment.screenId !== "invalid" && assessment.environment !== null && assessments.filter((other) => other.screenId === assessment.screenId && other.environment === assessment.environment).length > 1) return { ...assessment, state: "incomplete" as const, problems: [...assessment.problems, "duplicate_screen_environment_packet"] };
    return assessment;
  });
  return {
    projectSlug: project.slug,
    status: malformedCollection || screens.some((screen) => screen.state === "incomplete") ? "incomplete" : screens.length === 0 ? "not_reviewed" : "source_references_only",
    problems: malformedCollection ? ["malformed_screen_clarity_evidence_collection"] : [],
    screens,
    // No source reference packet, even a complete one, can prove screen quality or authorize a release.
    screeningPassed: false,
    releaseAuthorized: false,
  } as const;
}
