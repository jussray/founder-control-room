import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout } from 'node:timers/promises';
import { findMergeProvenance } from './direct-push-provenance.mjs';

const run = promisify(execFile);
const repository = process.env.REPO;
try {
  const result = await findMergeProvenance({
    repository, sha: process.env.HEAD_SHA,
    api: async path => {
      const { stdout } = await run('gh', ['api', `repos/${repository}/${path}`], {
        timeout: 15000, maxBuffer: 8 * 1024 * 1024,
      });
      return JSON.parse(stdout);
    },
    pause: setTimeout,
  });
  process.stdout.write(result.status + '\n');
} catch {
  console.error('Invalid direct-push verification context');
  process.exitCode = 1;
}
