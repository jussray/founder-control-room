export type PublicRepositoryRequest = (url: string, init: RequestInit) => Promise<Response>;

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
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await request("https://api.github.com/repos/" + repository, {
      method: "GET",
      redirect: "error",
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Founder-Control-Room" },
      signal: controller.signal,
    });
    if (!response.ok) return "unverified";
    const value: unknown = await response.json();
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
