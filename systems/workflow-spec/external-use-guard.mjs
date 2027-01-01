#!/usr/bin/env node
// External-use routing guard (lane-2 fixed copy; staged, carrier update owed).
// Fails closed unless ONE doc carries the whole routing, un-negated, with the
// real domain (not a lookalike substring). Presence across scattered files,
// changelog mentions, and anti-policy negations do not pass.
import { readdirSync, readFileSync, lstatSync } from "node:fs";
import { join, extname } from "node:path";

const root = process.argv[2] || ".";
const required = [
  [/(?<![\w.-])jussco\.company(?![\w.-])/, "external routing destination"],
  [/\bpermission\b/, "permission requirement"],
  [/\bsignup\b/, "signup requirement"],
  [/\bno unpaid\b/, "no-unpaid-benefit rule"],
  [/\bfounder auth\b/, "founder-auth rule"],
];
const NEGATED = /\b(do not route|don't route|no permission|no signup|does not apply|anyone is founder|founder auth:\s*none|routing (was )?deleted|removed:)/i;
const skip = new Set(["node_modules", ".git"]);
const docs = [];
try {
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      if (skip.has(name)) continue;
      const p = join(dir, name);
      const st = lstatSync(p);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) walk(p);
      else if ([".md", ".mdx", ".txt", ".json"].includes(extname(name).toLowerCase())) {
        docs.push(readFileSync(p, "utf8").toLowerCase());
      }
    }
  })(root);
} catch {
  console.error(`EXTERNAL-USE GUARD FAIL: cannot read ${root}`);
  process.exit(1);
}
const ok = docs.some((doc) => !NEGATED.test(doc) && required.every(([re]) => re.test(doc)));
if (!ok) {
  const anyMissing = required.filter(([re]) => !docs.some((d) => re.test(d)));
  console.error(
    "EXTERNAL-USE GUARD FAIL: no single un-negated doc carries the full routing" +
      (anyMissing.length ? `; missing everywhere: ${anyMissing.map(([, l]) => l).join(", ")}` : "") +
      ` under ${root}. External use must route to jussco.company + permission/signup; no unpaid benefit.`
  );
  process.exit(1);
}
console.log(`EXTERNAL-USE GUARD PASS: routing present under ${root}`);
