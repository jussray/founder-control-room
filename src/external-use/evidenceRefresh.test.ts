import { describe, expect, it } from "vitest";
import { planEvidenceRefresh } from "./evidenceRefresh.js";

const old = { classification: "confirmed", confidence: 0.98, source: "github_mcp", lastSeenAt: "2026-12-11T07:00:00Z" };
const newer = { classification: "probable", confidence: 0.82, observedAt: "2026-12-11T08:00:00Z" };

describe("external-use evidence refresh", () => {
  it("never reopens dismissed evidence", () => {
    expect(planEvidenceRefresh({ ...old, classification: "dismissed" }, newer)).toBe("skip");
  });
  it("does not replace confirmed evidence with weaker or equal scores", () => {
    expect(planEvidenceRefresh(old, newer)).toBe("touch");
    expect(planEvidenceRefresh(old, { ...newer, confidence: 0.98 })).toBe("touch");
    expect(planEvidenceRefresh({ ...old, confidence: 0.7 }, newer)).toBe("touch");
  });
  it("preserves founder-entered evidence", () => {
    expect(planEvidenceRefresh({ ...old, source: "manual", confidence: 0.4 }, newer)).toBe("touch");
  });
  it("allows a stronger observation to replace weaker automated evidence", () => {
    expect(planEvidenceRefresh({ ...old, classification: "possible", confidence: 0.4 }, newer)).toBe("replace");
  });
  it("never moves the last-seen timestamp backwards", () => {
    expect(planEvidenceRefresh(old, { ...newer, observedAt: "2026-12-11T06:00:00Z", confidence: 1 })).toBe("skip");
  });
  it("preserves microsecond ordering across explicit offsets", () => {
    const existing = { ...old, classification: "probable", confidence: 0.8,
      lastSeenAt: "2026-12-11T08:00:00.123001+00:00" };
    const incoming = { classification: "confirmed", confidence: 0.9,
      observedAt: "2026-12-11T03:00:00.123002-05:00" };
    expect(planEvidenceRefresh(existing, incoming)).toBe("replace");
    expect(planEvidenceRefresh(existing, { ...incoming, observedAt: "2026-12-11T08:00:00.123001Z" })).toBe("skip");
    expect(planEvidenceRefresh(existing, { ...incoming, observedAt: "2026-12-11T08:00:00.123000Z" })).toBe("skip");
    expect(planEvidenceRefresh(existing, { ...incoming, observedAt: "2026-12-11T09:00:00" })).toBe("skip");
  });
  it("fails closed on malformed evidence", () => {
    expect(planEvidenceRefresh({ ...old, confidence: NaN }, newer)).toBe("skip");
    expect(planEvidenceRefresh(old, { ...newer, observedAt: "invalid" })).toBe("skip");
    expect(planEvidenceRefresh({ ...old, classification: "invalid" }, newer)).toBe("skip");
  });
});
