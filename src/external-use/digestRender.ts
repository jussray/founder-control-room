import type { ExternalUseDigestItem } from "./types.js";

export type UseKind = "copy" | "fork" | "remix" | "dependent" | "reference" | "unknown";
export type DetectMethod = "code-search" | "fork-graph" | "dependency-graph" | "similarity" | "repository-search" | "web-search" | "unknown";
export interface UseFinding {
  yourRepo: string; yourPath?: string; kind: UseKind; method: DetectMethod;
  actor: string; actorUrl?: string; locationUrl: string; firstSeen: string; lastSeen: string;
  confidence?: "exact" | "high" | "medium" | "low"; license?: string;
  why?: string; classification?: string; confidenceScore?: number; evidenceSummary?: string; sourceTool?: string;
}
export interface DigestInput {
  generatedAt: string; windowStart: string; windowEnd: string; reservationId: string;
  activeProjectsAttempted: number; activeProjectsCompleted: number; failedProjects: string[];
  warnings: string[]; findings: UseFinding[]; listLimit: number; totalLedgerCount: number;
  newItemCount: number;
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
  const provider = /exa/i.test(w) ? "Exa" : /github/i.test(w) ? "GitHub" : "Search provider";
  if (/^digest_capped_at_\d+$/.test(w)) return `Report limit: ${w.split("_").at(-1)} findings; more are in the ledger.`;
  if (w === "digest_previous_receipt_unavailable") return "Previous delivery receipt could not be checked."; 
  if (w === "no_active_projects") return "No active projects were available to scan."; 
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
export function toUseFinding(item: ExternalUseDigestItem): UseFinding {
  const tool = item.sourceTool ?? "";
  const method: DetectMethod = /^(list_forks|get_forks)$/.test(tool) ? "fork-graph" : tool === "search_code" ? "code-search" : /^(search_repositories|search_repos)$/.test(tool) ? "repository-search" : /^(deep_search_exa|web_search_advanced_exa|web_search_exa)$/.test(tool) ? "web-search" : "unknown";
  return { yourRepo: item.projectRepository, kind: method === "fork-graph" && item.classification === "confirmed" ? "fork" : "unknown", method, actor: item.fiveWOneH.who, locationUrl: item.evidenceUrl, firstSeen: item.firstSeenAt, lastSeen: item.lastSeenAt, classification: item.classification, confidenceScore: Number.isFinite(item.confidence) ? item.confidence : undefined, why: item.fiveWOneH.why, evidenceSummary: item.evidenceSummary, sourceTool: item.sourceTool };
}
const htmlEscapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\x27": "&#39;" };
const esc = (s: string): string => s.replace(/[&<>"\x27]/g, c => htmlEscapes[c] ?? c);
function link(value: string, label = value): string {
  try { const url = new URL(value); if (url.protocol === "https:" || url.protocol === "http:") return `<a href="${esc(url.toString())}">${esc(label)}</a>`; } catch { /* Keep invalid links as text. */ }
  return esc(label);
}
function coverage(d: DigestInput) {
  const full = Number.isInteger(d.activeProjectsAttempted) && d.activeProjectsAttempted > 0 && d.activeProjectsCompleted === d.activeProjectsAttempted && d.failedProjects.length === 0 && d.warnings.length === 0;
  return { full, line: `Checked ${d.activeProjectsCompleted} of ${d.activeProjectsAttempted} active projects to configured provider completion. Not a scan of every GitHub repository.` };
}
function zeroExplain(d: DigestInput): string {
  return coverage(d).full ? "No public external-use evidence is currently tracked. This report covers only configured public discovery; it does not prove nobody is using your code." : "No public external-use evidence is currently tracked, but coverage is incomplete. Zero here does not mean your code is unused; zero tracked results do not establish absence of external use.";
}
const listing = (d: DigestInput) => `Showing ${d.findings.length} of ${d.totalLedgerCount} total findings (non-dismissed ledger; email limit ${d.listLimit}).`;
export function renderSubject(d: DigestInput): string {
  const label = d.totalLedgerCount === 0 ? "no public evidence tracked" : `${d.totalLedgerCount} tracked finding${d.totalLedgerCount === 1 ? "" : "s"}`;
  return `[Founder Control Room] Code-use report: ${label}${coverage(d).full ? "" : " [COVERAGE INCOMPLETE]"} · ${fmtET(d.generatedAt)}`;
}
function findingFields(f: UseFinding): Array<[string, string]> {
  return [ ["What", f.yourRepo + (f.yourPath ? `/${f.yourPath}` : "")], ["Who", f.actor], ["Where", f.locationUrl], ["When", `first seen ${fmtET(f.firstSeen)}; last seen ${fmtET(f.lastSeen)}`], ["Why", f.why ?? "Purpose not established"], ["How", `${METHOD_LABEL[f.method]}${f.sourceTool ? ` (${f.sourceTool})` : ""}`], ["Evidence", f.evidenceSummary ?? "No additional summary recorded"], ["Classification", `${f.classification ?? "Unverified"}${f.confidenceScore !== undefined ? ` · ${Math.round(f.confidenceScore * 100)}% classifier score` : f.confidence ? ` · ${f.confidence} confidence` : ""}`], ["License", f.license ?? "Not verified"] ];
}
export function renderText(d: DigestInput): string {
  const c = coverage(d);
  return ["Founder Control Room | External Code-Use Monitoring", `Generated: ${fmtET(d.generatedAt)}`, `Window: ${fmtET(d.windowStart)} to ${fmtET(d.windowEnd)}`, `Digest reservation ID: ${d.reservationId}`, "", "COVERAGE", c.full ? "Configured scan completed; public coverage is limited." : "Coverage incomplete:", c.line, ...(d.failedProjects.length ? [`Not completed: ${d.failedProjects.join(", ")}`] : []), ...[...new Set(d.warnings)].map(w => `! ${translateWarning(w)}`), "", "FINDINGS", `New findings listed in this report: ${d.newItemCount}`, listing(d), ...(d.totalLedgerCount === 0 ? [zeroExplain(d)] : []), "Public evidence does not establish infringement.", ...d.findings.flatMap((f, i) => ["", `${i + 1}. ${KIND_LABEL[f.kind]}`, ...findingFields(f).map(([key, value]) => `${key}: ${value}`)]), "", c.full ? "Action: review any new evidence; monitoring continues." : "Action: review coverage warnings and affected connections.", "Pipeline: Founder Control Room / External Code-Use 5W1H Ledger"].join("\n");
}
export function renderHtml(d: DigestInput): string {
  const c = coverage(d);
  const rows = d.findings.map(f => `<tr><td style="padding:12px 0;border-top:1px solid #ddd;overflow-wrap:anywhere"><strong>${esc(KIND_LABEL[f.kind])}</strong>${findingFields(f).map(([key, value]) => `<div><b>${esc(key)}:</b> ${key === "Where" ? link(value) : key === "Who" && f.actorUrl ? link(f.actorUrl, value) : esc(value)}</div>`).join("")}</td></tr>`).join("");
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f6f6f6"><table role="presentation" width="100%" style="max-width:640px;margin:0 auto;background:#fff;padding:16px;font:15px/1.5 Arial,sans-serif;color:#111"><tr><td style="overflow-wrap:anywhere"><h1 style="font-size:20px">Founder Control Room | External Code-Use Monitoring</h1><div>Generated: ${esc(fmtET(d.generatedAt))}</div><div>Window: ${esc(fmtET(d.windowStart))} to ${esc(fmtET(d.windowEnd))}</div><div>Digest reservation ID: <code>${esc(d.reservationId)}</code></div><h2 style="font-size:16px">Coverage</h2><strong>${c.full ? "Configured scan completed; public coverage is limited." : "Coverage incomplete:"}</strong><div>${esc(c.line)}</div>${d.failedProjects.length ? `<div>Not completed: ${esc(d.failedProjects.join(", "))}</div>` : ""}${d.warnings.length ? `<ul>${[...new Set(d.warnings)].map(w => `<li>${esc(translateWarning(w))}</li>`).join("")}</ul>` : ""}<h2 style="font-size:16px">Findings</h2><div>New findings listed in this report: ${d.newItemCount}</div><div>${esc(listing(d))}</div>${d.totalLedgerCount === 0 ? `<p>${esc(zeroExplain(d))}</p>` : ""}<p>Public evidence does not establish infringement.</p><table role="presentation" width="100%">${rows}</table><p>${c.full ? "Action: review any new evidence; monitoring continues." : "Action: review coverage warnings and affected connections."}</p><p>Pipeline: Founder Control Room / External Code-Use 5W1H Ledger</p></td></tr></table></body></html>`;
}
