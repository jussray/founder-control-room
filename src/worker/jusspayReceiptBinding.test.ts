import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const server = readFileSync(new URL('../http/server.ts', import.meta.url), 'utf8');
const entry = readFileSync(new URL('./cf-entry.ts', import.meta.url), 'utf8');
const workerEnv = readFileSync(new URL('./handler.ts', import.meta.url), 'utf8');

describe('JussPay receipt ingress Worker binding', () => {
  it('passes the optional secret from Cloudflare env through explicit server options', () => {
    expect(workerEnv).toContain('JUSSPAY_RECEIPT_INGEST_KEY?: string');
    expect(entry).toContain('jusspayReceiptIngestKey: (env as unknown as ControlRoomWorkerEnv).JUSSPAY_RECEIPT_INGEST_KEY');
    expect(server).toContain('jusspayReceiptIngestKey?: string');
    expect(server).toContain('options.jusspayReceiptIngestKey ?? process.env.JUSSPAY_RECEIPT_INGEST_KEY');
    expect(server).toContain('jussPayReceiptIngest,');
  });

  it('keeps the binding optional so missing configuration fails closed without blocking Worker startup', () => {
    expect(workerEnv).toContain('JUSSPAY_RECEIPT_INGEST_KEY?: string');
    expect(workerEnv).not.toContain("'JUSSPAY_RECEIPT_INGEST_KEY',");
  });
});
