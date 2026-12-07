import { createHash } from "node:crypto";
import type {
  ExternalUseCandidate,
  ExternalUseDigestItem,
  ExternalUseFiveWOneH,
  ExternalUseProject,
  ExternalUseSource,
  NormalizedExternalUse,
} from "./types.js";

const MAX_OBJECTS = 500;
const MAX_SUMMARY_CHARS = 1_000;
const UNKNOWN = "UNKNOWN (not supplied by public evidence)";

function cleanText(value: unknown, maxLength = MAX_SUMMARY_CHARS): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLength);
}

function firstText(
  object: Record<string, unknown>,
  keys: readonly string[],
  maxLength = MAX_SUMMARY_CHARS,
): string | undefined {
  for (const key of keys) {
    const value = cleanText(object[key], maxLength);
    if (value) return value;
  }
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function firstTimestamp(...values: unknown[]): string | undefined {
  for (const value of values) {
    const candidate = cleanText(value, 80);
    if (candidate && Number.isFinite(Date.parse(candidate))) {
      return new Date(candidate).toISOString();
    }
  }
  return undefined;
}

function safeCommitSha(value: unknown): string | undefined {
  const candidate = cleanText(value, 64);
  return candidate && /^[a-f0-9]{7,64}$/i.test(candidate) ? candidate : undefined;
}

function collectObjects(value: unknown): Record<string, unknown>[] {
  const objects: Record<string, unknown>[] = [];
  const queue: unknown[] = [value];
  const seen = new Set<object>();

  while (queue.length && objects.length < MAX_OBJECTS) {
    const current = queue.shift();
    if (!current) continue;

    if (typeof current === "string") {
      const text = current.trim();
      if (!text) continue;
      if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
        try {
          queue.push(JSON.parse(text));
        } catch {
          // Keep processing the text as unstructured public evidence.
        }
      }
      const urls = text.match(/https?:\/\/[^\s<>\"']+/gi) ?? [];
      for (const url of urls.slice(0, 25)) {
        objects.push({ url, text: text.slice(0, 5_000) });
        if (objects.length >= MAX_OBJECTS) break;
      }
      continue;
    }

    if (typeof current !== "object") continue;
    if (seen.has(current)) continue;
    seen.add(current);

    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }

    const object = current as Record<string, unknown>;
    objects.push(object);
    queue.push(...Object.values(object));
  }

  return objects;
}

function parseGitHubRepository(url: string): { owner: string; repository: string } | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.toLowerCase() !== "github.com") return undefined;
    const [owner, repository] = parsed.pathname.split("/").filter(Boolean);
    if (!owner || !repository) return undefined;
    return { owner, repository: owner + "/" + repository.replace(/\.git$/i, "") };
  } catch {
    return undefined;
  }
}

function normalizeHttpUrl(value: string): string | undefined {
  const cleaned = value.replace(/[),.;\]}>]+$/g, "");
  if (!/^https?:\/\//i.test(cleaned)) return undefined;
  try {
    return new URL(cleaned).toString();
  } catch {
    return undefined;
  }
}

function objectUrl(object: Record<string, unknown>): string | undefined {
  const direct = firstText(object, [
    "html_url",
    "evidence_url",
    "source_url",
    "repository_url",
    "web_url",
    "url",
    "link",
  ], 2_000);
  const normalized = direct ? normalizeHttpUrl(direct) : undefined;
  if (normalized) return normalized;

  const fullName = firstText(object, ["full_name", "repository_full_name", "repo"], 300);
  if (fullName && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName)) {
    return "https://github.com/" + fullName;
  }
  return undefined;
}

function objectRepository(object: Record<string, unknown>, url: string) {
  const fullName = firstText(object, ["full_name", "repository_full_name", "repo"], 300);
  if (fullName && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName)) {
    const [owner] = fullName.split("/");
    return { owner, repository: fullName };
  }
  return parseGitHubRepository(url);
}

