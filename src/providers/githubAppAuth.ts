import { createPrivateKey, createSign, type KeyObject } from "node:crypto";
import { Octokit } from "@octokit/rest";

interface CachedInstallationToken {
  token: string;
  expiresAtMs: number;
}

export interface GitHubRepositoryInstallationEvidence {
  repository: string;
  appId: string;
  installationId: string;
  repositorySelection: string;
  suspendedAt: string | null;
  permissions: Readonly<Record<string, string>>;
  accountLogin?: string;
  accountType?: string;
}

const tokenCache = new Map<string, CachedInstallationToken>();

export type GitHubInstallationTokenPermissions = Readonly<Record<string, "read" | "write">>;

function normalizeRequestedPermissions(value: GitHubInstallationTokenPermissions): GitHubInstallationTokenPermissions {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new Error("Invalid GitHub App permission declaration");
  }
  const entries = Object.entries(value);
  if (!entries.length || entries.length > 64 || Reflect.ownKeys(value).length !== entries.length ||
      entries.some(([name, level]) => !/^[a-z][a-z0-9_]{0,79}$/.test(name) ||
        ["constructor", "prototype", "__proto__"].includes(name) ||
        (level !== "read" && level !== "write"))) {
    throw new Error("Invalid GitHub App permission declaration");
  }
  return Object.freeze(Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b))));
}

function installationAllowsPermissions(
  observed: Readonly<Record<string, unknown>> | undefined,
  requested: GitHubInstallationTokenPermissions,
): boolean {
  return Object.entries(requested).every(([name, level]) =>
    Object.hasOwn(observed ?? {}, name) &&
    (observed?.[name] === level || (level === "read" && observed?.[name] === "write")));
}

function tokenMatchesPermissionScope(
  observed: Readonly<Record<string, unknown>> | undefined,
  requested: GitHubInstallationTokenPermissions,
): boolean {
  // GitHub may attach its implicit read-only metadata permission. Everything
  // else must be exactly what this caller declared: never accept a wider token.
  if (!observed || Object.entries(requested).some(([name, level]) =>
    !Object.hasOwn(observed, name) || observed[name] !== level)) return false;
  return Object.entries(observed).every(([name, level]) =>
    (name === "metadata" && level === "read") ||
    (Object.hasOwn(requested, name) && requested[name] === level));
}


function encodeBase64Url(value: string | Buffer): string {
  return Buffer.from(value)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function decodeJsonQuotedString(value: string): string {
  if (!value.startsWith('"') || !value.endsWith('"')) return value;
  try {
    const decoded = JSON.parse(value) as unknown;
    return typeof decoded === "string" ? decoded : value;
  } catch {
    return value;
  }
}

function unwrapMatchingSingleQuotes(value: string): string {
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1);
  }
  return value;
}

function decodeBase64Pem(value: string): string {
  const compact = value.replace(/\s+/g, "");
  if (!compact || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(compact)) return value;

  const standardBase64 = compact.replace(/-/g, "+").replace(/_/g, "/");
  if (standardBase64.length % 4 === 1) return value;
  const padded = standardBase64.padEnd(
    standardBase64.length + ((4 - (standardBase64.length % 4)) % 4),
    "=",
  );

  try {
    const decoded = Buffer.from(padded, "base64")
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .trim();
    return decoded.includes("-----BEGIN") && decoded.includes("PRIVATE KEY-----")
      ? decoded
      : value;
  } catch {
    return value;
  }
}

