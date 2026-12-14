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

// Walk provider result envelopes, never arbitrary nested owner/link metadata.
// For text search responses accept explicit result URL fields, not every URL in prose.
function collectObjects(value: unknown, allowTextResults: boolean): Record<string, unknown>[] {
  const objects: Record<string, unknown>[] = [];
  const queue: unknown[] = [value];
  const seen = new Set<object>();
  const envelopeKeys = ["items", "results", "repositories", "forks", "matches", "structuredContent", "result", "data", "content"];

  while (queue.length && objects.length < MAX_OBJECTS) {
    const current = queue.shift();
    if (!current) continue;
    if (typeof current === "string") {
      const text = current.trim();
      if (!text) continue;
      if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
        try { queue.push(JSON.parse(text)); continue; } catch { /* Explicit text fields only below. */ }
      }
      if (!allowTextResults) continue;
      const blocks = text.split(/(?=^\s*Title\s*:)/im);
      for (const block of blocks) {
        const url = /^\s*URL\s*:\s*(https?:\/\/[^\s<>"']+)/im.exec(block)?.[1];
        if (!url) continue;
        const title = /^\s*Title\s*:\s*(.+)$/im.exec(block)?.[1];
        const summary = /^\s*(?:Text|Summary|Snippet)\s*:\s*([\s\S]*)$/im.exec(block)?.[1];
        objects.push({ url, title, text: summary ?? block.slice(0, 5_000) });
        if (objects.length >= MAX_OBJECTS) break;
      }
      continue;
    }
    if (typeof current !== "object" || seen.has(current)) continue;
    seen.add(current);
    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }
    const object = current as Record<string, unknown>;
    if (typeof object.text === "string" && (object.type === "text" ||
        (allowTextResults && Object.keys(object).length === 1))) {
      queue.push(object.text);
      continue;
    }
    if (objectUrl(object)) {
      objects.push(object);
      continue;
    }
    for (const key of envelopeKeys) if (object[key] !== undefined) queue.push(object[key]);
  }
  return objects;
}

function parseGitHubRepository(url: string): { owner: string; repository: string } | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.toLowerCase() !== "github.com") return undefined;
    const [owner, repository] = parsed.pathname.split("/").filter(Boolean);
    if (!owner || !repository) return undefined;
    return { owner, repository: `${owner}/${repository.replace(/\.git$/i, "")}` };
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
    return `https://github.com/${fullName}`;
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

  const forkSearch = options.source === "github_mcp" && /(?:^|[_.])(?:list_forks|get_forks)$/.test(options.sourceTool);
  for (const object of collectObjects(options.result, options.source === "exa_mcp")) {
    const evidenceUrl = objectUrl(object);
    if (!evidenceUrl) continue;
    if (options.source === "github_mcp") {
      const url = new URL(evidenceUrl);
      const parsedRepo = parseGitHubRepository(evidenceUrl);
      if (!parsedRepo) continue;
      if (forkSearch) {
        const declared = firstText(object, ["full_name", "repository_full_name", "repo"], 300);
        if (!declared || declared.toLowerCase() !== parsedRepo.repository.toLowerCase() ||
            url.pathname.split("/").filter(Boolean).length !== 2) continue;
      }
    }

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
      "snippet",
      "description",
      "text",
      "content",
      "body",
    ]) ?? "Public evidence was discovered, but its purpose was not described.";

    const key = `${evidenceUrl.toLowerCase()}|${externalRepository?.toLowerCase() ?? ""}`;
    const candidate: ExternalUseCandidate = {
      source: options.source,
      sourceTool: options.sourceTool,
      evidenceUrl,
      externalOwner,
      externalRepository,
      title,
      evidenceSummary,
      discoveryQuery: options.discoveryQuery.slice(0, 1_000),
      observedAt,
    };
    const previous = candidates.get(key);
    if (!previous || candidate.evidenceSummary.length > previous.evidenceSummary.length) {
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
  const haystack = `${candidate.title} ${candidate.evidenceSummary} ${candidate.evidenceUrl}`.toLowerCase();
  const repository = project.repository.toLowerCase();
  const repositoryName = repository.split("/")[1] ?? repository;

  if (((candidate.source === "github_mcp" && /(?:^|[_.])(?:list_forks|get_forks)$/.test(candidate.sourceTool)) || (candidate.source === "github_rest" && candidate.sourceTool === "github_rest_list_forks")) && candidate.externalRepository) {
    return { classification: "confirmed", confidence: 0.98 };
  }
  if (haystack.includes(repository) || haystack.includes(`github.com/${repository}`)) {
    return { classification: "probable", confidence: 0.82 };
  }
  if (haystack.includes(repositoryName.toLowerCase())) {
    return { classification: "possible", confidence: 0.58 };
  }
  return { classification: "possible", confidence: 0.4 };
}

