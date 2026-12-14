import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("hourly digest claim fencing", () => {
  const source = readFileSync(new URL("./service.ts", import.meta.url), "utf8");
  const cycle = source.slice(source.indexOf("export async function runExternalUseHourlyCycle"));
  it("fences every reservation state write by the current attempt", () => {
    const writes = cycle.match(/\.eq\("id", reservation\.id\)/g) ?? [];
    const fenced = cycle.match(/\.eq\("id", reservation\.id\)\s*\.eq\("attempt_count", reservation\.attemptCount\)\s*\.eq\("status", "running"\)/g) ?? [];
    expect(writes).toHaveLength(4);
    expect(fenced).toHaveLength(writes.length);
  });
  it("does not report a failure receipt unless the fenced update matched a row", () => {
    const failure = cycle.slice(cycle.lastIndexOf("} catch (error) {"));
    expect(failure).toContain("const { data: failedReceipt, error: failedReceiptError }");
    expect(failure).toMatch(/\.eq\("id", reservation\.id\)\s*\.eq\("attempt_count", reservation\.attemptCount\)\s*\.eq\("status", "running"\)\s*\.select\("id"\)\s*\.maybeSingle\(\)/);
    expect(failure).toMatch(/if \(!failedReceipt\) throw new Error\("external_use_failure_receipt_missing_reservation"\);\s*return \{ status: "failed" \};/);
    expect(failure).toContain("EXTERNAL_USE_EMAIL_OUTCOME_UNKNOWN");
    expect(failure).toContain("external_use_failure_receipt_failed:");
  });
  it("retains the attempt from the initial and reclaimed reservation", () => {
    expect(source).toContain("return { id, digestHour, attemptCount: 1 }");
    expect(source).toContain("attemptCount: nextAttempt");
  });
  it("claims the no-resend marker before either delivery transport", () => {
    const marker = cycle.indexOf(".update({ error_code: EXTERNAL_USE_EMAIL_OUTCOME_UNKNOWN })");
    const send = cycle.indexOf("const resendEmailId = emailBinding");
    expect(marker).toBeGreaterThan(-1);
    expect(send).toBeGreaterThan(marker);
    expect(cycle.slice(marker, send)).toContain("sendAttempted = true");
    expect(cycle).not.toContain("sendAttemptedWithCloudflare");
  });
});
