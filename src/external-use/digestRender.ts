import type { ExternalUseDigestItem, ExternalUseProjectCoverage } from "./types.js";

export type UseKind = "copy" | "fork" | "remix" | "dependent" | "reference" | "unknown";
export type DetectMethod = "code-search" | "fork-graph" | "dependency-graph" | "similarity" | "repository-search" | "web-search" | "unknown";
export interface UseFinding {
  yourRepo: string; yourPath?: string; kind: UseKind; method: DetectMethod;
  actor: string; actorUrl?: string; locationUrl: string; firstSeen: string; lastSeen: string;
  title?: string; recordedWhat?: string; recordedHow?: string;
  confidence?: "exact" | "high" | "medium" | "low"; license?: string;
  why?: string; classification?: string; confidenceScore?: number; evidenceSummary?: string; sourceTool?: string;
}
export interface DigestInput {
  generatedAt: string; windowStart: string; windowEnd: string; reservationId: string;
  activeProjectsAttempted: number; activeProjectsCompleted: number; failedProjects: string[];
  activeProjectsExcluded?: number;
  warnings: string[]; findings: UseFinding[]; listLimit: number; totalLedgerCount: number;
  newItemCount: number;
  newLedgerCount?: number | null;
  projectCoverage?: ExternalUseProjectCoverage[];
  scanActivity?: { candidates: number; inserted: number; refreshed: number; sourceCounts: Record<string, number> };
}
const TZ = "America/New_York";
export function fmtET(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "Time unavailable";
  const day = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "long", day: "numeric", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(date).replace(/\s+/g, " ");
  return `${day} at ${time}`;
}
export function translateWarning(w: string): string {
  const priorRetry = /^(github|exa)_mcp_retry_prior_(502|503|504):discover:([a-f0-9]{16})$/.exec(w);
  if (priorRetry) return `${priorRetry[1] === "github" ? "GitHub" : "Exa"} discovery initially returned HTTP ${priorRetry[2]} (receipt ${priorRetry[3]}); see retry outcome.`;
  const provider = /exa/i.test(w) ? "Exa" : /github/i.test(w) ? "GitHub" : "Search provider";
  if (/^digest_capped_at_\d+$/.test(w)) return `Report limit: ${w.split("_").at(-1)} findings; more are in the ledger.`;
  if (w === "digest_new_count_unavailable") return "Whole-ledger new count could not be retrieved; displayed counts remain available.";
  if (w.startsWith("project_registration_unverified:")) return "Exact registered repository identity was unavailable; external search was withheld.";
  if (w.startsWith("project_persist_failed:")) return `Evidence persistence incomplete for ${w.slice("project_persist_failed:".length)}; write totals may be incomplete.`;
  if (w === "digest_previous_receipt_unavailable") return "Previous delivery receipt could not be checked."; 
  if (w === "no_active_projects") return "No active projects were available to scan."; 
  if (w === "github_rest_forks_partial") return "Public GitHub REST fork fallback returned partial coverage; additional forks or malformed records may remain.";
  if (w === "github_rest_forks_unavailable") return "Public GitHub REST fork fallback was unavailable; no zero-use conclusion is possible.";
  if (w === "github_rest_forks_disabled") return "Public GitHub REST fork fallback is not enabled; database and deployment approval are required.";
  if (/^project_discovery_excluded:[^:]+:(restricted|not-public)$/.test(w)) {
    return w.endsWith(":restricted")
      ? "Excluded by the founder’s privacy rules; no external search performed."
      : "Matching GitHub metadata established non-public visibility; no external search performed.";
  }
  if (w.startsWith("project_public_visibility_unverified:")) {
    const reason = w.split(":")[2];
    const details: Readonly<Record<string, string>> = {
      restricted: "Excluded by the founder’s privacy rules.",
      "not-found-or-private": "GitHub did not return public repository metadata.",
      "not-public": "GitHub did not report the repository as public.",
      "rate-limited": "GitHub rate-limited the public metadata check.",
      "access-denied": "GitHub denied the public metadata request.",
      "upstream-error": "GitHub returned an upstream error.",
      "unexpected-status": "GitHub returned an unexpected HTTP status.",
      "identity-mismatch": "GitHub metadata did not match the expected repository.",
      "invalid-metadata": "GitHub returned missing or invalid metadata.",
      "invalid-target": "The target is outside the configured repository scope.",
      oversize: "GitHub metadata exceeded the size limit.",
      timeout: "The GitHub metadata check timed out.",
      "transport-error": "The GitHub metadata request could not be completed.",
    };
    const detail = reason && Object.hasOwn(details, reason) ? details[reason] : undefined;
    return (detail ? detail + " " : "") + "Public visibility was not established; external search withheld for this project. No usage conclusion can be drawn.";
  }
  if (w.startsWith("project_incomplete:")) return `Project scan incomplete: ${w.slice("project_incomplete:".length)}.`;
  const retry = /^(github|exa)_mcp_retry_(recovered|exhausted):discover$/.exec(w);
  if (retry) return retry[2] === "recovered"
    ? `${provider} capability discovery recovered on its bounded retry; historical failure remains recorded.`
    : `${provider} capability discovery exhausted its bounded retry; coverage remains incomplete.`;
  const missing = /^(github|exa)_mcp_missing_capability:([a-z_]+)$/.exec(w);
  if (missing) return `${provider} is missing the configured ${missing[2]} capability.`;
  const operation = /^(github|exa)_mcp_operation_([a-z0-9_]+):([a-z_]+)$/.exec(w);
  if (operation) {
    const [, , category, name] = operation;
    const reason = category === "401" || category === "403" ? "denied access"
      : category === "429" ? "reported a request limit"
      : category === "timeout" ? "timed out"
      : category === "configuration" ? "has incomplete connection configuration"
      : category === "policy" ? "was blocked by policy"
      : category === "404" ? "could not find the requested resource"
      : category === "402" ? "requires payment or quota review"
      : category === "evidence" ? "could not persist or resolve evidence"
      : category === "capability" ? "has an unavailable tool"
      : category === "tool_error" ? "reported a tool error"
      : /^5\d\d$/.test(category) ? "reported a server error"
      : "failed for an unclassified reason";
    return `${provider} ${reason} during ${name}; coverage is incomplete.`;
  }
  if (w.includes("_no_supported_search_tool")) return `${provider} has no supported search tool; check its MCP configuration.`;
  if (w.includes("_unavailable:")) return `${provider} search was unavailable; check the read-only connection and provider status. Error reference: ${w.split(":").at(-1)}.`;
  if (/incomplete_results/i.test(w)) return `${provider} reported partial results; matches may be missing.`;
  if (/abuse|secondary|rate.?limit|\b429\b/i.test(w)) return `${provider} reported a request limit; coverage may be reduced.`;
  if (/\b403\b/i.test(w)) return `${provider} denied access; check authorization and provider restrictions.`;
  if (/timeout|timed.?out/i.test(w)) return `${provider} search timed out; coverage may be incomplete.`;
  if (/\b404\b|not.?found/i.test(w)) return `${provider} could not locate or access a requested resource.`;
  return `Provider notice: ${w}`;
}
const KIND_LABEL: Record<UseKind, string> = { copy: "Reported code copy", fork: "Fork of your repo", remix: "Reported modified copy", dependent: "Package dependency", reference: "Repository reference", unknown: "Possible relationship — not established" };
const METHOD_LABEL: Record<DetectMethod, string> = { "code-search": "GitHub code search for public repository references", "fork-graph": "GitHub fork list", "dependency-graph": "Dependency graph", similarity: "Similarity search", "repository-search": "GitHub repository search", "web-search": "Public web search", unknown: "Detection method not established" };

