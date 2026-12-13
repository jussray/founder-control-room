import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const from = new URL('../../src/awareness/', import.meta.url);
const to = new URL('../../dist/awareness/', import.meta.url);
mkdirSync(fileURLToPath(to), {recursive: true});
for (const file of ['envelope.mjs','ledger.mjs','read-window.mjs']) {
  copyFileSync(fileURLToPath(new URL(file, from)), fileURLToPath(new URL(file, to)));
}