function candidateDetailScore(candidate: ExternalUseCandidate): number {
  const details = [
    candidate.externalActor,
    candidate.externalCodePath,
    candidate.externalCommitSha,
    candidate.externalCommitUrl,
    candidate.externalPackageName,
    candidate.externalPackageVersion,
    candidate.externalLineageRepositories?.length ? candidate.externalLineageRepositories.join(",") : undefined,
    candidate.externalRemixType,
    candidate.externalUseAt,
    candidate.sourceEventAt,
  ].filter(Boolean).length;
  return details * 10_000 + Math.min(candidate.evidenceSummary.length, MAX_SUMMARY_CHARS);
}

export function externalUseCandidateDetailScore(candidate: ExternalUseCandidate): number {
  return candidateDetailScore(candidate);
}

function relationshipFor(
  object: Record<string, unknown>,
  sourceTool: string,
  evidenceSummary: string,
): string {
  const explicit = firstText(object, ["relationship", "relation", "usage_type", "match_type"], 160);
  if (explicit) return explicit;
  if (/fork/i.test(sourceTool)) return "fork";
  if (/\b(remix|remixed|adapted|adaptation|derived|derivative|copied)\b/i.test(evidenceSummary)) return "remix or derivative (reported by public evidence)";
  if (/\bfork\b/i.test(evidenceSummary)) return "fork (reported by public evidence)";
  if (/\b(package|dependency|library)\b/i.test(evidenceSummary)) return "package or dependency reference (not independently verified)";
  if (/\b(deploy|deployment|hosted)\b/i.test(evidenceSummary)) return "deployment reference (not independently verified)";
  if (/\b(reference|referenced|import|uses|using)\b/i.test(evidenceSummary)) return "code reference (not independently verified)";
  return "possible reference or derivation (not confirmed)";
}

function extractCandidateDetails(
  object: Record<string, unknown>,
  sourceTool: string,
  evidenceSummary: string,
): Pick<ExternalUseCandidate,
  "externalActor" | "externalCodePath" | "externalCommitSha" | "externalCommitUrl" |
  "externalPackageName" | "externalPackageVersion" | "externalLineageRepositories" | "externalRemixType" | "externalUseAt" | "sourceEventAt" | "relationship"> {
  const commit = asRecord(object.commit) ?? asRecord(object.latest_commit) ?? asRecord(object.head_commit);
  const author = asRecord(commit?.author) ?? asRecord(object.author);
  const packageInfo = asRecord(object.package);
  const release = asRecord(object.release);
  const externalActor = firstText(author ?? {}, ["login", "username", "name"], 160)
    ?? cleanText(commit?.author, 160)
    ?? cleanText(object.author, 160)
    ?? firstText(object, ["author_login", "author_name", "commit_author"], 160);
  const externalCodePath = firstText(object, ["path", "file_path", "filename", "file_name", "blob_path"], 500);
  const externalCommitSha = safeCommitSha(
    object.commit_sha ?? object.commitSha ?? commit?.sha ?? commit?.oid,
  );
  const externalCommitUrl = normalizeHttpUrl(
    firstText(commit ?? {}, ["html_url", "url"], 2_000)
      ?? firstText(object, ["commit_url"], 2_000)
      ?? "",
  );
  const externalPackageName = firstText(object, ["package_name"], 200)
    ?? firstText(packageInfo ?? {}, ["name", "package_name"], 200);
  const externalPackageVersion = firstText(object, ["package_version", "version", "tag_name"], 120)
    ?? firstText(packageInfo ?? {}, ["version"], 120)
    ?? firstText(release ?? {}, ["tag_name", "version"], 120);
  const lineageObjects = [
    asRecord(object.parent),
    asRecord(object.source),
    asRecord(object.original_repository),
    asRecord(object.remix_source),
  ].filter((value): value is Record<string, unknown> => Boolean(value));
  const lineageValues = [
    firstText(object, ["remix_of", "derived_from", "based_on", "copied_from", "origin_repository", "parent_repository", "source_repository"], 500),
    ...lineageObjects.map((value) => firstText(value, ["full_name", "repository_full_name", "repo"], 500)),
  ].filter((value): value is string => Boolean(value));
  const externalLineageRepositories = [...new Set(lineageValues.map((value) => {
    if (/^https?:\/\//i.test(value)) {
      const parsed = parseGitHubRepository(value);
      return parsed?.repository;
    }
    return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) ? value : undefined;
  }).filter((value): value is string => Boolean(value)))];
  const externalRemixType = firstText(object, ["remix_type", "derivation_type", "relationship_type"], 120)
    ?? (object.fork === true ? "fork" : externalLineageRepositories.length ? "remix/derivative" : undefined);
  const externalUseAt = firstTimestamp(object.external_use_at, object.used_at, object.usage_at);
  const sourceEventAt = firstTimestamp(
    commit && asRecord(commit.author)?.date,
    commit && asRecord(commit.committer)?.date,
    object.committed_at,
    object.published_at,
    object.released_at,
  );

  return {
    externalActor,
    externalCodePath,
    externalCommitSha,
    externalCommitUrl,
    externalPackageName,
    externalPackageVersion,
    externalLineageRepositories,
    externalRemixType,
    externalUseAt,
    sourceEventAt,
    relationship: relationshipFor(object, sourceTool, evidenceSummary),
  };
}

