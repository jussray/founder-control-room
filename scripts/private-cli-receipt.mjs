import { constants, openSync, writeFileSync, closeSync, fsyncSync, lstatSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

function encode(value, maxBytes) {
  const json = Buffer.from(JSON.stringify(value, null, 2) + '\n');
  if (json.length > maxBytes) throw Error('OUTPUT_TOO_LARGE');
  return json;
}

// Explicit owner-selected destination only. Hold the exclusive descriptor
// until receipt persistence completes; never reopen, overwrite, or delete.
export function reserveExclusivePrivateJson(path, maxBytes = 1_048_576) {
  if (typeof path !== 'string' || !path || path.startsWith('--')) throw Error('OUTPUT_REQUIRED');
  const destination = resolve(path);
  const parent = lstatSync(dirname(destination));
  if (!parent.isDirectory() || parent.isSymbolicLink() || (parent.mode & 0o777) !== 0o700 ||
      (process.getuid && parent.uid !== process.getuid())) throw Error('OWNER_OUTPUT_DIRECTORY_MUST_BE_PRIVATE');
  let fd = openSync(destination, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  let attempted = false;
  return {
    write(value) {
      if (fd === null || attempted) throw Error('OUTPUT_ALREADY_USED');
      attempted = true;
      writeFileSync(fd, encode(value, maxBytes));
      fsyncSync(fd);
    },
    close() {
      if (fd === null) return;
      const owned = fd;
      fd = null;
      closeSync(owned);
    },
  };
}

export function writeExclusivePrivateJson(path, value, maxBytes = 1_048_576) {
  // Validate size before making even an empty output file for read-only commands.
  encode(value, maxBytes);
  const output = reserveExclusivePrivateJson(path, maxBytes);
  try { output.write(value); } finally { output.close(); }
}
