/**
 * Per-application structure scan (target architecture, section 2).
 *
 * A component counts as PRESENT only when it holds real implementation:
 * at least one non-empty file whose content is not a placeholder stub.
 * Empty directories, zero-byte files, and files whose entire content is a
 * placeholder marker (todo / tbd / placeholder / coming soon / empty) are
 * reported ABSENT — "no empty folders or placeholder implementations
 * counted as completed capabilities" (TARGET.md).
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Specced components and where they may live, relative to the app root.
 *  First matching location with real content wins. */
export const STRUCTURE_COMPONENTS = Object.freeze([
  { name: "frontend", paths: ["frontend"] },
  { name: "backend", paths: ["backend"] },
  { name: "runtime", paths: ["runtime"] },
  { name: "database", paths: ["database", "supabase/migrations", "db"] },
  { name: "authentication", paths: ["authentication", "src/auth", "auth"] },
  { name: "authorization", paths: ["authorization", "src/authorization", "src/auth"] },
  { name: "api", paths: ["api", "src/api"] },
  { name: "mcp", paths: ["mcp", "src/mcp"] },
  { name: "sdk", paths: ["sdk", "src/sdk"] },
  { name: "agents", paths: ["agents", "src/agents"] },
  { name: "skills", paths: ["skills", "src/skills"] },
  { name: "prompts", paths: ["prompts", "src/prompts"] },
  { name: "workflows", paths: [".github/workflows"] },
  { name: "integrations", paths: ["integrations", "src/integrations"] },
  { name: "evidence", paths: ["evidence", "src/evidence"] },
  { name: "security", paths: ["security", "src/security"] },
  { name: "billing", paths: ["billing", "src/billing"] },
  { name: "monitoring", paths: ["monitoring", "src/monitoring"] },
  { name: "recovery", paths: ["recovery", "src/recovery"] },
  { name: "tests", paths: ["tests", "test", "e2e", "__tests__", "src/__tests__"] },
  { name: "benchmarks", paths: ["benchmarks", "bench"] },
  { name: "docs", paths: ["docs"] },
]);

const PLACEHOLDER_RE = /^\s*(todo|tbd|placeholder|coming soon|empty|n\/a)[.\s!]*$/i;
const MAX_DEPTH = 4;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "coverage"]);

function isRealFile(absPath) {
  try {
    const st = statSync(absPath);
    if (!st.isFile() || st.size === 0) return false;
    if (st.size <= 64) {
      const text = readFileSync(absPath, "utf8");
      if (PLACEHOLDER_RE.test(text)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Count real (non-placeholder, non-empty) files under a directory. */
export function countRealFiles(absDir, depth = 0) {
  if (depth > MAX_DEPTH || !existsSync(absDir)) return 0;
  let count = 0;
  let entries;
  try {
    entries = readdirSync(absDir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const p = join(absDir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) count += countRealFiles(p, depth + 1);
    } else if (entry.isFile() && isRealFile(p)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Scan an application root for the specced structure components.
 * @param {string} root absolute or relative path to the application root
 * @returns {{ name: string, present: boolean, location: string|null, realFiles: number }[]}
 */
export function scanStructure(root) {
  return STRUCTURE_COMPONENTS.map(({ name, paths }) => {
    for (const rel of paths) {
      const abs = join(root, rel);
      if (!existsSync(abs)) continue;
      const st = statSync(abs);
      if (st.isFile()) {
        if (isRealFile(abs)) return { name, present: true, location: rel, realFiles: 1 };
        continue;
      }
      const realFiles = countRealFiles(abs);
      if (realFiles > 0) return { name, present: true, location: rel, realFiles };
    }
    return { name, present: false, location: null, realFiles: 0 };
  });
}