function decodeRecognizedKeyWrapper(value: string): string {
  const fenced = /^```(?:pem|text|plaintext)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i.exec(value);
  if (fenced) return fenced[1].trim();
  const assigned = /^APP_PRIVATE_KEY\s*=\s*([\s\S]+)$/.exec(value);
  if (assigned) return assigned[1].trim();
  if (value.startsWith("{") && value.endsWith("}")) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        const candidates = [record.APP_PRIVATE_KEY, record.private_key, record.privateKey]
          .filter((candidate): candidate is string => typeof candidate === "string" && candidate.trim().length > 0);
        if (candidates.length === 1) return candidates[0].trim();
      }
    } catch {
      return value;
    }
  }
  return value;
}

// Match the trusted read-only shape diagnostic: DER and headerless PEM bodies
// are recoverable only when Node can parse them as private-key DER.
function decodeDerToPem(value: string): string | null {
  const compact = value.replace(/\s+/g, "");
  if (!compact || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(compact)) return null;
  const standard = compact.replace(/-/g, "+").replace(/_/g, "/");
  if (standard.length % 4 === 1) return null;
  const padded = standard.padEnd(
    standard.length + ((4 - (standard.length % 4)) % 4),
    "=",
  );
  const bytes = Buffer.from(padded, "base64");
  for (const type of ["pkcs8", "pkcs1"] as const) {
    try {
      return createPrivateKey({ key: bytes, format: "der", type })
        .export({ type: "pkcs8", format: "pem" })
        .toString()
        .trim();
    } catch {
      // Different DER containers are tested; malformed bytes remain invalid.
    }
  }
  return null;
}

function rewrapCollapsedPem(value: string): string | null {
  const match = /^-----BEGIN ((?:RSA )?PRIVATE KEY)-----([\s\S]*?)-----END \1-----$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const body = match[2].replace(/\s+/g, "");
  if (!body || !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return null;
  const wrapped = body.replace(/(.{64})/g, "$1\n").trim();
  return `-----BEGIN ${match[1]}-----\n${wrapped}\n-----END ${match[1]}-----`;
}

function normalizePrivateKey(value: string): string {
  // Keep the same bounded wrappers as the secret-safe GitHub Actions diagnostic.
  let normalized = value.trim().replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  normalized = decodeRecognizedKeyWrapper(normalized);
  normalized = unwrapMatchingSingleQuotes(decodeJsonQuotedString(normalized))
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r\n?/g, "\n")
    .trim();

  if (!normalized.includes("-----BEGIN")) {
    normalized = decodeBase64Pem(normalized);
    if (!normalized.includes("-----BEGIN")) {
      normalized = decodeDerToPem(normalized) ?? normalized;
    }
  }

  normalized = normalized.replace(/\r\n?/g, "\n").trim();
  return rewrapCollapsedPem(normalized) ?? normalized;
}

function parseGitHubAppPrivateKey(value: string): KeyObject {
  const normalized = normalizePrivateKey(value);
  if (!/^-----BEGIN (?:RSA )?PRIVATE KEY-----\n/.test(normalized)) {
    throw new Error(
      "GITHUB_PRIVATE_KEY must contain the complete GitHub App RSA private-key PEM (raw PEM, escaped-newline PEM, JSON-quoted PEM, base64/base64url-encoded PEM, a matching single-quoted wrapper, a fenced PEM, an APP_PRIVATE_KEY assignment, an unambiguous JSON key object, base64 DER, headerless PEM body, or collapsed PEM)",
    );
  }

  let key: KeyObject;
  try {
    key = createPrivateKey({ key: normalized, format: "pem" });
  } catch {
    throw new Error(
      "GITHUB_PRIVATE_KEY could not be parsed as the complete GitHub App RSA private-key PEM; verify APP_PRIVATE_KEY contains the downloaded .pem contents or a supported transport encoding",
    );
  }

  if (key.type !== "private" || key.asymmetricKeyType !== "rsa") {
    throw new Error("GITHUB_PRIVATE_KEY must be an RSA private key for GitHub App RS256 authentication");
  }
  return key;
}

function parseRepositoryIdentifier(repositoryIdentifier: string): { owner: string; repo: string; canonical: string } {
  const [owner, repo, ...rest] = repositoryIdentifier.trim().split("/");
  if (!owner || !repo || rest.length > 0) {
    throw new Error(`Malformed GitHub repository identifier: ${repositoryIdentifier}`);
  }
  return { owner, repo, canonical: `${owner}/${repo}` };
}

function createGitHubAppClient(appId: string, privateKey: string): Octokit {
  return new Octokit({
    auth: createGitHubAppJwt(appId, privateKey),
    userAgent: "founder-control-room-repo-brain",
  });
}

async function resolveGitHubRepositoryInstallation(
  appId: string,
  privateKey: string,
  repositoryIdentifier: string,
) {
  const normalizedAppId = appId.trim();
  const repository = parseRepositoryIdentifier(repositoryIdentifier);
  const appClient = createGitHubAppClient(normalizedAppId, privateKey);
  const { data: installation } = await appClient.apps.getRepoInstallation({
    owner: repository.owner,
    repo: repository.repo,
  });

  const observedAppId = String(installation.app_id ?? "");
  const installationId = String(installation.id ?? "");
  if (!/^\d+$/.test(installationId)) {
    throw new Error(`GitHub App returned an invalid installation id for ${repository.canonical}`);
  }
  if (observedAppId !== normalizedAppId) {
    throw new Error(
      `GitHub repository installation app identity mismatch for ${repository.canonical}: expected ${normalizedAppId}, observed ${observedAppId || "missing"}`,
    );
  }

  const suspendedAt = installation.suspended_at;
  if (suspendedAt !== null && (typeof suspendedAt !== "string" || !suspendedAt.trim())) {
    throw new Error("GitHub App installation did not report a valid suspension state");
  }
  return { appClient, installation, repository, installationId, observedAppId, suspendedAt };
}

/** Creates the short-lived RS256 JWT GitHub requires for App authentication. */
export function createGitHubAppJwt(
  appId: string,
  privateKey: string,
  nowMs = Date.now(),
): string {
  if (!/^\d+$/.test(appId.trim())) throw new Error("GITHUB_APP_ID must be numeric");
  const now = Math.floor(nowMs / 1000);
  const header = encodeBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = encodeBase64Url(JSON.stringify({
    iat: now - 60,
    exp: now + 9 * 60,
    iss: appId.trim(),
  }));
  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(parseGitHubAppPrivateKey(privateKey));
  return `${signingInput}.${encodeBase64Url(signature)}`;
}

/**
 * Provider-observed, read-only evidence that one GitHub App installation owns
 * the requested repository and which installation permissions GitHub reports.
 * This does not mint an installation token and cannot publish a Check Run.
 */
export async function observeGitHubRepositoryInstallation(
  appId: string,
  privateKey: string,
  repositoryIdentifier: string,
): Promise<GitHubRepositoryInstallationEvidence> {
  const {
    installation,
    repository,
    installationId,
    observedAppId,
    suspendedAt,
  } = await resolveGitHubRepositoryInstallation(appId, privateKey, repositoryIdentifier);

  const repositorySelection = String(installation.repository_selection ?? "");
  if (!repositorySelection) {
    throw new Error(`GitHub App installation omitted repository selection for ${repository.canonical}`);
  }

  const permissions: Record<string, string> = {};
  for (const [name, value] of Object.entries(installation.permissions ?? {})) {
    if (typeof value === "string") permissions[name] = value;
  }
  const account = installation.account as { login?: string; slug?: string; type?: string } | null;
  const accountLogin = account?.login ?? account?.slug;

  return {
    repository: repository.canonical,
    appId: observedAppId,
    installationId,
    repositorySelection,
    suspendedAt,
    permissions: Object.freeze(permissions),
    ...(accountLogin ? { accountLogin } : {}),
    ...(account?.type ? { accountType: account.type } : {}),
  };
}

/**
 * Resolves the installation owning one repository and returns a cached,
 * repository-scoped installation token. Tokens are refreshed five minutes
 * before GitHub's expiration timestamp. Cache identity includes BOTH App and
 * repository, and when explicitly requested, the exact declared permission
 * scope. Legacy three-argument callers retain existing repository-only behavior;
 * scoped callers fail closed instead of inheriting broader cached grants.
 */
export async function getGitHubInstallationToken(
  appId: string,
  privateKey: string,
  repositoryIdentifier: string,
  requiredPermissions?: GitHubInstallationTokenPermissions,
): Promise<string> {
  const normalizedAppId = appId.trim();
  const repository = parseRepositoryIdentifier(repositoryIdentifier);
  const requested = requiredPermissions === undefined ? undefined : normalizeRequestedPermissions(requiredPermissions);
  const scopeKey = requested === undefined ? "legacy" : JSON.stringify(requested);
  const cacheKey = `${normalizedAppId}:${repository.canonical.toLowerCase()}:${scopeKey}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAtMs - Date.now() > 5 * 60_000 && requested === undefined) return cached.token;

  const { appClient, installation } = await resolveGitHubRepositoryInstallation(
    normalizedAppId,
    privateKey,
    repository.canonical,
  );
  if (requested !== undefined) {
    if (installation.suspended_at !== null) {
      throw new Error("GitHub App active installation state is unavailable");
    }
    if (!installationAllowsPermissions(installation.permissions, requested)) {
      throw new Error("GitHub App installation permission declaration cannot be satisfied");
    }
  }
  if (cached && cached.expiresAtMs - Date.now() > 5 * 60_000) return cached.token;

  const { data: access } = await appClient.apps.createInstallationAccessToken({
    installation_id: installation.id,
    repositories: [repository.repo],
    ...(requested === undefined ? {} : { permissions: requested }),
  });
  const expiresAtMs = Date.parse(access.expires_at);
  if (!access.token || !Number.isFinite(expiresAtMs)) {
    throw new Error(`GitHub App returned an invalid installation token for ${repository.canonical}`);
  }

  if (requested !== undefined &&
      (!tokenMatchesPermissionScope(access.permissions, requested) || expiresAtMs <= Date.now())) {
    throw new Error("GitHub App returned a token outside the requested permission scope or already expired");
  }

  tokenCache.set(cacheKey, { token: access.token, expiresAtMs });
  return access.token;
}