export function extractExternalUseCandidates(options: {
  result: unknown;
  project: ExternalUseProject;
  source: ExternalUseSource;
  sourceTool: string;
  discoveryQuery: string;
  observedAt?: string;
}): ExternalUseCandidate[] {
  const observedAt = options.observedAt ?? new Date().toISOString();
  const canonical = options.project.repository.toLowerCase();
  const candidates = new Map<string, ExternalUseCandidate>();

  for (const object of collectObjects(options.result)) {
    const evidenceUrl = objectUrl(object);
    if (!evidenceUrl) continue;

    const repo = objectRepository(object, evidenceUrl);
    const externalRepository = repo?.repository;
    const externalOwner = repo?.owner;
    if (externalRepository?.toLowerCase() === canonical) continue;
    if (externalOwner?.toLowerCase() === "jussray") continue;

    const title = firstText(object, ["title", "name", "full_name", "repository_name"], 300)
      ?? externalRepository
      ?? new URL(evidenceUrl).hostname;
    const evidenceSummary = firstText(object, [
      "summary",
      "description",
      "relationship_summary",
      "usage_summary",
    ]) ?? "Public evidence was discovered, but its purpose was not described.";

    const key = evidenceUrl.toLowerCase() + "|" + (externalRepository?.toLowerCase() ?? "");
    const candidate: ExternalUseCandidate = {
      source: options.source,
      sourceTool: options.sourceTool,
      evidenceUrl,
      externalOwner,
      externalRepository,
      ...extractCandidateDetails(object, options.sourceTool, evidenceSummary),
      title,
      evidenceSummary,
      discoveryQuery: options.discoveryQuery.slice(0, 1_000),
      observedAt,
    };
    const previous = candidates.get(key);
    if (!previous || candidateDetailScore(candidate) > candidateDetailScore(previous)) {
      candidates.set(key, candidate);
    }
  }

  return [...candidates.values()].slice(0, 100);
}

function hashEvidence(project: ExternalUseProject, candidate: ExternalUseCandidate): string {
  return createHash("sha256")
    .update([
      project.slug,
      candidate.evidenceUrl.toLowerCase(),
      candidate.externalRepository?.toLowerCase() ?? "",
    ].join("|"))
    .digest("hex");
}

