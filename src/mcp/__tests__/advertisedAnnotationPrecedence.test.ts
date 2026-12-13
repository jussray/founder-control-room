import { describe, expect, it } from "vitest";
import { inferAdvertisedToolRisk } from "../policy.js";

describe("annotation precedence never lowers named risk", () => {
  for (const fallback of ["read", "write", "destructive"] as const) {
    it(`ignores destructiveHint for readOnlyHint=true while preserving ${fallback}`, () => {
      expect(inferAdvertisedToolRisk(
        { name: "lookup", annotations: { readOnlyHint: true, destructiveHint: true } },
        fallback,
      )).toBe(fallback);
    });
  }
});
