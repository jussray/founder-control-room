import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const schemaUrl = new URL("../../../schemas/repository-manifest.schema.json", import.meta.url);

describe("repository manifest JSON schema", () => {
  it("parses as JSON and preserves both repository-relative path guards", () => {
    const schema = JSON.parse(readFileSync(schemaUrl, "utf8"));
    const capability = schema.properties.capabilities.items.properties;
    const patterns = [
      capability.evidencePaths.items.pattern,
      capability.usageAssertions.items.properties.path.pattern,
    ];
    const cases: Array<[string, boolean]> = [
      ["src/index.ts", true],
      ["docs/a..b.md", true],
      [".control-room/repository.manifest.json", true],
      ["../secret", false],
      ["src/../secret", false],
      ["/absolute", false],
      ["src\\secret", false],
      ["..", false],
      ["", false],
      ["src/file.ts\n", false],
      ["src/\u0000file", false],
      ["C:/outside", false],
      ["C:relative", false],
      ["src/\tfile", false],
      ["src/file", false],
      ["src/\u2028file", false],
      ["src/file\r", false],
    ];
    for (const pattern of patterns) {
      const guard = new RegExp(pattern);
      for (const [path, accepted] of cases) {
        expect(guard.test(path), path).toBe(accepted);
      }
    }
  });
});