function classify(
  project: ExternalUseProject,
  candidate: ExternalUseCandidate,
): Pick<NormalizedExternalUse, "classification" | "confidence"> {
  const haystack = (candidate.title + " " + candidate.evidenceSummary + " " + candidate.evidenceUrl).toLowerCase();
  const repository = project.repository.toLowerCase();
  const repositoryName = repository.split("/")[1] ?? repository;

  if (/fork/i.test(candidate.sourceTool) && candidate.externalRepository) {
    return { classification: "confirmed", confidence: 0.98 };
  }
  if (candidate.externalLineageRepositories?.some((repository) => repository.toLowerCase() === project.repository.toLowerCase())) {
    return { classification: "probable", confidence: 0.9 };
  }
  if (haystack.includes(repository) || haystack.includes("github.com/" + repository)) {
    return { classification: "probable", confidence: 0.82 };
  }
  if (haystack.includes(repositoryName.toLowerCase())) {
    return { classification: "possible", confidence: 0.58 };
  }
  return { classification: "possible", confidence: 0.4 };
}

function fiveWOneH(candidate: ExternalUseCandidate): ExternalUseFiveWOneH {
  const owner = candidate.externalOwner ?? UNKNOWN;
  const repository = candidate.externalRepository ? " (" + candidate.externalRepository + ")" : "";
  const actor = candidate.externalActor ?? UNKNOWN;
  const who = "External repository owner: " + owner + repository + "; individual code author/contributor: " + actor + ".";
  const codePath = candidate.externalCodePath ?? UNKNOWN;
  const commit = candidate.externalCommitSha ?? UNKNOWN;
  const commitUrl = candidate.externalCommitUrl ?? UNKNOWN;
  const packageName = candidate.externalPackageName ?? UNKNOWN;
  const packageVersion = candidate.externalPackageVersion ?? UNKNOWN;
  const lineage = candidate.externalLineageRepositories?.length ? candidate.externalLineageRepositories.join(", ") : UNKNOWN;
  const remixType = candidate.externalRemixType ?? UNKNOWN;
  const relationship = candidate.relationship ?? "possible reference or derivation (not confirmed)";
  const useTime = candidate.externalUseAt ?? UNKNOWN;
  const sourceTime = candidate.sourceEventAt ?? UNKNOWN;

  return {
    who,
    what: "Observed relationship: " + relationship + ". External code artifact/path: " + codePath +
      ". External commit SHA: " + commit + ". Commit evidence URL: " + commitUrl +
      ". Package: " + packageName + "; version: " + packageVersion +
      ". Remix/derivative type: " + remixType + ". Original/source/parent repositories: " + lineage +
      ". Exact copied or executed lines are not asserted unless the linked public evidence exposes them.",
    where: candidate.evidenceUrl,
    when: "External-use event time: " + useTime + ". Public source/commit timestamp: " + sourceTime +
      ". First observed by FCR: " + candidate.observedAt + ". Latest observation in this scan: " + candidate.observedAt + ".",
    why: candidate.evidenceSummary === "Public evidence was discovered, but its purpose was not described."
      ? "The outside party's purpose is not verified from the available public evidence."
      : candidate.evidenceSummary,
    how: "Detected through " + candidate.source + " / " + candidate.sourceTool +
      " using public repository names, URLs, and exposed metadata only; private source code, secrets, and private user data were not sent to the search provider.",
  };
}

