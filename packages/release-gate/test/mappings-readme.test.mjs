// Fix 6 + Fix 7 guards: mapping derivation never fabricates, and published
// counts always equal registry-derived counts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { completeMappings, mappingStatus } from "../src/mappings.mjs";
import { deriveCounts, renderCountsMarkdown, parsePublishedCounts } from "../src/readme.mjs";
import { cleanBundle, cleanLive, clone } from "./fixture.mjs";

test("GUARD fix-6: derivable mapping fields are completed from live reads", () => {
  const reg = cleanBundle();
  delete reg.repositories[0].providerMapping.github; // unmapped, but live read can derive it
  const { registry, completed } = completeMappings(reg, cleanLive());
  const gh = registry.repositories[0].providerMapping.github;
  assert.equal(gh.resourceId, "1001");
  assert.equal(gh.evidenceSource, "live-github-inventory");
  assert.ok(completed.some((c) => c.repo === "alpha"));
});

test("GUARD fix-6b: underivable mappings stay partial with the exact missing input named", () => {
  const reg = cleanBundle();
  delete reg.repositories[1].providerMapping.supabase; // beta: no live Supabase binding exists
  const { stillPartial } = completeMappings(reg, cleanLive());
  const beta = stillPartial.find((s) => s.repo === "beta");
  assert.ok(beta, "beta must remain partial — nothing fabricated");
  assert.ok(beta.missing.some((m) => m.includes("supabase.projectRef")));
});

test("GUARD fix-6c: a repo absent from the live inventory cannot be completed", () => {
  const status = mappingStatus({ name: "nope", providerMapping: {} }, cleanLive());
  assert.equal(status.complete, false);
  assert.ok(status.missing[0].includes("live inventory entry"));
});

test("GUARD fix-7: published counts equal registry-derived counts", () => {
  const reg = cleanBundle();
  const live = cleanLive();
  const published = parsePublishedCounts(renderCountsMarkdown(reg, live));
  assert.deepEqual(published, deriveCounts(reg, live));
});

test("GUARD fix-7b: a hand-edited stale count is caught by the derivation check", () => {
  const reg = cleanBundle();
  const live = cleanLive();
  const stale = renderCountsMarkdown(reg, live).replace(
    "| Provider mappings partial | 0 |",
    "| Provider mappings partial | 17 |"
  );
  const published = parsePublishedCounts(stale);
  assert.notDeepEqual(published, deriveCounts(reg, live), "the R4 drift (17 vs actual) must be detectable");
});
