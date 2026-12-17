export type PublicRepositoryRequest = (url: string, init: RequestInit) => Promise<Response>;

const MAX_METADATA_BYTES = 2_000_000;

// Explicit founder-restricted assets remain excluded from public discovery
// even when repository hosting metadata accidentally exposes them as public.
const RESTRICTED_EXTERNAL_DISCOVERY = new Set([
  "jussray/jbh-private",
  "jussray/sekret-bip-parents",
]);

/**
 * Public GitHub metadata is the visibility witness. Never send a private or
 * unverified repository identifier to an external search provider.
 * This check uses no credentials and does not follow redirects.
 */
export async function verifyPublicRepository(
  repository: string,
  request: PublicRepositoryRequest = fetch,
): Promise<"public" | "unverified"> {
  if (!/^jussray\/[A-Za-z0-9_.-]+$/i.test(repository) || /\/\.{1,2}$/.test(repository)) return "unverified";
  if (RESTRICTED_EXTERNAL_DISCOVERY.has(repository.toLowerCase())) return "unverified";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await request("https://api.github.com/repos/" + repository, {
      method: "GET",
      redirect: "error",
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Founder-Control-Room" },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) return "unverified";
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
          return "unverified";
        }
        text += decoder.decode(part.value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) return "unverified";
    const metadata = value as Record<string, unknown>;
    return typeof metadata.full_name === "string" &&
      metadata.full_name.toLowerCase() === repository.toLowerCase() &&
      metadata.private === false && metadata.visibility === "public"
      ? "public" : "unverified";
  } catch {
    return "unverified";
  } finally {
    clearTimeout(timeout);
  }
}
