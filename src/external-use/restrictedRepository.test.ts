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
