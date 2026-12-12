import { describe, expect, it, vi } from "vitest";
import { verifyPublicRepository } from "./publicRepository.js";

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
});