export function normalizeExternalUse(
  project: ExternalUseProject,
  candidate: ExternalUseCandidate,
): NormalizedExternalUse {
  const classification = classify(project, candidate);
  return {
    ...candidate,
    evidenceHash: hashEvidence(project, candidate),
    ...classification,
    fiveWOneH: fiveWOneH(candidate),
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function renderExternalUseDigest(options: {
  generatedAt: string;
  items: ExternalUseDigestItem[];
  newItemCount: number;
  warnings?: string[];
}): { subject: string; html: string; text: string } {
  const incomplete = Boolean(options.warnings?.length);
  const coverageNotice = "Coverage incomplete: one or more public evidence providers did not return a complete result.";
  const scopeNotice = "Scope: public evidence only. Private or unindexed use is not observable; zero tracked results do not establish absence of external use.";
  const subject = "[Founder Control Room] External code-use ledger: " + options.newItemCount +
    " new / " + options.items.length + " tracked" + (incomplete ? " [COVERAGE INCOMPLETE]" : "");
  const warningText = options.warnings?.length
    ? "\nCoverage warnings: " + options.warnings.join(", ")
    : "";
  const textItems = options.items.length
    ? options.items.map((item, index) => [
      (index + 1) + ". " + item.projectName + ": " + item.title,
      "Source project: " + item.projectRepository,
      "Classification: " + item.classification + " (" + Math.round(item.confidence * 100) + "%)",
      "Who: " + item.fiveWOneH.who,
      "What: " + item.fiveWOneH.what,
      "Where: " + item.fiveWOneH.where,
      "When: " + item.fiveWOneH.when,
      "First seen by FCR: " + item.firstSeenAt,
      "Last seen by FCR: " + item.lastSeenAt,
      "What the public evidence says: " + item.fiveWOneH.why,
      "How discovered: " + item.fiveWOneH.how,
    ].join("\n")).join("\n\n")
    : "No public external-use evidence is currently tracked.";

  const htmlItems = options.items.length
    ? options.items.map((item) => (
      '<article style="border:1px solid #d8d8e8;border-radius:12px;padding:16px;margin:0 0 14px">' +
      '<h2 style="font-size:17px;margin:0 0 8px">' + escapeHtml(item.projectName) + ": " + escapeHtml(item.title) + "</h2>" +
      "<p><strong>Source project:</strong> " + escapeHtml(item.projectRepository) + "</p>" +
      '<p style="margin:0 0 10px"><strong>' + escapeHtml(item.classification) + "</strong> · " + Math.round(item.confidence * 100) + "% confidence</p>" +
      "<p><strong>Who:</strong> " + escapeHtml(item.fiveWOneH.who) + "</p>" +
      "<p><strong>What:</strong> " + escapeHtml(item.fiveWOneH.what) + "</p>" +
      '<p><strong>Where:</strong> <a href="' + escapeHtml(item.evidenceUrl) + '">' + escapeHtml(item.evidenceUrl) + "</a></p>" +
      "<p><strong>When:</strong> " + escapeHtml(item.fiveWOneH.when) + "</p>" +
      "<p><strong>First seen by FCR:</strong> " + escapeHtml(item.firstSeenAt) + "</p>" +
      "<p><strong>Last seen by FCR:</strong> " + escapeHtml(item.lastSeenAt) + "</p>" +
      "<p><strong>What the public evidence says:</strong> " + escapeHtml(item.fiveWOneH.why) + "</p>" +
      "<p><strong>How discovered:</strong> " + escapeHtml(item.fiveWOneH.how) + "</p>" +
      "</article>"
    )).join("")
    : "<p>No public external-use evidence is currently tracked.</p>";

  const warnings = options.warnings?.length
    ? '<p style="padding:10px;background:#fff7dd;border-radius:8px"><strong>Coverage warnings:</strong> ' +
      escapeHtml(options.warnings.join(", ")) + "</p>"
    : "";

  return {
    subject,
    text: "Founder Control Room external code-use ledger\n" + scopeNotice + "\nGenerated: " + options.generatedAt +
      "\nNew: " + options.newItemCount + "\nTracked: " + options.items.length +
      warningText + (incomplete ? "\n" + coverageNotice : "") + "\n\n" + textItems,
    html: '<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.45;color:#202033;max-width:760px;margin:auto;padding:20px">' +
      '<h1 style="font-size:22px">External code-use ledger</h1>' +
      "<p>Generated " + escapeHtml(options.generatedAt) + " · " + options.newItemCount +
      " new · " + options.items.length + " tracked</p>" +
      warnings +
      "<p>" + escapeHtml(scopeNotice) + "</p>" +
      (incomplete ? "<p><strong>" + escapeHtml(coverageNotice) + "</strong></p>" : "") +
      htmlItems + "</body></html>",
  };
}
