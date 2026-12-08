-- Atomically reject evidence receipts when a claim changes during external research.
-- The row lock is held while the existing evidence transition runs, so the
-- revision check and attachment cannot be separated by a concurrent writer.
create or replace function public.truth_console_attach_evidence_if_revision(
  p_claim_id uuid,
  p_expected_revision bigint,
  p_kind text,
  p_status text,
  p_relation text,
  p_provider text,
  p_details_ref text
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_claim public.truth_claims%rowtype;
begin
  select * into v_claim
  from public.truth_claims
  where id = p_claim_id
  for update;

  if not found then
    raise exception 'truth_claim_not_found' using errcode = 'P0002';
  end if;

  if p_expected_revision is null or v_claim.revision <> p_expected_revision then
    raise exception 'truth_claim_revision_mismatch' using errcode = '40001';
  end if;

  return public.truth_console_attach_evidence(
    p_claim_id,
    p_kind,
    p_status,
    p_relation,
    p_provider,
    p_details_ref
  );
end;
$$;

revoke all on function public.truth_console_attach_evidence_if_revision(uuid, bigint, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.truth_console_attach_evidence_if_revision(uuid, bigint, text, text, text, text, text)
  to service_role;
