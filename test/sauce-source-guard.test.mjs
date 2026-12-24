import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRepositorySources,
  readRepositorySources,
  validatePublicDraft,
  validatePublicReadme,
} from '../scripts/verify-sauce-source-guard.mjs';

const sources = readRepositorySources();

test('current repository evidence satisfies the bounded source contract', () => {
  assert.deepEqual(evaluateRepositorySources(sources), []);
});

const safeReadme = "# Founder Control Room\n\n**Know what is ready, what is blocked, and what to do next.**\n\nFounder Control Room helps founders organize work, review evidence, govern approvals and make informed release decisions in one workspace.\n\n## Designed to help you\n- Prioritize actionable blockers and clear next steps.\n- Distinguish verified progress from work still requiring confirmation.\n- Keep consequential decisions in authorized human hands.\n\n## Sauce Guard + Source Guard\nSauce Guard requires verified evidence, human approval and protection of private information before public disclosure.\nSource Guard separates source implementation, configuration, activation and independently verified outcomes.\nPassing source checks does not establish authorization, deployment, live runtime behavior or publication readiness.\n\n## Availability\nFounder workspace access, hosted integrations and paid access are not independently confirmed. No general launch or execution authority is claimed.\n\nDiscuss a scoped pilot, integration or licensing through [Juss & Co](https://jussco.company).\n\nCopyright © 2024–2026 Juss Ray. All rights reserved. First-party material is governed by [LICENSE](LICENSE); applicable third-party terms and existing permissions remain effective. FCR does not own or relicense independent products. Public founder attribution: Juss Rayy · Juss & Co.\n";

test('public README preserves claims, licensing and high-level policy/proof boundaries without internal links', () => {
  assert.deepEqual(validatePublicReadme(safeReadme), []);
  assert.deepEqual(evaluateRepositorySources({ ...sources, 'README.md': safeReadme }), []);
});

test('missing policy/proof disclosure fails closed independently of canonical documents', () => {
  for (const line of safeReadme.split('\n').filter(line => /Guard|Passing source checks/.test(line))) {
    const changed = safeReadme.replace(line + '\n', '');
    assert.ok(evaluateRepositorySources({ ...sources, 'README.md': changed }).some(e => e.includes('missing public policy or proof boundary')));
  }
});

test('unreviewed private identifiers and links cannot be added without review', () => {
  for (const leak of ['INTERNAL_PROVIDER_BINDING_ID', '[internal](docs/SOURCE_GUARD.md)', '<!-- internal implementation -->', 'Launch verified for all users.']) {
    const errors = evaluateRepositorySources({ ...sources, 'README.md': safeReadme + leak + '\n' });
    assert.ok(errors.some(e => e.includes('reviewed allowlist')));
    assert.ok(errors.every(e => !e.includes(leak)));
  }
});

test('changing the current README without adopting reviewed safe disclosure fails closed', () => {
  const changed = { ...sources, 'README.md': sources['README.md'] + '\nNew unreviewed text.\n' };
  assert.ok(evaluateRepositorySources(changed).some(e => e.includes('reviewed allowlist')));
});

test('public overview does not exempt canonical source guard policy checks', () => {
  const changed = { ...sources, 'README.md': safeReadme, 'docs/SOURCE_GUARD.md': 'missing policy' };
  assert.ok(evaluateRepositorySources(changed).some(e => e.includes('docs/SOURCE_GUARD.md: missing boundary')));
});

test('silent deletion policy drift fails closed without changing files', () => {
  const name = 'config/conversion-tracking.contract.json';
  const contract = JSON.parse(sources[name]);
  contract.retention.automaticDeletionEnabled = true;
  assert.ok(evaluateRepositorySources({ ...sources, [name]: JSON.stringify(contract) }).some((error) => error.includes('deletion')));
});

test('identity data cannot silently become an allowed conversion field', () => {
  const name = 'config/conversion-tracking.contract.json';
  const contract = JSON.parse(sources[name]);
  contract.allowedPayloadFields.push('user_id');
  assert.ok(evaluateRepositorySources({ ...sources, [name]: JSON.stringify(contract) }).some((error) => error.includes('identity field')));
});

test('read-only public draft review accepts evidenced claims but does not publish', () => {
  assert.deepEqual(validatePublicDraft({ claims: [
    { status: 'CURRENT', text: 'A source contract was added.', evidenceRef: 'commit:95247a53', observedOn: '2026-10-24' },
    { status: 'HISTORICAL', text: 'A test was previously recorded.', asOf: '2026-10-23' },
  ] }), []);
});

test('unsupported, undated and potentially secret-bearing draft claims fail', () => {
  const errors = validatePublicDraft({ claims: [
    { status: 'UNKNOWN', text: 'Revenue is growing' },
    { status: 'CURRENT', text: 'Launched to customers' },
    { status: 'HISTORICAL', text: 'Previously live' },
    { status: 'CURRENT', text: 'password=verysecretpassword', evidenceRef: 'commit:abc12345', observedOn: '2026-10-24' },
  ] });
  assert.ok(errors.some((error) => error.includes('only CURRENT')));
  assert.ok(errors.some((error) => error.includes('evidence reference')));
  assert.ok(errors.some((error) => error.includes('asOf')));
  assert.ok(errors.some((error) => error.includes('credential marker')));
});


test('Supabase guard receipts have source-declared read/append-only permissions', async () => {
  const { readFileSync } = await import('node:fs');
  const migration = readFileSync(
    new URL('../supabase/migrations/20261024231659_sauce_source_guard_minimal_evidence_boundary.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /create table public[.]guard_source_verification_receipts/i);
  assert.match(migration, /alter table public[.]guard_source_verification_receipts enable row level security/i);
  assert.match(migration, /revoke all on table public[.]guard_source_verification_receipts\s+from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant select, insert on table public[.]guard_source_verification_receipts\s+to service_role/i);
  assert.doesNotMatch(migration, /grant\s+(?:[^;]*\b(?:update|delete|truncate)\b[^;]*)\s+on table public[.]guard_source_verification_receipts/i);
  assert.match(migration, /observed_result <> 'passed' or evidence_url is not null/);
  const unsafeMigration = migration.replace('grant select, insert on table', 'grant select, insert, delete on table');
  assert.doesNotMatch(
    unsafeMigration,
    /grant select, insert on table public[.]guard_source_verification_receipts\s+to service_role/i,
    'a deletion-permitting edit must break the source contract',
  );
});
