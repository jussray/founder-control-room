export type PublicRepositoryRequest = (url: string, init: RequestInit) => Promise<Response>;

export type PublicRepositoryFailure =
  | "restricted" | "invalid-target" | "not-found-or-private" | "rate-limited"
  | "access-denied" | "upstream-error" | "unexpected-status" | "invalid-metadata"
  | "identity-mismatch" | "not-public" | "oversize" | "timeout" | "transport-error";

export type PublicRepositoryEvidence =
  | { status: "public" }
  | { status: "unverified"; reason: PublicRepositoryFailure };

const withheld = (reason: PublicRepositoryFailure): PublicRepositoryEvidence => ({ status: "unverified", reason });

const MAX_METADATA_BYTES = 2_000_000;

// Explicit founder-restricted assets remain excluded from public discovery
// even when repository hosting metadata accidentally exposes them as public.
const RESTRICTED_EXTERNAL_DISCOVERY = new Set([
  "jussray/jbh-private",
  "jussray/sekret-bip-parents",
]);

export function restrictedPublicDiscoveryTarget(repository: string): boolean {
  return RESTRICTED_EXTERNAL_DISCOVERY.has(repository.toLowerCase());
}

/**
 * Public GitHub metadata is the visibility witness. Never send a private or
 * unverified repository identifier to an external search provider.
 * This check uses no credentials and does not follow redirects.
 */
export async function inspectPublicRepository(
  repository: string,
  request: PublicRepositoryRequest = fetch,
): Promise<PublicRepositoryEvidence> {
  if (!/^jussray\/[A-Za-z0-9_.-]+$/i.test(repository) || /\/\.{1,2}$/.test(repository)) return withheld("invalid-target");
  if (restrictedPublicDiscoveryTarget(repository)) return withheld("restricted");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await request("https://api.github.com/repos/" + repository, {
      method: "GET",
      redirect: "error",
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Founder-Control-Room" },
      signal: controller.signal,
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) return withheld("rate-limited");
      if (response.status === 401 || response.status === 403) return withheld("access-denied");
      if (response.status === 404) return withheld("not-found-or-private");
      if (response.status >= 500) return withheld("upstream-error");
      return withheld("unexpected-status");
    }
    if (!response.body) return withheld("invalid-metadata");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = "";
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > MAX_METADATA_BYTES) {
          void reader.cancel().catch(() => undefined);
          return withheld("oversize");
        }
        text += decoder.decode(part.value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return withheld("invalid-metadata");
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return withheld("invalid-metadata");
    const metadata = value as Record<string, unknown>;
    if (typeof metadata.full_name !== "string" || typeof metadata.private !== "boolean" || typeof metadata.visibility !== "string") {
      return withheld("invalid-metadata");
    }
    if (metadata.full_name.toLowerCase() !== repository.toLowerCase()) return withheld("identity-mismatch");
    if (metadata.private || metadata.visibility !== "public") return withheld("not-public");
    return { status: "public" };
  } catch {
    return withheld(controller.signal.aborted ? "timeout" : "transport-error");
  } finally {
    clearTimeout(timeout);
  }
}


export async function verifyPublicRepository(
  repository: string,
  request: PublicRepositoryRequest = fetch,
): Promise<"public" | "unverified"> {
  return (await inspectPublicRepository(repository, request)).status;
}

// A provider denial, 404 or invalid response is not affirmative evidence of
// private status. Only explicit policy or matching non-public metadata qualifies.
export function publicDiscoveryExclusion(
  evidence: PublicRepositoryEvidence,
): "restricted" | "not-public" | undefined {
  if (evidence.status === "unverified" &&
      (evidence.reason === "restricted" || evidence.reason === "not-public")) {
    return evidence.reason;
  }
  return undefined;
}
