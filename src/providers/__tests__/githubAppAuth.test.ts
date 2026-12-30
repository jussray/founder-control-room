import { createVerify, generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetRepoInstallation, mockCreateInstallationAccessToken } = vi.hoisted(() => ({
  mockGetRepoInstallation: vi.fn(),
  mockCreateInstallationAccessToken: vi.fn(),
}));

vi.mock("@octokit/rest", () => ({
  Octokit: class MockOctokit {
    apps = {
      getRepoInstallation: mockGetRepoInstallation,
      createInstallationAccessToken: mockCreateInstallationAccessToken,
    };
  },
}));

const {
  createGitHubAppJwt,
  getGitHubInstallationToken,
  observeGitHubRepositoryInstallation,
} = await import("../githubAppAuth.js");

function decodeJson(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>;
}

function generatePrivatePem(): string {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return privateKey.export({ type: "pkcs8", format: "pem" }).toString();
}

function installation(appId: number, id = 321) {
  return {
    data: {
      id,
      app_id: appId,
      repository_selection: "selected",
      suspended_at: null as string | null,
      permissions: { checks: "write", contents: "read" },
      account: { login: "jussray", type: "User" },
    },
  };
}

describe("GitHub App authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a short-lived RS256 app JWT with a numeric issuer", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const nowMs = Date.parse("2026-07-15T12:00:00Z");
    const token = createGitHubAppJwt("123456", privatePem, nowMs);
    const [headerSegment, payloadSegment, signatureSegment] = token.split(".");

    expect(decodeJson(headerSegment)).toEqual({ alg: "RS256", typ: "JWT" });
    expect(decodeJson(payloadSegment)).toEqual({
      iat: Math.floor(nowMs / 1000) - 60,
      exp: Math.floor(nowMs / 1000) + 9 * 60,
      iss: "123456",
    });

    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${headerSegment}.${payloadSegment}`);
    verifier.end();
    expect(verifier.verify(publicKey, Buffer.from(signatureSegment, "base64url"))).toBe(true);
  });

  it("normalizes escaped newlines used by secret stores", () => {
    const escaped = generatePrivatePem().replace(/\n/g, "\\n");
    expect(() => createGitHubAppJwt("99", escaped)).not.toThrow();
  });

  it("accepts a JSON-quoted PEM secret without exposing its contents", () => {
    const quoted = JSON.stringify(generatePrivatePem());
    expect(() => createGitHubAppJwt("99", quoted)).not.toThrow();
  });

  it("accepts a base64-encoded PEM secret", () => {
    const encoded = Buffer.from(generatePrivatePem(), "utf8").toString("base64");
    expect(() => createGitHubAppJwt("99", encoded)).not.toThrow();
  });

  it("accepts a base64url-encoded PEM secret", () => {
    const encoded = Buffer.from(generatePrivatePem(), "utf8").toString("base64url");
    expect(() => createGitHubAppJwt("99", encoded)).not.toThrow();
  });

  it("accepts base64-encoded PEM with CRLF line endings", () => {
    const encoded = Buffer.from(generatePrivatePem().replace(/\n/g, "\r\n"), "utf8").toString("base64");
    expect(() => createGitHubAppJwt("99", encoded)).not.toThrow();
  });

  it("accepts an accidentally single-quoted escaped PEM transport", () => {
    const quoted = `'${generatePrivatePem().replace(/\n/g, "\\n")}'`;
    expect(() => createGitHubAppJwt("99", quoted)).not.toThrow();
  });

  it("accepts a UTF-8 BOM before a raw PEM", () => {
    expect(() => createGitHubAppJwt("99", `\uFEFF${generatePrivatePem()}`)).not.toThrow();
  });

  it("fails closed with a configuration-safe error for malformed private-key secrets", () => {
    expect(() => createGitHubAppJwt("99", "not-a-private-key")).toThrow(
      /complete GitHub App RSA private-key PEM/,
    );
  });

  it("rejects non-RSA private keys before signing", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    expect(() => createGitHubAppJwt("99", privatePem)).toThrow(/must be an RSA private key/);
  });

  it("rejects non-numeric app identifiers before signing", () => {
    expect(() => createGitHubAppJwt("github-app", generatePrivatePem())).toThrow(/numeric/);
  });

  it("observes repository installation identity and permissions without minting a token", async () => {
    mockGetRepoInstallation.mockResolvedValueOnce(installation(900001));

    await expect(observeGitHubRepositoryInstallation(
      "900001",
      generatePrivatePem(),
      "jussray/chief-ai-machine",
    )).resolves.toEqual({
      repository: "jussray/chief-ai-machine",
      appId: "900001",
      installationId: "321",
      repositorySelection: "selected",
      suspendedAt: null,
      permissions: { checks: "write", contents: "read" },
      accountLogin: "jussray",
      accountType: "User",
    });

    expect(mockGetRepoInstallation).toHaveBeenCalledWith({ owner: "jussray", repo: "chief-ai-machine" });
    expect(mockCreateInstallationAccessToken).not.toHaveBeenCalled();
  });

  it("fails closed when provider installation identity does not match the authenticated App", async () => {
    mockGetRepoInstallation.mockResolvedValueOnce(installation(900002));

    await expect(observeGitHubRepositoryInstallation(
      "900001",
      generatePrivatePem(),
      "jussray/chief-ai-machine",
    )).rejects.toThrow(/app identity mismatch/);
  });

  it("keeps installation-token cache identity separate for different Apps on the same repository", async () => {
    mockGetRepoInstallation
      .mockResolvedValueOnce(installation(900101, 401))
      .mockResolvedValueOnce(installation(900102, 402));
    mockCreateInstallationAccessToken
      .mockResolvedValueOnce({ data: { token: "token-app-1", expires_at: "2099-01-01T00:00:00Z" } })
      .mockResolvedValueOnce({ data: { token: "token-app-2", expires_at: "2099-01-01T00:00:00Z" } });
    const key = generatePrivatePem();

    await expect(getGitHubInstallationToken(
      "900101",
      key,
      "jussray/chief-ai-machine",
    )).resolves.toBe("token-app-1");
    await expect(getGitHubInstallationToken(
      "900102",
      key,
      "jussray/chief-ai-machine",
    )).resolves.toBe("token-app-2");

    expect(mockGetRepoInstallation).toHaveBeenCalledTimes(2);
    expect(mockCreateInstallationAccessToken).toHaveBeenCalledTimes(2);
  });

  it("mints the installation token with the exact declared permission subset", async () => {
    mockGetRepoInstallation.mockResolvedValueOnce(installation(900201, 501));
    mockCreateInstallationAccessToken.mockResolvedValueOnce({
      data: {
        token: "token-read-scope",
        expires_at: "2099-01-01T00:00:00Z",
        permissions: { contents: "read", checks: "read" },
      },
    });
    const key = generatePrivatePem();

    await expect(getGitHubInstallationToken(
      "900201",
      key,
      "jussray/chief-ai-machine",
      { contents: "read", checks: "read" },
    )).resolves.toBe("token-read-scope");

    expect(mockCreateInstallationAccessToken).toHaveBeenCalledWith({
      installation_id: 501,
      repositories: ["chief-ai-machine"],
      permissions: { checks: "read", contents: "read" },
    });
  });

  it("does not reuse a cached read token when a later operation requires write scope", async () => {
    const writeInstallation = installation(900202, 502);
    writeInstallation.data.permissions = { checks: "write", contents: "write" };
    mockGetRepoInstallation
      .mockResolvedValueOnce(writeInstallation)
      .mockResolvedValueOnce(writeInstallation);
    mockCreateInstallationAccessToken
      .mockResolvedValueOnce({
        data: {
          token: "token-read-scope",
          expires_at: "2099-01-01T00:00:00Z",
          permissions: { contents: "read" },
        },
      })
      .mockResolvedValueOnce({
        data: {
          token: "token-write-scope",
          expires_at: "2099-01-01T00:00:00Z",
          permissions: { contents: "write" },
        },
      });
    const key = generatePrivatePem();

    await expect(getGitHubInstallationToken(
      "900202",
      key,
      "jussray/chief-ai-machine",
      { contents: "read" },
    )).resolves.toBe("token-read-scope");
    await expect(getGitHubInstallationToken(
      "900202",
      key,
      "jussray/chief-ai-machine",
      { contents: "write" },
    )).resolves.toBe("token-write-scope");

    expect(mockGetRepoInstallation).toHaveBeenCalledTimes(2);
    expect(mockCreateInstallationAccessToken).toHaveBeenCalledTimes(2);
    expect(mockCreateInstallationAccessToken).toHaveBeenNthCalledWith(2, {
      installation_id: 502,
      repositories: ["chief-ai-machine"],
      permissions: { contents: "write" },
    });
  });

  it("fails closed if GitHub returns a token narrower than the declared permission scope", async () => {
    const writeInstallation = installation(900203, 503);
    writeInstallation.data.permissions = { checks: "write", contents: "write" };
    mockGetRepoInstallation.mockResolvedValueOnce(writeInstallation);
    mockCreateInstallationAccessToken.mockResolvedValueOnce({
      data: {
        token: "token-too-narrow",
        expires_at: "2099-01-01T00:00:00Z",
        permissions: { contents: "read" },
      },
    });

    await expect(getGitHubInstallationToken(
      "900203",
      generatePrivatePem(),
      "jussray/chief-ai-machine",
      { contents: "write" },
    )).rejects.toThrow(/outside the requested permission scope/);
  });

  it("rejects unknown suspension status and never treats a suspended installation as active", async () => {
    const key = generatePrivatePem();
    const suspended = installation(900701, 701);
    suspended.data.suspended_at = "2026-10-16T11:00:00Z";
    mockGetRepoInstallation.mockResolvedValueOnce(suspended);
    await expect(getGitHubInstallationToken(
      "900701", key, "jussray/chief-ai-machine", { contents: "read" },
    )).rejects.toThrow(/active installation state/);
    expect(mockCreateInstallationAccessToken).not.toHaveBeenCalled();

    const unknown = installation(900702, 702);
    delete (unknown.data as { suspended_at?: string | null }).suspended_at;
    mockGetRepoInstallation.mockResolvedValueOnce(unknown);
    await expect(observeGitHubRepositoryInstallation(
      "900702", key, "jussray/chief-ai-machine",
    )).rejects.toThrow(/valid suspension state/);
  });
});

describe("GitHub App explicit permission-scoped tokens", () => {
  beforeEach(() => vi.resetAllMocks());

  function activeInstallation(appId: number) {
    const item = installation(appId);
    return { data: { ...item.data, suspended_at: null } };
  }

  function grant(token: string, permissions: Record<string, string>) {
    return { data: { token, expires_at: "2099-01-01T00:00:00Z", permissions } };
  }

  it("never aliases legacy, read and write permission scopes and reuses canonical order", async () => {
    const app = "910010";
    const key = generatePrivatePem();
    const repo = "jussray/chief-ai-machine";
    mockGetRepoInstallation.mockResolvedValue(activeInstallation(Number(app)));
    mockCreateInstallationAccessToken.mockResolvedValueOnce(grant("legacy", { checks: "write", contents: "read" }))
      .mockResolvedValueOnce(grant("read", { metadata: "read", checks: "read", contents: "read" }))
      .mockResolvedValueOnce(grant("write", { checks: "write" }));
    await expect(getGitHubInstallationToken(app, key, repo)).resolves.toBe("legacy");
    await expect(getGitHubInstallationToken(app, key, repo, { contents: "read", checks: "read" })).resolves.toBe("read");
    await expect(getGitHubInstallationToken(app, key, repo, { checks: "read", contents: "read" })).resolves.toBe("read");
    await expect(getGitHubInstallationToken(app, key, repo, { checks: "write" })).resolves.toBe("write");
    expect(mockCreateInstallationAccessToken.mock.calls.map(([request]) => request)).toEqual([
      { installation_id: 321, repositories: ["chief-ai-machine"] },
      { installation_id: 321, repositories: ["chief-ai-machine"], permissions: { checks: "read", contents: "read" } },
      { installation_id: 321, repositories: ["chief-ai-machine"], permissions: { checks: "write" } },
    ]);
  });

  it("rejects missing and broader returned token grants without caching a credential", async () => {
    const app = "910011", key = generatePrivatePem(), repo = "jussray/chief-ai-machine";
    mockGetRepoInstallation.mockResolvedValue(activeInstallation(Number(app)));
    mockCreateInstallationAccessToken
      .mockResolvedValueOnce(grant("missing", { metadata: "read" }))
      .mockResolvedValueOnce(grant("too-broad", { checks: "write" }))
      .mockResolvedValueOnce(grant("extra", { checks: "read", contents: "read" }))
      .mockResolvedValueOnce(grant("proper", { checks: "read", metadata: "read" }));
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(getGitHubInstallationToken(app, key, repo, { checks: "read" })).rejects.toThrow(/permission scope/);
    }
    await expect(getGitHubInstallationToken(app, key, repo, { checks: "read" })).resolves.toBe("proper");
    expect(mockCreateInstallationAccessToken).toHaveBeenCalledTimes(4);
  });

  it("refuses a scope not granted by the installation before minting", async () => {
    const app = "910012", key = generatePrivatePem(), repo = "jussray/chief-ai-machine";
    mockGetRepoInstallation.mockResolvedValue(activeInstallation(Number(app)));
    mockCreateInstallationAccessToken.mockResolvedValue(grant("should-not-mint", { contents: "write" }));
    await expect(getGitHubInstallationToken(app, key, repo, { contents: "write" })).rejects.toThrow(/installation permission/);
    expect(mockCreateInstallationAccessToken).not.toHaveBeenCalled();
  });

  it("refuses unknown or suspended installation status before scoped minting", async () => {
    const app = "910013", key = generatePrivatePem(), repo = "jussray/chief-ai-machine";
    const unknownInstallation = installation(Number(app));
    delete (unknownInstallation.data as { suspended_at?: string | null }).suspended_at;
    mockGetRepoInstallation
      .mockResolvedValueOnce(unknownInstallation)
      .mockResolvedValueOnce({ data: { ...activeInstallation(Number(app)).data, suspended_at: "2026-12-27T00:00:00Z" } });
    mockCreateInstallationAccessToken.mockResolvedValue(grant("should-not-mint", { checks: "read" }));
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(getGitHubInstallationToken(app, key, repo, { checks: "read" })).rejects.toThrow(/active installation state|valid suspension state/);
    }
    expect(mockCreateInstallationAccessToken).not.toHaveBeenCalled();
  });

  it("fails closed for explicitly empty or malformed scope before any provider lookup", async () => {
    const app = "910014", key = generatePrivatePem(), repo = "jussray/chief-ai-machine";
    mockGetRepoInstallation.mockResolvedValue(activeInstallation(Number(app)));
    mockCreateInstallationAccessToken.mockResolvedValue(grant("should-not-mint", { checks: "read" }));
    const bad = [{}, { checks: "admin" }, Object.fromEntries([["__proto__", "read"]]), { " checks": "read" }];
    for (const permissions of bad) {
      await expect(getGitHubInstallationToken(app, key, repo, permissions as Record<string, "read" | "write">)).rejects.toThrow(/permission declaration/);
    }
    expect(mockGetRepoInstallation).not.toHaveBeenCalled();
    expect(mockCreateInstallationAccessToken).not.toHaveBeenCalled();
  });


  it("revalidates cached scoped tokens against current installation state and permissions", async () => {
    const suspendedApp = "910015", narrowedApp = "910016";
    const key = generatePrivatePem(), repo = "jussray/chief-ai-machine";
    mockGetRepoInstallation
      .mockResolvedValueOnce(activeInstallation(Number(suspendedApp)))
      .mockResolvedValueOnce({ data: { ...activeInstallation(Number(suspendedApp)).data, suspended_at: "2026-12-27T00:00:00Z" } })
      .mockResolvedValueOnce(activeInstallation(Number(narrowedApp)))
      .mockResolvedValueOnce({ data: { ...activeInstallation(Number(narrowedApp)).data, permissions: { contents: "read" } } });
    mockCreateInstallationAccessToken
      .mockResolvedValueOnce(grant("cached-before-suspension", { checks: "read" }))
      .mockResolvedValueOnce(grant("cached-before-permission-change", { checks: "read" }));

    await expect(getGitHubInstallationToken(suspendedApp, key, repo, { checks: "read" }))
      .resolves.toBe("cached-before-suspension");
    await expect(getGitHubInstallationToken(suspendedApp, key, repo, { checks: "read" }))
      .rejects.toThrow(/active installation state/);

    await expect(getGitHubInstallationToken(narrowedApp, key, repo, { checks: "read" }))
      .resolves.toBe("cached-before-permission-change");
    await expect(getGitHubInstallationToken(narrowedApp, key, repo, { checks: "read" }))
      .rejects.toThrow(/installation permission/);

    expect(mockGetRepoInstallation).toHaveBeenCalledTimes(4);
    expect(mockCreateInstallationAccessToken).toHaveBeenCalledTimes(2);
  });
});
describe("shared GitHub App wrapper transports", () => {
  it("signs the same payload with the same key across all bounded wrappers", () => {
    const pem = generatePrivatePem();
    const fence = String.fromCharCode(96).repeat(3);
    const now = Date.parse("2026-10-20T12:00:00Z");
    const expected = createGitHubAppJwt("99", pem, now);
    const wrappers = [
      fence + "pem\n" + pem.trim() + "\n" + fence,
      "APP_PRIVATE_KEY=" + pem.trim(),
      "APP_PRIVATE_KEY=" + JSON.stringify(pem),
      JSON.stringify({ APP_PRIVATE_KEY: pem }),
      JSON.stringify({ private_key: pem }),
      JSON.stringify({ privateKey: pem }),
      pem.replace(/\n/g, "\r"),
      // Fences and decoded PEMs must preserve signature identity with CR-only lines.
      fence + "pem\r" + pem.trim().replace(/\n/g, "\r") + "\r" + fence,
      Buffer.from(pem.trim().replace(/\n/g, "\r"), "utf8").toString("base64"),
    ];
    for (const wrapper of wrappers) {
      expect(createGitHubAppJwt("99", wrapper, now)).toBe(expected);
    }
  });

  it("signs identically from diagnostic-accepted DER and collapsed PEM transports", () => {
    const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString().trim();
    const now = Date.parse("2026-11-03T12:00:00Z");
    const expected = createGitHubAppJwt("99", pem, now);
    const transports = [
      privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
      privateKey.export({ type: "pkcs1", format: "der" }).toString("base64url"),
      pem.split("\n").slice(1, -1).join("\n"),
      pem.replace(/\n/g, " "),
    ];
    for (const transport of transports) {
      expect(createGitHubAppJwt("99", transport, now)).toBe(expected);
    }
  });

  it("rejects malformed base64 DER without echoing key material", () => {
    const malformed = Buffer.from("not a DER private key").toString("base64");
    let error: unknown;
    try { createGitHubAppJwt("99", malformed); } catch (caught) { error = caught; }
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain(malformed);
  });

  it("rejects ambiguous objects and malformed wrappers without echoing values", () => {
    const pem = generatePrivatePem();
    for (const value of [
      JSON.stringify({ APP_PRIVATE_KEY: pem, private_key: pem }),
      JSON.stringify({ private_key: 42 }),
      "APP_PRIVATE_KEY=invalid-secret-marker",
      "{invalid-secret-marker",
    ]) {
      let caught: unknown;
      try { createGitHubAppJwt("99", value); } catch (error) { caught = error; }
      expect(caught).toBeInstanceOf(Error);
      expect((caught as Error).message).not.toContain(value);
      expect((caught as Error).message).not.toContain("invalid-secret-marker");
    }
  });

  it("preserves RSA-only rejection inside accepted JSON wrappers", () => {
    const ec = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey
      .export({ type: "pkcs8", format: "pem" }).toString();
    expect(() => createGitHubAppJwt("99", JSON.stringify({ private_key: ec })))
      .toThrow(/must be an RSA private key/);
  });
});
