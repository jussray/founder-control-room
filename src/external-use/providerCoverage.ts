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

type SearchEnvelopeEvidence = { recognized: boolean; complete: boolean };
const unrecognized: SearchEnvelopeEvidence = { recognized: false, complete: false };
const partialEvidence: SearchEnvelopeEvidence = { recognized: true, complete: false };

/**
 * The extraction parser can retain candidate evidence without proving coverage.
 * GitHub REST search has items/total_count/incomplete_results:
 * https://docs.github.com/en/rest/search/search
 * List-forks is a repository array (the existing MCP fixtures also wrap it as items/forks).
 * https://docs.github.com/en/rest/repos/forks
 * Exa structured search results use results; prose is not a zero-result receipt.
 * https://docs.exa.ai/reference/search
 * MCP may wrap JSON in structuredContent or text blocks. Unknown shapes fail closed.
 */
export function affirmativeSearchEnvelope(
  provider: Provider, tool: string, input: unknown, requestedLimit?: number,
): SearchEnvelopeEvidence {
  const fork = provider === "github" && /(?:^|[_.])(?:list_forks|get_forks)$/.test(tool);
  const search = provider === "github" && /(?:^|[_.])(?:search_code|search_repositories|search_repos)$/.test(tool);
  const exa = provider === "exa" && /(?:^|[_.])(?:deep_search_exa|web_search_advanced_exa|web_search_exa)$/.test(tool);
  if (!fork && !search && !exa) return unrecognized;
  const code = /(?:^|[_.])search_code$/.test(tool);
  let visited = 0;
  const httpUrl = (value: unknown): URL | null => {
    if (typeof value !== "string" || value.length > 2000) return null;
    try {
      const u = new URL(value);
      return ["https:", "http:"].includes(u.protocol) && !u.username && !u.password ? u : null;
    } catch { return null; }
  };
  function validRow(row: unknown): boolean {
    if (!row || typeof row !== "object" || Array.isArray(row)) return false;
    const r = row as Record<string, unknown>;
    if (exa) return Boolean(httpUrl(r.url));
    const href = httpUrl(r.html_url);
    if (!href || href.hostname !== "github.com") return false;
    const segments = href.pathname.split("/").filter(Boolean);
    if (code) {
      const repo = r.repository && typeof r.repository === "object" ? (r.repository as Record<string, unknown>).full_name : null;
      return segments.length >= 5 && segments[2] === "blob" && typeof repo === "string" &&
        repo.toLowerCase() === segments.slice(0,2).join("/").toLowerCase();
    }
    return segments.length === 2 && typeof r.full_name === "string" &&
      r.full_name.toLowerCase() === segments.join("/").toLowerCase();
  }
  function list(value: unknown, meta?: Record<string, unknown>): SearchEnvelopeEvidence {
    if (!Array.isArray(value) || value.length > 100 || !value.every(validRow)) return unrecognized;
    if (search) {
      if (!meta || !Number.isSafeInteger(meta.total_count) || typeof meta.total_count !== "number" ||
          meta.total_count < value.length || typeof meta.incomplete_results !== "boolean") return partialEvidence;
      return { recognized: true, complete: meta.total_count === value.length && !meta.incomplete_results };
    }
    // An explicit empty first-page list is valid; a nonempty capped/unknown
    // page is only partial. No claim that search exhausts the public internet.
    return { recognized: true, complete: value.length === 0 ||
      (typeof requestedLimit === "number" && Number.isSafeInteger(requestedLimit) && requestedLimit > value.length) };
  }
  function walk(value: unknown, depth: number): SearchEnvelopeEvidence {
    if (++visited > 100 || depth > 6) return unrecognized;
    if (typeof value === "string") {
      const text = value.trim();
      if (text.length > 1_000_000) return unrecognized;
      if (text.startsWith("{") || text.startsWith("[")) {
        try { return walk(JSON.parse(text),depth+1); } catch { return unrecognized; }
      }
      // Existing Exa text result format can carry evidence, but has no
      // affirmative result count/completion metadata. Never certify zero.
      if (exa && /^Title\s*:/i.test(text)) {
        const blocks = text.split(/(?=^\s*Title\s*:)/im).filter(Boolean);
        if (blocks.length > 0 && blocks.length <= 100 && blocks.every(block =>
          /^\s*Title\s*:\s*[^\r\n]+/i.test(block) &&
          Boolean(httpUrl(/^\s*URL\s*:\s*(https?:\/\/[^\s<>"']+)/im.exec(block)?.[1])) &&
          /^\s*(?:Text|Summary|Snippet)\s*:/im.test(block))) return partialEvidence;
      }
      return unrecognized;
    }
    if (Array.isArray(value)) return fork ? list(value) : unrecognized;
    if (!value || typeof value !== "object") return unrecognized;
    const obj = value as Record<string, unknown>;
    if ((Object.hasOwn(obj,"isError") && obj.isError !== false) ||
        (Object.hasOwn(obj,"success") && obj.success !== true) ||
        (Object.hasOwn(obj,"status") && (typeof obj.status !== "string" || !["ok","success","completed"].includes(obj.status))) ||
        ["error","notice","message","warning"].some(key => Object.hasOwn(obj,key) && obj[key] !== null) ||
        ["errors","notices","warnings"].some(key => Object.hasOwn(obj,key) &&
          !(Array.isArray(obj[key]) && obj[key].length === 0))) return unrecognized;
    // Pagination metadata is protocol evidence at every envelope level,
    // including an MCP text content block that wraps another JSON result.
    const flags = ["incomplete_results","incompleteResults","hasMore","has_more","hasNextPage","has_next_page"];
    const cursors = ["nextCursor","next_cursor","nextPageToken","next_page_token","next","nextPage","next_page","continuationToken","continuation_token","nextToken","next_token"];
    const totalKeys = ["total_count","totalCount"].filter(key=>Object.hasOwn(obj,key));
    if (flags.some(key=>Object.hasOwn(obj,key) && typeof obj[key] !== "boolean") ||
        cursors.some(key=>Object.hasOwn(obj,key) && obj[key] !== null && typeof obj[key] !== "string") ||
        totalKeys.some(key=>typeof obj[key] !== "number" || !Number.isSafeInteger(obj[key]) || (obj[key] as number)<0) ||
        (totalKeys.length===2 && obj.total_count!==obj.totalCount)) return unrecognized;
    const continuation = flags.some(key=>obj[key]===true) ||
      cursors.some(key=>typeof obj[key]==="string" && (obj[key] as string).length>0);
    const total = totalKeys.length ? obj[totalKeys[0]] as number : null;
    const allowedLists = fork ? ["items","forks"] : search ? ["items"] : ["results"];
    const allLists = ["items","forks","repositories","matches","results"];
    const presentLists = allLists.filter(key=>Object.hasOwn(obj,key));
    const wrapped = ["structuredContent","result","data","content","text"].filter(key=>Object.hasOwn(obj,key));
    // MCP content type is an explicit protocol discriminator, not decorative
    // metadata. Only a sole text payload may carry the literal text type.
    if (Object.hasOwn(obj,"type") && (obj.type !== "text" || presentLists.length !== 0 ||
        wrapped.length !== 1 || wrapped[0] !== "text" || typeof obj.text !== "string")) return unrecognized;
    // Do not silently grant completeness to undocumented wrapper metadata.
    // Unknown fields may contain pagination/partial indicators we cannot interpret.
    // Recognized rows can still be retained as evidence with incomplete coverage.
    const commonMetadata = ["isError","success","status","error","errors","notice","notices","message","warning","warnings",...flags,...cursors,...totalKeys];
    // Exa's documented neutral descriptors may accompany structured results.
    // A malformed descriptor or unverified/nonzero cost cannot certify completion;
    // do not infer payment or spend from a provider message.
    const knownLeafMetadata = exa ? ["requestId","searchType","resolvedSearchType","autopromptString","costDollars","searchTime"] : [];
    function exaMetadataValid(): boolean {
      if (!exa || !presentLists.length) return true;
      if (["requestId","autopromptString"].some(key=>Object.hasOwn(obj,key) &&
          (typeof obj[key]!=="string" || (obj[key] as string).length>10000))) return false;
      if (["searchType","resolvedSearchType"].some(key=>Object.hasOwn(obj,key) &&
          (typeof obj[key]!=="string" || !["auto","fast","instant","neural","keyword","deep","deep-reasoning"].includes(obj[key] as string)))) return false;
      if (Object.hasOwn(obj,"searchTime") && (typeof obj.searchTime!=="number" || !Number.isFinite(obj.searchTime) || obj.searchTime<0)) return false;
      if (Object.hasOwn(obj,"costDollars")) {
        const cost=obj.costDollars;
        if (!cost || typeof cost!=="object" || Array.isArray(cost)) return false;
        const c=cost as Record<string,unknown>;
        if (c.total!==0 || Object.keys(c).some(k=>!["total","search","summary","contents"].includes(k))) return false;
        if (Object.hasOwn(c,"summary") && c.summary!==0) return false;
        for (const [key,fields] of [["search",["neural","keyword"]],["contents",["text","highlights","summary"]]] as const) {
          if (!Object.hasOwn(c,key)) continue;
          const part=c[key];
          if (!part || typeof part!=="object" || Array.isArray(part) ||
              Object.entries(part).some(([k,v])=>!fields.includes(k as never)||v!==0)) return false;
        }
      }
      return true;
    }
    const unknownFields = Object.keys(obj).some(key=>![
      ...commonMetadata,...(presentLists.length ? [...allowedLists,...knownLeafMetadata] : [...wrapped,"type"])
    ].includes(key));
    if (presentLists.length) {
      if (presentLists.length !== 1 || !allowedLists.includes(presentLists[0]) || wrapped.length) return unrecognized;
      const evidence = list(obj[presentLists[0]],obj);
      const rows = obj[presentLists[0]];
      if (total!==null && (!Array.isArray(rows) || total<rows.length)) return unrecognized;
      return {...evidence,complete:evidence.complete && !continuation && !unknownFields && exaMetadataValid() &&
        !(total!==null && Array.isArray(rows) && total>rows.length)};
    }
    if (!wrapped.length) return unrecognized;
    const children: SearchEnvelopeEvidence[] = [];
    for (const key of wrapped) {
      if (key === "content") {
        if (!Array.isArray(obj.content) || !obj.content.length || obj.content.length > 100) return unrecognized;
        for (const part of obj.content) {
          if (!part || typeof part !== "object" || part.type !== "text" || typeof part.text !== "string") return unrecognized;
          children.push(walk(part,depth+1));
        }
      } else {
        children.push(walk(obj[key],depth+1));
      }
    }
    // Wrapper totals or multiple representations/blocks cannot be reconciled
    // safely. Even apparently identical children might be mirrored, partitioned,
    // or contradictory. Retain recognized evidence, but certify completion only
    // for one recognized payload representation, with no continuation or unknown metadata.
    return { recognized: children.length > 0 && children.every(x=>x.recognized),
      complete: !continuation && !unknownFields && total===null && children.length === 1 && children.every(x=>x.recognized && x.complete) };
  }
  return walk(input,0);
}