export function classifyUseKind(repository: string, evidence: string, sourceTool: string, classification: string): UseKind {
  if (/(?:^|[_.])(?:list_forks|get_forks)$/.test(sourceTool) && classification === "confirmed") return "fork";
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) return "unknown";
  const target = "(?:https?://github\\.com/|github\\.com/)?" + repository.replaceAll(".", "\\.") + "(?![\\w-]|\\.+[\\w-])";
  const reported = (phrase: string) => {
    const matches = evidence.matchAll(new RegExp("\\b(?:" + phrase + ")\\s+" + target, "gi"));
    for (const match of matches) {
      const index = match.index ?? 0;
      const context = evidence.slice(Math.max(0, index - 160), index).split(/[.!?;\n]/).at(-1) ?? "";
      if (!/\b(?:not|never|no|without|may|might|could|possibly|allegedly|unclear|whether|unverified|suspected|[a-z]+n['’]t)\b/i.test(context)) return true;
    }
    return false;
  };
  if (reported("adapted from|derived from|remixed from|modified from|based on")) return "remix";
  if (reported("copied from|reproduced from|vendored from")) return "copy";
  if (reported("depends on|dependency on|requires|imports")) return "dependent";
  if (new RegExp("(^|[^\\w./-])" + target, "i").test(evidence)) return "reference";
  return "unknown";
}
function publicActorProfile(owner: string | undefined, evidenceUrl: string): string | undefined {
  if (!owner || !/^[A-Za-z0-9-]+$/.test(owner)) return undefined;
  try {
    const url = new URL(evidenceUrl);
    if (url.hostname === "github.com" && url.pathname.split("/")[1]?.toLowerCase() === owner.toLowerCase()) return "https://github.com/" + owner;
  } catch { /* No verified public profile. */ }
  return undefined;
}

export function toUseFinding(item: ExternalUseDigestItem): UseFinding {
  const tool = item.sourceTool ?? "";
  const method: DetectMethod = /(?:^|[_.])(?:list_forks|get_forks)$/.test(tool) ? "fork-graph" : tool === "search_code" ? "code-search" : /^(search_repositories|search_repos)$/.test(tool) ? "repository-search" : /^(deep_search_exa|web_search_advanced_exa|web_search_exa)$/.test(tool) ? "web-search" : "unknown";
  return { yourRepo: item.projectRepository, title: item.title, recordedWhat: item.fiveWOneH.what, recordedHow: item.fiveWOneH.how, kind: classifyUseKind(item.projectRepository, item.evidenceSummary, tool, item.classification), method, actor: item.fiveWOneH.who, actorUrl: publicActorProfile(item.externalOwner, item.evidenceUrl), locationUrl: item.evidenceUrl, firstSeen: item.firstSeenAt, lastSeen: item.lastSeenAt, classification: item.classification, confidenceScore: Number.isFinite(item.confidence) ? item.confidence : undefined, why: item.fiveWOneH.why, evidenceSummary: item.evidenceSummary, sourceTool: item.sourceTool };
}
const htmlEscapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\x27": "&#39;" };
const esc = (s: string): string => s.replace(/[&<>"\x27]/g, c => htmlEscapes[c] ?? c);
function link(value: string, label = value): string {
  try { const url = new URL(value); if (url.protocol === "https:" || url.protocol === "http:") return `<a href="${esc(url.toString())}">${esc(label)}</a>`; } catch { /* Keep invalid links as text. */ }
  return esc(label);
}
// Presentation/receipt notices do not mean the underlying scan failed.
export function isCoverageWarning(warning: string): boolean {
  return !/^digest_capped_at_\d+$/.test(warning) && warning !== "digest_previous_receipt_unavailable" && warning !== "digest_new_count_unavailable" && !/^(github|exa)_mcp_retry_recovered:discover$/.test(warning) && !/^(github|exa)_mcp_retry_prior_(502|503|504):discover:[a-f0-9]{16}$/.test(warning);
}
function coverage(d: DigestInput) {
  const full = Number.isInteger(d.activeProjectsAttempted) && d.activeProjectsAttempted > 0 && d.activeProjectsCompleted === d.activeProjectsAttempted && d.failedProjects.length === 0 && !d.warnings.some(isCoverageWarning);
  const excluded = d.activeProjectsExcluded;
  const exclusionLine = typeof excluded === "number" && Number.isInteger(excluded) && excluded >= 0 && excluded <= d.activeProjectsAttempted
    ? ` ${excluded} excluded by privacy policy or affirmative non-public metadata; ${d.activeProjectsCompleted} of ${d.activeProjectsAttempted - excluded} remaining projects completed (unverified visibility remains unresolved).`
    : "";
  return { full, line: `Checked ${d.activeProjectsCompleted} of ${d.activeProjectsAttempted} active projects to configured provider completion.${exclusionLine} Not a scan of every GitHub repository.` };
}
function zeroExplain(d: DigestInput): string {
  return coverage(d).full ? "No public external-use evidence is currently tracked. This report covers only configured public discovery; it does not prove nobody is using your code." : "No public external-use evidence is currently tracked, but coverage is incomplete. Zero here does not mean your code is unused; zero tracked results do not establish absence of external use.";
}
const listing = (d: DigestInput) => `Showing ${d.findings.length} of ${d.totalLedgerCount} total findings (non-dismissed ledger; email limit ${d.listLimit}).`;
function status(d: DigestInput): string {
  if (!coverage(d).full) return "COVERAGE INCOMPLETE";
  return (d.newLedgerCount ?? d.newItemCount) > 0 ? "NEW FINDINGS" : "NO NEW FINDINGS LISTED";
}
function nextAction(d: DigestInput): string {
  const actions: string[] = [];
  if (!coverage(d).full) {
    if (d.warnings.some(w => w.startsWith("project_public_visibility_unverified:"))) {
      actions.push("Check the public GitHub metadata warnings before changing search-provider credentials. Keep restricted repositories excluded.");
    } else if (d.activeProjectsExcluded && d.activeProjectsCompleted + d.activeProjectsExcluded === d.activeProjectsAttempted && d.failedProjects.length === 0) {
      actions.push("Keep excluded repositories out of external discovery. Configured public scanning does not cover private or restricted code.");
    } else {
      actions.push("Review the provider warnings and restore the affected read-only connections before relying on scan coverage.");
    }
  }
  if ((d.newLedgerCount ?? d.newItemCount) > 0) actions.push("Review the new evidence links; confirm the relationship and license before drawing conclusions.");
  if (d.newLedgerCount === null) actions.push("Reconcile the unavailable whole-ledger new count before interpreting this report.");
  if (d.warnings.includes("digest_previous_receipt_unavailable")) actions.push("Reconcile the previous delivery receipt; do not assume the prior email arrived.");
  if (!actions.length) actions.push("No immediate action from this report. Existing findings remain available for review; configured monitoring continues.");
  return actions.join(" ");
}
function activityLines(d: DigestInput): string[] {
  if (!d.scanActivity) return [];
  const a = d.scanActivity;
  const sources = Object.entries(a.sourceCounts).sort(([left], [right]) => left.localeCompare(right));
  return [
    `Scan activity: ${a.candidates} candidates · ${a.inserted} inserted · ${a.refreshed} refreshed`,
    "Candidates are discovery results, not verified copying; inserts and refreshes are ledger operations.",
    ...(sources.length ? ["Provider results (may overlap): " + sources.map(([name, count]) => `${name}: ${count}`).join(" · ")] : ["Provider result counts unavailable or no operations returned counts."]),
  ];
}
function classificationLine(d: DigestInput): string {
  const confirmed = d.findings.filter(f => f.classification === "confirmed").length;
  const probable = d.findings.filter(f => f.classification === "probable").length;
  const possible = d.findings.filter(f => f.classification === "possible").length;
  const other = d.findings.length - confirmed - probable - possible;
  return `Classification of displayed findings only: ${confirmed} confirmed relationships · ${probable} probable · ${possible} possible · ${other} other/unclassified. A confirmed relationship does not establish infringement.`;
}
function warningLines(d: DigestInput): string[] {
  return [...new Set(d.warnings)].map(translateWarning);
}
function wholeLedgerNewLine(d: DigestInput): string {
  return typeof d.newLedgerCount === "number" ? `${d.newLedgerCount} new tracked across the ledger during this window.` : "Whole-ledger new count unavailable; listed count is not the total.";
}
function projectCoverageLines(d: DigestInput): string[] {
  if (!d.projectCoverage) return ["Per-repository coverage unavailable."];
  return d.projectCoverage.map(p => {
    const counts = Object.entries(p.sourceCounts).sort(([a], [b]) => a.localeCompare(b)).map(([tool, count]) => `${tool}: ${count}`);
    return `${p.repository} — ${p.exclusion ? "Not scanned (excluded)" : p.completed ? "Configured scan complete" : "Incomplete"} | ${counts.length ? counts.join(" · ") : "No provider counts available"}${p.warnings.length ? " | " + p.warnings.map(translateWarning).join(" · ") : ""}`;
  });
}
export function renderSubject(d: DigestInput): string {
  const newCount = typeof d.newLedgerCount === "number" ? `${d.newLedgerCount} new tracked · ${d.newItemCount} new listed` : `${d.newItemCount} new listed`;
  return `[FCR] ${status(d)} | ${newCount} · ${d.totalLedgerCount} tracked | ${fmtET(d.generatedAt)}`;
}
function findingFields(f: UseFinding): Array<[string, string]> {
  return [ ["Your code", f.yourRepo + (f.yourPath ? `/${f.yourPath}` : "")], ["Original code path", f.yourPath ?? "not verified"], ["Finding", f.title ?? "Title unavailable"], ["What", f.recordedWhat ?? "Specific relationship not established"], ["Who", f.actor], ["Where", f.locationUrl], ["When", `first seen ${fmtET(f.firstSeen)}; last seen ${fmtET(f.lastSeen)}`], ["Why", f.why ?? "Purpose not established"], ["How", f.recordedHow ?? `${METHOD_LABEL[f.method]}${f.sourceTool ? ` (${f.sourceTool})` : ""}`], ["Discovery method", `${METHOD_LABEL[f.method]}${f.sourceTool ? ` (${f.sourceTool})` : ""}`], ["Evidence", f.evidenceSummary ?? "No additional summary recorded"], ["Classification", `${f.classification ?? "Unverified"}${f.confidenceScore !== undefined ? ` · ${Math.round(f.confidenceScore * 100)}% classifier score` : f.confidence ? ` · ${f.confidence} confidence` : ""}`], ["License", f.license ?? "Not verified"] ];
}
export function renderText(d: DigestInput): string {
  const c = coverage(d);
  return [
    "FOUNDER CONTROL ROOM | EXTERNAL CODE-USE LEDGER",
    status(d),
    `New listed: ${d.newItemCount} | Total tracked: ${d.totalLedgerCount} | Projects completed: ${d.activeProjectsCompleted}/${d.activeProjectsAttempted}`,
    ...(d.totalLedgerCount === 0 ? [zeroExplain(d)] : []),
    "", "YOUR NEXT ACTION", nextAction(d),
    "", "EVIDENCE & FINDINGS",
    wholeLedgerNewLine(d), `New findings listed in this report: ${d.newItemCount}`, listing(d), classificationLine(d),
    "Public evidence does not establish infringement.",
    ...d.findings.flatMap((f, n) => ["", `${n + 1}. ${KIND_LABEL[f.kind]}`, ...findingFields(f).map(([key, value]) => `${key}: ${value}`)]),
    "", "SCAN COVERAGE", c.line,
    ...(d.failedProjects.length ? [`Not completed: ${d.failedProjects.join(", ")}`] : []),
    ...warningLines(d).map(w => `! ${w}`),
    ...activityLines(d),
    "", "REPOSITORY COVERAGE", ...projectCoverageLines(d),
    "Similarity comparison and dependency-graph discovery: not implemented by the configured scanner. Attributed claims are not verified code matches.",
    "", "AUDIT RECEIPT",
    `Generated: ${fmtET(d.generatedAt)}`,
    `Window: ${fmtET(d.windowStart)} to ${fmtET(d.windowEnd)}`,
    `Digest reservation ID: ${d.reservationId}`,
    "Reservation identifies this digest run, not an email delivery confirmation.",
    "Pipeline: Founder Control Room / External Code-Use 5W1H Ledger",
  ].join("\n");
}

export function renderHtml(d: DigestInput): string {
  const c = coverage(d);
  const rows = d.findings.map((f, n) => `<tr><td style="padding:14px 0;border-top:1px solid #e2e8f0;overflow-wrap:anywhere"><strong>${n + 1}. ${esc(KIND_LABEL[f.kind])}</strong>${findingFields(f).map(([key, value]) => `<div><b>${esc(key)}:</b> ${key === "Where" ? link(value) : key === "Who" && f.actorUrl ? link(f.actorUrl, value) : esc(value)}</div>`).join("")}</td></tr>`).join("");
  const panel = c.full ? "#eef5f2" : "#fff3df";
  const ink = c.full ? "#17473b" : "#7a4100";
  const metrics = [["New listed", d.newItemCount], ["Total tracked", d.totalLedgerCount], ["Projects completed", `${d.activeProjectsCompleted}/${d.activeProjectsAttempted}`]].map(([label, value]) => `<td width="33%" style="padding:10px 4px;vertical-align:top;text-align:center;border:1px solid #e2e8f0"><div style="font-size:22px;font-weight:bold">${esc(String(value))}</div><div style="font-size:12px">${esc(String(label))}</div></td>`).join("");
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#eef1f5"><table role="presentation" width="100%" style="max-width:640px;margin:0 auto;background:#fff;font:15px/1.5 Arial,sans-serif;color:#152238"><tr><td style="padding:20px 16px;overflow-wrap:anywhere"><div style="font-size:12px;letter-spacing:1px;font-weight:bold;color:#475569">FOUNDER CONTROL ROOM</div><h1 style="font-size:23px;line-height:1.2;margin:8px 0 16px">External code-use ledger</h1><div style="padding:12px;background:${panel};color:${ink};font-weight:bold">${esc(status(d))}</div><table role="presentation" width="100%" cellspacing="4" style="margin:10px 0;border-collapse:separate"><tr>${metrics}</tr></table>${d.totalLedgerCount === 0 ? `<p>${esc(zeroExplain(d))}</p>` : ""}<h2 style="font-size:17px;margin:20px 0 6px">Your next action</h2><p style="margin:0 0 16px">${esc(nextAction(d))}</p><h2 style="font-size:17px;margin:20px 0 6px">Evidence &amp; findings</h2><p>${esc(wholeLedgerNewLine(d))}</p><div>New findings listed in this report: ${esc(String(d.newItemCount))}</div><div>${esc(listing(d))}</div><p>${esc(classificationLine(d))}</p><p>Public evidence does not establish infringement.</p><table role="presentation" width="100%">${rows}</table><h2 style="font-size:17px;margin:20px 0 6px">Scan coverage</h2><div>${esc(c.line)}</div>${d.failedProjects.length ? `<p><b>Not completed:</b> ${esc(d.failedProjects.join(", "))}</p>` : ""}${d.warnings.length ? `<ul style="padding-left:20px">${warningLines(d).map(w => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}${activityLines(d).map(line => `<p style="margin:6px 0">${esc(line)}</p>`).join("")}<h2 style="font-size:17px;margin:20px 0 6px">Repository coverage</h2>${projectCoverageLines(d).map(line => `<p>${esc(line)}</p>`).join("")}<p>Similarity comparison and dependency-graph discovery: not implemented by the configured scanner. Attributed claims are not verified code matches.</p><h2 style="font-size:17px;margin:20px 0 6px">Audit receipt</h2><div style="font-size:13px;color:#475569">Generated: ${esc(fmtET(d.generatedAt))}<br>Window: ${esc(fmtET(d.windowStart))} to ${esc(fmtET(d.windowEnd))}<br>Digest reservation ID: <code>${esc(d.reservationId)}</code><br>Reservation identifies this digest run, not an email delivery confirmation.<br>Pipeline: Founder Control Room / External Code-Use 5W1H Ledger</div></td></tr></table></body></html>`;
}
