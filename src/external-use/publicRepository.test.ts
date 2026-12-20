import { describe, expect, it, vi } from "vitest";
import { inspectPublicRepository, verifyPublicRepository } from "./publicRepository.js";

describe("external-use public repository boundary", () => {
  it("requires an exact public repository identity from GitHub", async () => {
    const request = vi.fn(async (_input: string, _init: RequestInit) => Response.json({ full_name: "jussray/Example", private: false, visibility: "public" }));
    expect(await verifyPublicRepository("jussray/example", request)).toBe("public");
    expect(request).toHaveBeenCalledWith("https://api.github.com/repos/jussray/example", expect.objectContaining({ redirect: "error" }));
    const options = request.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(new Headers(options?.headers).has("authorization")).toBe(false);
  });
  it.each([
    { full_name: "jussray/example", private: true, visibility: "private" },
    { full_name: "jussray/example", private: false, visibility: "internal" },
    { full_name: "other/example", private: false, visibility: "public" },
    { full_name: "jussray/example", private: false },
  ])("fails closed for private, internal, mismatched and incomplete metadata", async (payload) => {
    expect(await verifyPublicRepository("jussray/example", async () => Response.json(payload))).toBe("unverified");
  });
  it("does not contact GitHub for malformed identifiers", async () => {
    const request = vi.fn(async () => Response.json({}));
    expect(await verifyPublicRepository("jussray/../private", request)).toBe("unverified");
    expect(request).not.toHaveBeenCalled();
  });
  it.each([404, 403, 429, 503])("keeps HTTP %s coverage unverified", async (status) => {
    expect(await verifyPublicRepository("jussray/example", async () => new Response(null, { status }))).toBe("unverified");
  });
  it("keeps a network failure unverified", async () => {
    expect(await verifyPublicRepository("jussray/example", async () => { throw new Error("unavailable"); })).toBe("unverified");
  });

  it("rejects oversized otherwise-valid metadata even with a small content-length header", async () => {
    const metadata = { full_name: "jussray/example", private: false, visibility: "public", description: "x".repeat(2_000_000) };
    expect(await verifyPublicRepository("jussray/example", async () => Response.json(metadata, { headers: { "content-length": "1" } }))).toBe("unverified");
  });
  it("rejects and cancels oversized chunked metadata without a content-length header", async () => {
    const metadata = { full_name: "jussray/example", private: false, visibility: "public" };
    const encoder = new TextEncoder();
    let sent = 0, cancelled = false;
    const response = new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent === 0) controller.enqueue(encoder.encode(JSON.stringify(metadata).slice(0, -1) + ',"description":"'));
        else if (sent <= 5) controller.enqueue(encoder.encode("x".repeat(700_000)));
        else {
          controller.enqueue(encoder.encode('"}'));
          controller.close();
        }
        sent++;
      },
      cancel() { cancelled = true; },
    }));
    expect(await verifyPublicRepository("jussray/example", async () => response)).toBe("unverified");
    expect(cancelled).toBe(true);
  });
});

describe("sanitized public-metadata diagnostics", () => {
  it("classifies a founder-restricted target without contacting GitHub", async () => {
    const request = vi.fn();
    expect(await inspectPublicRepository("jussray/jbh-private", request)).toEqual({ status: "unverified", reason: "restricted" });
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    [403, {}, "access-denied"],
    [403, { "x-ratelimit-remaining": "0" }, "rate-limited"],
    [429, {}, "rate-limited"],
    [404, {}, "not-found-or-private"],
    [503, {}, "upstream-error"],
  ] as const)("classifies %s without retaining upstream payloads", async (status, headers, reason) => {
    const request = vi.fn(async () => new Response("fixture body not for reporting", { status, headers }));
    expect(await inspectPublicRepository("jussray/example", request)).toEqual({ status: "unverified", reason });
  });

  it("does not treat malformed or mismatched metadata as public", async () => {
    expect(await inspectPublicRepository("jussray/example", async () => new Response("<html>not metadata</html>")))
      .toEqual({ status: "unverified", reason: "invalid-metadata" });
    expect(await inspectPublicRepository("jussray/example", async () => Response.json({
      full_name: "other/example", private: false, visibility: "public",
    }))).toEqual({ status: "unverified", reason: "identity-mismatch" });
  });
});
