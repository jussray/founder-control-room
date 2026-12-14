import { createHash } from "node:crypto";

type Provider = "github" | "exa";
type Coverage = { partial: boolean; error: boolean };

// Inspect protocol envelopes, not arbitrary web page prose or individual search hits.
export function inspectSearchCoverage(result: unknown): Coverage {
  const coverage: Coverage = { partial: false, error: false };
  const pending: Array<{ value: unknown; depth: number; fromArray?: boolean }> = [{ value: result, depth: 0 }];
  let inspected = 0;
  let namedResultCount = 0;
  while (pending.length && inspected++ < 100) {
    const entry = pending.shift()!;
    const { value, depth, fromArray } = entry;
    if (depth > 6) { coverage.partial = true; continue; }
    if (typeof value === "string") {
      const text = value.trim();
      if (text.length > 1_000_000) { coverage.partial = true; continue; }
      if (!text.startsWith("{") && !text.startsWith("[")) {
        // The text-result extractor accepts explicit URL fields. Count these
        // conservatively alongside named lists, without interpreting prose flags.
        namedResultCount += (text.match(/^\s*URL\s*:\s*https?:\/\/[^\s<>"']+/gim) ?? []).length;
        if (namedResultCount > 100) coverage.partial = true;
        continue;
      }
      try { pending.push({ value: JSON.parse(text), depth: depth + 1, fromArray }); }
      catch { coverage.partial = true; }
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length > 100) coverage.partial = true;
      for (const item of value.slice(0, 100)) pending.push({ value: item, depth: depth + 1, fromArray: true });
      continue;
    }
    if (!value || typeof value !== "object") continue;
    const obj = value as Record<string, unknown>;
    // Individual search hits are evidence, not protocol metadata.
    if (fromArray && ["html_url", "evidence_url", "source_url", "repository_url", "web_url", "url", "link", "full_name", "repository_full_name", "repo"].some(key => typeof obj[key] === "string")) continue;
    if (obj.isError === true) coverage.error = true;
    // Count across envelopes, not just within one packet. This is a conservative
    // upper bound: mirrored or duplicate results may also trigger a partial warning.
    const resultLists = ["items", "results", "repositories", "forks", "matches"].map(key => obj[key]).filter(Array.isArray);
    namedResultCount += resultLists.reduce((count, items) => count + items.length, 0);
    const reportedTotal = obj.total_count;
    if (obj.incomplete_results === true || obj.incompleteResults === true ||
        obj.hasMore === true || obj.has_more === true ||
        ["nextCursor", "next_cursor", "nextPageToken", "next_page_token"].some(key => typeof obj[key] === "string" && obj[key].length > 0) ||
        namedResultCount > 100 ||
        resultLists.some(items => typeof reportedTotal === "number" && reportedTotal > items.length)) {
      coverage.partial = true;
    }
    if (typeof obj.text === "string" && Object.keys(obj).length === 1) {
      pending.push({ value: obj.text, depth: depth + 1 });
    }
    for (const key of ["structuredContent", "result", "data"]) {
      if (obj[key] && (typeof obj[key] === "object" || typeof obj[key] === "string")) pending.push({ value: obj[key], depth: depth + 1 });
    }
    if (Array.isArray(obj.content)) {
      if (obj.content.length > 100) coverage.partial = true;
      for (const item of obj.content.slice(0, 100)) {
        if (!item || typeof item !== "object" || item.type !== "text" || typeof item.text !== "string") continue;
        pending.push({ value: item.text, depth: depth + 1 });
      }
    }
  }
  if (pending.length) coverage.partial = true;
  return coverage;
}

function errorCategory(message: string): string {
  const http = /\bHTTP\s+(401|402|403|404|429|5\d\d)\b/i.exec(message);
  if (http) return http[1];
  if (/timed?\s*out|timeout|AbortError/i.test(message)) return "timeout";
  if (/not configured|credential|token is required/i.test(message)) return "configuration";
  if (/invocation blocked|policy denied/i.test(message)) return "policy";
  if (/not advertised|no supported tool/i.test(message)) return "capability";
  if (/tool reported error/i.test(message)) return "tool_error";
  if (/evidence.*(?:lookup|write) failed/i.test(message)) return "evidence";
  return "unknown";
}

export async function runCoverageOperation<T>(
  provider: Provider,
  operation: string,
  warnings: string[],
  action: () => Promise<T>,
  retryBudget?: Set<Provider>,
): Promise<T | undefined> {
  let retried = false;
  for (;;) {
    try {
      const result = await action();
      if (retried) warnings.push(`${provider}_mcp_retry_recovered:${operation}`);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const category = errorCategory(message);
      const reference = createHash("sha256").update(message).digest("hex").slice(0, 16);
      // Only retry capability discovery on explicit gateway/service failure. Never retry
      // provider searches, ambiguous timeouts, auth failures or rate limits here.
      if (!retried && operation === "discover" && retryBudget && !retryBudget.has(provider)
          && /^(502|503|504)$/.test(category)) {
        retryBudget.add(provider);
        warnings.push(`${provider}_mcp_retry_prior_${category}:${operation}:${reference}`);
        retried = true;
        continue;
      }
      warnings.push(`${provider}_mcp_unavailable:${reference}`);
      warnings.push(`${provider}_mcp_operation_${category}:${operation}`);
      if (retried) warnings.push(`${provider}_mcp_retry_exhausted:${operation}`);
      return undefined;
    }
  }
}