function fiveWOneH(
  project: ExternalUseProject,
  candidate: ExternalUseCandidate,
): ExternalUseFiveWOneH {
  const who = candidate.externalOwner
    ? `${candidate.externalOwner}${candidate.externalRepository ? ` (${candidate.externalRepository})` : ""}`
    : "External actor not established from the available public evidence";

  return {
    who,
    what: `Finding: ${candidate.title}. Possible public relationship to ${project.name} (${project.repository}); see evidence and classification.`,
    where: candidate.evidenceUrl,
    when: candidate.observedAt,
    why: "The outside party's purpose is not verified from the available public evidence. See the separate evidence description for any stated purpose.",
    how: `Detected through ${candidate.sourceTool} using public repository names and URLs only; private source code was not sent to the search provider.`,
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
    fiveWOneH: fiveWOneH(project, candidate),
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


function formatDigestTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Time unavailable";
  const timeZone = "America/New_York";
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone, month: "long", day: "numeric", year: "numeric",
  }).format(date);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone, hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(date).replace(/\s+/g, " ");
  return `${day} at ${time}`;
}

function explainCoverageWarning(warning: string): string {
  if (warning.startsWith("github_mcp_unavailable:")) return "GitHub search was unavailable; check the read-only GitHub connection.";
  if (warning === "github_mcp_no_supported_search_tool") return "GitHub has no supported search tool; check the configured MCP capabilities.";
  if (warning.startsWith("exa_mcp_unavailable:")) return "Exa web search was unavailable; check the free search connection and limits.";
  if (warning === "exa_mcp_no_supported_search_tool") return "Exa has no supported search tool; check the configured MCP capabilities.";
  const cap = /^digest_capped_at_(\d+)$/.exec(warning);
  if (cap) return `Report limit: ${cap[1]} findings; the full ledger may contain more.`;
  if (warning === "digest_previous_receipt_unavailable") return "Previous delivery receipt could not be checked; repeat-email suppression could not be confirmed.";
  return `Unclassified scan warning: ${warning}`;
}

