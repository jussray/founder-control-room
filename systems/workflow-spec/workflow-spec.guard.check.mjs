// Guard tests both directions. Run: node --test workflow-spec.guard.check.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const guard = join(here, "external-use-guard.mjs");
const run = (dir) => { try { execFileSync("node", [guard, dir], {stdio:"pipe"}); return 0; } catch(e){ return e.status ?? 1; } };
const tmp = (files) => { const d = mkdtempSync(join(tmpdir(),"wf-")); for (const [n,c] of Object.entries(files)) writeFileSync(join(d,n),c); return d; };
const GOOD = "External: jussco.company permission signup, no unpaid benefit, founder auth Ray alone.";

test("PASS real staged tree", () => assert.equal(run(here), 0));
test("PASS single good doc", () => assert.equal(run(tmp({"a.md":GOOD})), 0));
test("FAIL empty dir", () => assert.equal(run(tmp({})), 1));
test("FAIL negated anti-policy", () => assert.equal(run(tmp({"a.md":"Do not route. "+GOOD})), 1));
test("FAIL evil lookalike domain", () => assert.equal(run(tmp({"a.md":GOOD.replace("jussco.company","jussco.company.evil.example")})), 1));
test("FAIL keywords split across files", () => assert.equal(run(tmp({"a.md":"jussco.company permission","b.md":"signup no unpaid founder auth"})), 1));
test("FAIL missing root", () => assert.notEqual(run(join(here,"no-such-dir")), 0));

const read = (n) => readFileSync(join(here,n),"utf8");
test("Academy clauses present", () => { const t=read("ACADEMY-POLICY.md").toLowerCase();
  for (const s of ["free","no billing","under 13","parental consent","13–17","wcag 2.2 aa","reduce-motion","2d fallback","no training","original content"]) assert.ok(t.includes(s), s); });
test("Tiers/evidence/BotFight/crisis present", () => { const t=read("WORKFLOW-TIERS.md");
  for (const s of ["Tier 0","Tier 1","Tier 2","Tier 3","VERIFIED","INFERRED","UNKNOWN","BLOCKED","ESTABLISHED","HYPOTHESIS","Bot Fight: ON","never gated","no second ritual","best-fit"]) assert.ok(t.includes(s), s); });
test("Promotion gate + AGENT_LOG present", () => {
  assert.ok(read("FCR-PROMOTION-GATE.md").includes("ONE explicit promotion gate"));
  assert.ok(read("AGENT_LOG.template.md").includes("Domains changed")); });
test("Struck clauses not operative", () => { const t=read("WORKFLOW-TIERS.md");
  assert.ok(!/Bot Fight: off/i.test(t)); assert.ok(t.includes('Struck: "HOLD"')); });
