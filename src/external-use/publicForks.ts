import type { ExternalUseCandidate, ExternalUseProject } from "./types.js";
import type { PublicRepositoryRequest } from "./publicRepository.js";

export type PublicForkScan = {
  status: "complete" | "partial" | "unavailable" | "withheld";
  candidates: ExternalUseCandidate[];
};

const MAX_FORKS = 100;
const MAX_BODY = 2_000_000;

// Only called after a fresh public visibility check. No credentials, redirects,
// arbitrary URLs, private source, or provider-policy override are permitted.
export async function scanPublicForks(
  project: ExternalUseProject,
  publicVerified: boolean,
  request: PublicRepositoryRequest = fetch,
): Promise<PublicForkScan> {
  const empty = (status: PublicForkScan["status"]): PublicForkScan => ({ status, candidates: [] });
  if (!publicVerified || !/^jussray\/[A-Za-z0-9_.-]+$/i.test(project.repository) || /\/\.{1,2}$/.test(project.repository)) return empty("withheld");
  const endpoint = "https://api.github.com/repos/" + project.repository + "/forks?per_page=100";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await request(endpoint, {
      method: "GET", redirect: "error",
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Founder-Control-Room" },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) return empty("unavailable");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0, text = "";
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > MAX_BODY) { await reader.cancel(); return empty("unavailable"); }
        text += decoder.decode(part.value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    const rows: unknown = JSON.parse(text);
    if (!Array.isArray(rows)) return empty("unavailable");
    let partial = rows.length > MAX_FORKS || /rel\s*=\s*"next"/i.test(response.headers.get("link") ?? "");
    const candidates = new Map<string, ExternalUseCandidate>();
    const observedAt = new Date().toISOString();
    for (const row of rows.slice(0, MAX_FORKS)) {
      if (!row || typeof row !== "object" || typeof row.full_name !== "string" ||
          !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(row.full_name) ||
          row.fork !== true || row.private !== false ||
          row.html_url !== "https://github.com/" + row.full_name) { partial = true; continue; }
      const [owner, name] = row.full_name.split("/");
      if (owner.toLowerCase() === "jussray") continue;
      if (/^\.{1,2}$/.test(owner) || /^\.{1,2}$/.test(name)) { partial = true; continue; }
      candidates.set(row.full_name.toLowerCase(), {
        source: "github_rest", sourceTool: "github_rest_list_forks",
        evidenceUrl: row.html_url, externalOwner: owner, externalRepository: row.full_name,
        title: row.full_name, evidenceSummary: "Public fork returned by GitHub's fork endpoint for " + project.repository + ".",
        discoveryQuery: endpoint, observedAt,
      });
    }
    return { status: partial ? "partial" : "complete", candidates: [...candidates.values()] };
  } catch {
    return empty("unavailable");
  } finally { clearTimeout(timer); }
}
