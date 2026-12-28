import { describe, expect, it, vi } from "vitest";
import { verifyPublicRepository } from "./publicRepository.js";

describe("founder-restricted external discovery", () => {
  it.each(["jussray/jbh-private", "JUSSRAY/JBH-PRIVATE", "jussray/Sekret-Bip-Parents"])(
    "withholds %s even when the host would report public visibility",
    async repository => {
      const request = vi.fn(async () => Response.json({
        full_name: repository, private: false, visibility: "public",
      }));
      expect(await verifyPublicRepository(repository, request)).toBe("unverified");
      expect(request).not.toHaveBeenCalled();
    },
  );
});

describe("privacy exclusion classification", () => {
  it("distinguishes affirmative non-public evidence from ambiguous visibility", async () => {
    const { inspectPublicRepository, publicDiscoveryExclusion } = await import("./publicRepository.js");
    const request = vi.fn(async () => Response.json({ full_name: "jussray/example", private: true, visibility: "private" }));
    expect(publicDiscoveryExclusion(await inspectPublicRepository("jussray/example", request))).toBe("not-public");
    expect(publicDiscoveryExclusion(await inspectPublicRepository("jussray/example", async () => new Response(null, { status: 404 })))).toBeUndefined();
    expect(publicDiscoveryExclusion(await inspectPublicRepository("jussray/example", async () => new Response(null, { status: 429 })))).toBeUndefined();
    expect(publicDiscoveryExclusion(await inspectPublicRepository("jussray/jbh-private", request))).toBe("restricted");
    expect(request).toHaveBeenCalledTimes(1);
  });
});