export function renderExternalUseDigest(options: {
  generatedAt: string;
  items: ExternalUseDigestItem[];
  newItemCount: number;
  warnings?: string[];
  runId?: string;
  scannedProjects?: number;
}): { subject: string; html: string; text: string } {
  const incomplete = Boolean(options.warnings?.length);
  const coverageNotice = "Coverage incomplete: one or more scan or reporting limitations were recorded; zero tracked results do not establish absence of external use.";
  const caution = "This report describes public evidence only; it does not prove nobody is using your code or establish infringement.";
  const generatedAt = formatDigestTime(options.generatedAt);
  const coverage = incomplete ? coverageNotice : "No warnings reported by this scan; public monitoring is not exhaustive.";
  const subject = `[Founder Control Room] Code-use monitoring: ${options.newItemCount} new / ${options.items.length} tracked${incomplete ? " [COVERAGE INCOMPLETE]" : ""}`;
  const warnings = [...new Set(options.warnings ?? [])].map(explainCoverageWarning);
  const action = incomplete ? "Action: review the coverage warnings and check affected searches or reporting." : options.newItemCount > 0 ? "Action: review the new evidence before drawing conclusions." : "Action: no immediate evidence review required; monitoring continues.";
  const scanScope = Number.isInteger(options.scannedProjects) && (options.scannedProjects ?? -1) >= 0
    ? `Active projects attempted: ${options.scannedProjects}. Not a scan of every GitHub repository.`
    : "Active project count unavailable. Not a scan of every GitHub repository.";
  const receipt = options.runId ? `Receipt: ${options.runId}` : "Receipt: not supplied";
  const textItems = options.items.length
    ? options.items.map((item, index) => [
      `${index + 1}. ${item.projectName}: ${item.title}`,
      `Classification: ${item.classification} (${Math.round(item.confidence * 100)}%)`,
      `Who: ${item.fiveWOneH.who}`,
      `What: ${item.fiveWOneH.what}`,
      `Where: ${item.fiveWOneH.where}`,
      `When: ${formatDigestTime(item.fiveWOneH.when)}`,
      `Why: ${item.fiveWOneH.why}`,
      `How: ${item.fiveWOneH.how}`,
    ].join("\n")).join("\n\n")
    : "No public external-use evidence is currently tracked.";

  const htmlItems = options.items.length
    ? options.items.map((item) => `
      <article style="border:1px solid #d8d8e8;border-radius:12px;padding:16px;margin:0 0 14px">
        <h2 style="font-size:17px;margin:0 0 8px">${escapeHtml(item.projectName)}: ${escapeHtml(item.title)}</h2>
        <p style="margin:0 0 10px"><strong>${escapeHtml(item.classification)}</strong> · ${Math.round(item.confidence * 100)}% confidence</p>
        <p><strong>Who:</strong> ${escapeHtml(item.fiveWOneH.who)}</p>
        <p><strong>What:</strong> ${escapeHtml(item.fiveWOneH.what)}</p>
        <p><strong>Where:</strong> <a href="${escapeHtml(item.evidenceUrl)}">${escapeHtml(item.evidenceUrl)}</a></p>
        <p><strong>When:</strong> ${escapeHtml(formatDigestTime(item.fiveWOneH.when))}</p>
        <p><strong>Why:</strong> ${escapeHtml(item.fiveWOneH.why)}</p>
        <p><strong>How:</strong> ${escapeHtml(item.fiveWOneH.how)}</p>
      </article>`).join("")
    : "<p>No public external-use evidence is currently tracked.</p>";

  const warningText = warnings.length ? "\nCoverage warnings:\n" + warnings.map((warning) => "- " + warning).join("\n") : "";
  const warningHtml = warnings.length ? `<div style="border:1px solid #b7791f;padding:12px;border-radius:8px"><strong>Coverage warnings</strong><ul style="padding-left:20px">${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul></div>` : "";

  return {
    subject,
    text: [
      "Founder Control Room | External Code-Use Monitoring",
      `Report time: ${generatedAt}`,
      coverage,
      `New findings: ${options.newItemCount}`,
      `Findings listed in this report: ${options.items.length}`,
      scanScope,
      caution,
      action + warningText,
      textItems,
      "Pipeline: Founder Control Room / External Code-Use 5W1H Ledger",
      receipt,
    ].join("\n\n"),
    html: `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="font-family:Arial,sans-serif;line-height:1.5;margin:0;padding:16px">
      <main style="max-width:600px;margin:0 auto;overflow-wrap:anywhere">
      <p style="font-size:14px;margin:0 0 6px">Founder Control Room</p>
      <h1 style="font-size:22px;line-height:1.3;margin:0 0 12px">External Code-Use Monitoring</h1>
      <p style="font-size:14px;margin:0 0 16px">Report time: ${escapeHtml(generatedAt)}</p>
      <p style="margin:0 0 12px"><strong>${escapeHtml(coverage)}</strong></p>
      <p><strong>New findings:</strong> ${options.newItemCount}<br><strong>Findings listed in this report:</strong> ${options.items.length}</p>
      <p>${escapeHtml(scanScope)}</p>
      <p>${escapeHtml(caution)}</p>
      <p><strong>${escapeHtml(action)}</strong></p>
      ${warningHtml}
      ${htmlItems}
      <p style="font-size:12px;line-height:1.5">Pipeline: Founder Control Room / External Code-Use 5W1H Ledger<br>${escapeHtml(receipt)}</p>
      </main>
    </body></html>`,
  };
}
