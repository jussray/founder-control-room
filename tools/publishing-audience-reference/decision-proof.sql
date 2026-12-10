\set ON_ERROR_STOP on
DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.founder_editorial_draft_decisions'::regclass) THEN
    RAISE EXCEPTION 'RLS not enabled';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated']) AS r(role_name)
    WHERE has_table_privilege(r.role_name,'public.founder_editorial_draft_decisions','SELECT,INSERT,UPDATE,DELETE')) THEN
    RAISE EXCEPTION 'untrusted role has table privilege';
  END IF;
  IF NOT has_table_privilege('service_role','public.founder_editorial_draft_decisions','SELECT')
    OR NOT has_table_privilege('service_role','public.founder_editorial_draft_decisions','INSERT')
    OR NOT has_table_privilege('service_role','public.founder_editorial_draft_decisions','UPDATE')
    OR has_table_privilege('service_role','public.founder_editorial_draft_decisions','DELETE') THEN
    RAISE EXCEPTION 'incorrect service role privileges';
  END IF;
END $$;
SET ROLE service_role;
INSERT INTO public.founder_editorial_draft_decisions
(id,founder_user_id,action,provider,digest,state,expires_at)
VALUES
('proof-active','11111111-1111-4111-8111-111111111111','editorial-draft-create','resend',repeat('a',64),'approved',2000),
('proof-expired','11111111-1111-4111-8111-111111111111','editorial-draft-create','resend',repeat('a',64),'approved',1000),
('proof-revoked','11111111-1111-4111-8111-111111111111','editorial-draft-create','resend',repeat('a',64),'revoked',2000);
DO $$
DECLARE n integer;
BEGIN
  UPDATE public.founder_editorial_draft_decisions SET state='consumed',consumed_at=1000
  WHERE id='proof-active' AND founder_user_id='22222222-2222-4222-8222-222222222222'
  AND action='editorial-draft-create' AND state='approved' AND expires_at>1000;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'wrong owner claimed'; END IF;
  UPDATE public.founder_editorial_draft_decisions SET state='consumed',consumed_at=1000
  WHERE id IN ('proof-expired','proof-revoked') AND founder_user_id='11111111-1111-4111-8111-111111111111'
  AND action='editorial-draft-create' AND state='approved' AND expires_at>1000;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'expired or revoked claimed'; END IF;
  BEGIN
    INSERT INTO public.founder_editorial_draft_decisions
    (id,founder_user_id,action,provider,digest,state,expires_at)
    VALUES('invalid-action','11111111-1111-4111-8111-111111111111','send','resend',repeat('a',64),'approved',2000);
    RAISE EXCEPTION 'invalid action accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
RESET ROLE;
