import { describe, expect, it } from "vitest";
import { countNewListedFindings } from "./digestWindow.js";

describe("external-use digest observation window", () => {
  const start = "2026-12-11T08:00:00.000Z";
  const end = "2026-12-11T08:00:51.162Z";
  it("counts equivalent UTC offsets and fractional timestamp formats", () => {
    const items = [
      { firstSeenAt: "2026-12-11T08:00:00+00:00" },
      { firstSeenAt: "2026-12-11T03:00:15-05:00" },
      { firstSeenAt: "2026-12-11T08:00:51.162000+00:00" },
      { firstSeenAt: "2026-12-11T08:00:51.162001+00:00" },
      { firstSeenAt: "2026-12-11T07:59:59.999999Z" },
      { firstSeenAt: "2026-12-11T08:00:51.163Z" },
    ];
    expect(countNewListedFindings(items, start, end)).toBe(3);
  });
  it("rejects malformed observations and inverted windows instead of reporting zero", () => {
    expect(() => countNewListedFindings([{ firstSeenAt: "invalid" }], start, end)).toThrow();
    expect(() => countNewListedFindings([], end, start)).toThrow();
    expect(() => countNewListedFindings([{ firstSeenAt: "2026-12-11T08:00:00" }], start, end)).toThrow();
  });
});
