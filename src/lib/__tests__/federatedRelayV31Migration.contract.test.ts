import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sql = readFileSync('supabase/migrations/20260913203000_federated_relay_v31.sql', 'utf8');
const previewSql = readFileSync('supabase/preview-contracts/20260913203000_federated_relay_v31.sql', 'utf8');
const retrySql = readFileSync('supabase/migrations/20261025010500_harden_federated_relay_v31_exact_retry_race.sql', 'utf8');
const retryPreviewSql = readFileSync('supabase/preview-contracts/20261025010500_harden_federated_relay_v31_exact_retry_race.sql', 'utf8');
const triggerPrivilegeSql = readFileSync('supabase/migrations/20261219193000_revoke_federated_relay_trigger_rpc_execute.sql', 'utf8');
const neonWorkflow = readFileSync('.github/workflows/neon-pr-branches.yml', 'utf8');
const concurrencyScript = readFileSync('scripts/prove-federated-relay-v31-neon-concurrency.sh', 'utf8');

describe('federated relay v3.1 migration contract', () => {
  it('keeps v3.1 additive and service-role mutation behind narrow RPCs', () => {
    expect(sql).toContain('v3.1 is additive');
    expect(sql).toContain('revoke all on public.federated_relay_v31_messages from public, anon, authenticated, service_role');
    expect(sql).toContain('grant select on public.federated_relay_v31_public_keys, public.federated_relay_v31_outbox, public.federated_relay_v31_messages to service_role');
    expect(sql).not.toMatch(/grant\s+(insert|update|delete)[^;]*federated_relay_v31_messages/iu);
  });

  it('locks source cursor before chain cursor in acceptance', () => {
    const fn = sql.slice(sql.indexOf('create or replace function public.federated_relay_accept_v31'));
    const sourceLock = fn.indexOf('from public.federated_relay_v31_source_cursors');
    const chainLock = fn.indexOf('from public.federated_relay_v31_chain_cursors');
    const parentInboundLock = fn.indexOf('from public.federated_relay_v31_messages where message_id=p_parent_message_id for update');
    expect(sourceLock).toBeGreaterThan(0);
    expect(chainLock).toBeGreaterThan(sourceLock);
    expect(parentInboundLock).toBeGreaterThan(chainLock);
  });

  it('rechecks expiry after cursor locks using clock_timestamp', () => {
    const fn = sql.slice(sql.indexOf('create or replace function public.federated_relay_accept_v31'));
    const chainLock = fn.indexOf('from public.federated_relay_v31_chain_cursors');
    const postLockClock = fn.indexOf('v_now := clock_timestamp()');
    const expiry = fn.indexOf("if p_expires_at <= p_issued_at or p_expires_at < v_now");
    expect(postLockClock).toBeGreaterThan(chainLock);
    expect(expiry).toBeGreaterThan(postLockClock);
  });

  it('scopes strict source ordering to source key plus receiver', () => {
    expect(sql).toContain('primary key (source_member, source_key_id, target_member)');
    expect(sql).toContain('unique (source_member, source_key_id, target_member, source_sequence)');
    expect(sql).toContain('p_source_sequence <> v_source.last_sequence + 1');
  });

  it('allows authenticated outbound parent tips without pretending they are inbound rows', () => {
    expect(sql).toContain("last_origin text");
    expect(sql).toContain("v_chain.last_origin='outbound'");
    expect(sql).toContain("from public.federated_relay_v31_outbox where message_id=p_parent_message_id for update");
    expect(sql).toContain("delivery_status not in ('signed','sent','accepted','duplicate')");
  });

  it('stores one immutable receipt and exposes mutable live state separately', () => {
    expect(sql).toContain('receipt_id uuid not null unique');
    expect(sql).toContain('federated_relay_v31_message_immutability');
    expect(sql).toContain("to_jsonb(new) - array['status','superseded_by_message_id']");
    expect(sql).toContain('returns table(delivery text, stored_receipt jsonb, current_state text, superseded_by_message_id uuid)');
  });

  it('freezes key identity and public material while allowing only monotonic lifecycle movement', () => {
    expect(sql).toContain('federated_relay_v31_key_immutability');
    expect(sql).toContain('new.public_key_jwk <> old.public_key_jwk');
    expect(sql).toContain("old.state = 'retiring' and new.state = 'active'");
    expect(sql).toContain("old.state = 'revoked'");
  });

  it('durably reserves outbound sequence before signed delivery and serializes unresolved sends', () => {
    expect(sql).toContain('pending_sequence bigint');
    expect(sql).toContain('pending_message_id uuid');
    expect(sql).toContain("if v_source.pending_message_id is not null then raise exception 'relay_outbound_pending'");
    expect(sql).toContain('federated_relay_v31_finalize_outbound');
    expect(sql).toContain('federated_relay_v31_resolve_outbound');
  });

  it('keeps Neon compatibility preview-only while executing the unchanged production migration', () => {
    expect(previewSql).toContain("CREATE ROLE anon NOLOGIN");
    expect(previewSql).toContain("CREATE ROLE authenticated NOLOGIN");
    expect(previewSql).toContain("CREATE ROLE service_role NOLOGIN");
    expect(previewSql).toContain("\\ir ../migrations/20260913203000_federated_relay_v31.sql");
    expect(previewSql).toContain("relay_v31_preview_schema_missing");
    expect(previewSql).not.toContain("ALTER ROLE");
    expect(sql).not.toContain("CREATE ROLE anon");
  });

  it('rechecks exact duplicates after cursor locks before sequence validation', () => {
    const sourceLock = retrySql.indexOf('from public.federated_relay_v31_source_cursors');
    const chainLock = retrySql.indexOf('from public.federated_relay_v31_chain_cursors');
    const postLockDuplicate = retrySql.indexOf('where message_id = p_message_id', chainLock);
    const sequenceCheck = retrySql.indexOf('p_source_sequence <> v_source.last_sequence + 1');
    expect(sourceLock).toBeGreaterThan(0);
    expect(chainLock).toBeGreaterThan(sourceLock);
    expect(postLockDuplicate).toBeGreaterThan(chainLock);
    expect(sequenceCheck).toBeGreaterThan(postLockDuplicate);
    expect(retrySql).toContain("select 'duplicate'::text");
  });

  it('replays exact-retry hardening after the original contract on reused Neon previews', () => {
    // Regression guard: on a reused preview branch the workflow re-runs the
    // original preview contract (re-executing the pre-hardening migration)
    // while the hardening migration is skipped by receipt. The hardening
    // companion contract must exist so filename-ordered replay re-applies it
    // last; without it the losing exact-retry racer fails with
    // relay_source_sequence_not_next instead of returning duplicate.
    expect(neonWorkflow).toContain('Re-running migration preview contract on exact candidate');
    expect(retryPreviewSql).toContain('\\ir ../migrations/20261025010500_harden_federated_relay_v31_exact_retry_race.sql');
    expect(retryPreviewSql).toContain('relay_v31_preview_exact_retry_hardening_missing');
    expect(
      '20261025010500_harden_federated_relay_v31_exact_retry_race.sql'
        > '20260913203000_federated_relay_v31.sql',
    ).toBe(true);
  });

  it('runs a real Neon exact-retry race for relay migrations', () => {
    expect(neonWorkflow).toContain('Prove federated relay v3.1 concurrent exact retry');
    expect(neonWorkflow).toContain('scripts/prove-federated-relay-v31-neon-concurrency.sh');
    expect(concurrencyScript).toContain('run_accept >"$tmp/one.out"');
    expect(concurrencyScript).toContain('run_accept >"$tmp/two.out"');
    expect(concurrencyScript).toContain('one accepted, one duplicate, one durable message');
  });
  it('removes direct RPC execution from trigger-only SECURITY DEFINER functions', () => {
    const privilegeSql = triggerPrivilegeSql.toLowerCase();
    expect(privilegeSql).toContain(
      'revoke all on function public.federated_relay_v31_key_immutability()',
    );
    expect(privilegeSql).toContain(
      'revoke all on function public.federated_relay_v31_message_immutability()',
    );
    expect(privilegeSql).toContain('from public, anon, authenticated, service_role');
    expect(privilegeSql).toContain('relay_v31_trigger_function_execute_privileges_not_revoked');
    expect(triggerPrivilegeSql).toContain("has_function_privilege('anon'");
    expect(triggerPrivilegeSql).toContain("has_function_privilege('authenticated'");
    expect(triggerPrivilegeSql).toContain("has_function_privilege('service_role'");
  });
});
