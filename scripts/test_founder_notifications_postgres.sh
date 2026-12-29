#!/usr/bin/env bash
# Synthetic fixtures only. Never accepts a connection string or a provider database.
set -euo pipefail
migration="${1:?pass the locally generated migration}"
[[ "$migration" == supabase/migrations/*_founder_notifications.sql && -f "$migration" ]]
db=fcr_notifications_ci
psql_ci() { sudo -n -u postgres psql -X -h /var/run/postgresql -p 5432 -d "$db" -v ON_ERROR_STOP=1 "$@"; }
test "$(psql_ci -qAtc 'select current_database()')" = "$db"
psql_ci <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.projects (id uuid PRIMARY KEY, workspace_id uuid NOT NULL);
CREATE TABLE public.founder_users (user_id uuid PRIMARY KEY REFERENCES auth.users(id), workspace_id uuid NOT NULL, account_role text NOT NULL);
CREATE TABLE public.project_events (id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES public.projects(id), event_type text NOT NULL, created_at timestamptz NOT NULL, metadata jsonb NOT NULL);
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT ON public.founder_users, public.project_events, public.projects TO service_role;
SQL
psql_ci -f - < "$migration"
psql_ci <<'SQL'
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_table_privilege(r,'public.founder_notification_subscriptions','SELECT')
       OR has_table_privilege(r,'public.founder_notification_subscriptions','INSERT')
       OR has_table_privilege(r,'public.founder_notification_subscriptions','UPDATE')
       OR has_table_privilege(r,'public.founder_notification_deliveries','SELECT')
       OR has_table_privilege(r,'public.founder_notification_deliveries','INSERT')
       OR has_table_privilege(r,'public.founder_notification_deliveries','UPDATE')
       OR has_function_privilege(r,'public.claim_founder_notification_deliveries(uuid,integer)','EXECUTE') THEN
      RAISE EXCEPTION 'client privilege leak: %',r;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname IN ('founder_notification_subscriptions','founder_notification_deliveries')
      AND c.relrowsecurity) <> 2 THEN
    RAISE EXCEPTION 'RLS not enabled';
  END IF;
  IF NOT has_function_privilege('service_role','public.claim_founder_notification_deliveries(uuid,integer)','EXECUTE') THEN
    RAISE EXCEPTION 'service role cannot claim';
  END IF;
END $$;
INSERT INTO auth.users VALUES ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
INSERT INTO public.projects VALUES
  ('01000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001'),
  ('01000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000002');
INSERT INTO public.founder_users VALUES
  ('11111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000001','platform_owner'),
  ('22222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000002','workspace_admin');
INSERT INTO public.project_events VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','01000000-0000-4000-8000-000000000001','founder_notification_intent',now()-interval '1 minute','{"contract":"fcr/founder-notification@v1","intent":{"kind":"workflow_failed"}}'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','01000000-0000-4000-8000-000000000001','founder_notification_intent',now()-interval '25 hours','{}'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','01000000-0000-4000-8000-000000000001','unrelated',now()-interval '1 minute','{}'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','01000000-0000-4000-8000-000000000002','founder_notification_intent',now()-interval '1 minute','{"contract":"fcr/founder-notification@v1","intent":{"kind":"workflow_failed"}}'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','01000000-0000-4000-8000-000000000002','founder_notification_intent',now()-interval '1 minute','{"contract":"fcr/founder-notification@v1","intent":{"kind":"workflow_failed"}}'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff','01000000-0000-4000-8000-000000000002','founder_notification_intent',now()-interval '1 minute','{"contract":"fcr/founder-notification@v1","intent":{"kind":"workflow_failed"}}');
INSERT INTO public.founder_notification_subscriptions(id,user_id,endpoint_hash,encrypted_subscription,enrolled_at,revoked_at) VALUES
  ('10000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111',repeat('a',64),repeat('x',40),now()-interval '26 hours',null),
  ('10000000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111',repeat('b',64),repeat('x',40),now()-interval '2 minutes',now()),
  ('10000000-0000-4000-8000-000000000003','11111111-1111-4111-8111-111111111111',repeat('c',64),repeat('x',40),now(),null),
  ('10000000-0000-4000-8000-000000000004','22222222-2222-4222-8222-222222222222',repeat('d',64),repeat('x',40),now()-interval '2 minutes',null),
  ('10000000-0000-4000-8000-000000000005','33333333-3333-4333-8333-333333333333',repeat('e',64),repeat('x',40),now()-interval '2 minutes',null);
-- A different owner's expired final attempt must not be mutated by this owner's claim.
INSERT INTO public.founder_notification_deliveries(event_id,subscription_id,state,attempt_count,lease_until,claim_token)
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000004','sending',3,now()-interval '1 minute',gen_random_uuid()),
       ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','10000000-0000-4000-8000-000000000001','sending',3,now()-interval '1 minute',gen_random_uuid());
INSERT INTO public.founder_notification_deliveries(event_id,subscription_id)
VALUES ('ffffffff-ffff-4fff-8fff-ffffffffffff','10000000-0000-4000-8000-000000000001');
-- A second tenant's event must never materialize, be claimed, or mutate an existing foreign delivery.

SQL
owner=11111111-1111-4111-8111-111111111111
claim="SET ROLE service_role; SELECT count(*) FROM public.claim_founder_notification_deliveries('$owner',20);"
tmp="$(mktemp -d)"
psql_ci -qAtc "$claim" > "$tmp/a" & a=$!
psql_ci -qAtc "$claim" > "$tmp/b" & b=$!
wait "$a"
wait "$b"
test "$(sort "$tmp/a" "$tmp/b" | paste -sd, -)" = "0,1"
test "$(psql_ci -qAtc "SELECT count(*) FROM public.founder_notification_deliveries WHERE subscription_id='10000000-0000-4000-8000-000000000001' AND event_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND state='sending' AND attempt_count=1")" = 1
test "$(psql_ci -qAtc "SELECT count(*) FROM public.founder_notification_deliveries")" = 4
test "$(psql_ci -qAtc "SELECT state FROM public.founder_notification_deliveries WHERE subscription_id='10000000-0000-4000-8000-000000000004'")" = sending
test "$(psql_ci -qAtc "SET ROLE service_role; SELECT count(*) FROM public.claim_founder_notification_deliveries('33333333-3333-4333-8333-333333333333',20)")" = 0
test "$(psql_ci -qAtc "SET ROLE service_role; SELECT count(*) FROM public.claim_founder_notification_deliveries('22222222-2222-4222-8222-222222222222',20)")" = 0
test "$(psql_ci -qAtc "SELECT count(*) FROM public.founder_notification_deliveries WHERE event_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd'")" = 0
test "$(psql_ci -qAtc "SELECT state FROM public.founder_notification_deliveries WHERE event_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'")" = sending
test "$(psql_ci -qAtc "SELECT state FROM public.founder_notification_deliveries WHERE event_id='ffffffff-ffff-4fff-8fff-ffffffffffff'")" = pending
for attempt in 2 3; do
  psql_ci -qAtc "UPDATE public.founder_notification_deliveries SET lease_until=now()-interval '1 minute' WHERE subscription_id='10000000-0000-4000-8000-000000000001' AND event_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'" >/dev/null
  test "$(psql_ci -qAtc "$claim")" = 1
  test "$(psql_ci -qAtc "SELECT attempt_count FROM public.founder_notification_deliveries WHERE subscription_id='10000000-0000-4000-8000-000000000001' AND event_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'")" = "$attempt"
done
psql_ci -qAtc "UPDATE public.founder_notification_deliveries SET lease_until=now()-interval '1 minute' WHERE subscription_id='10000000-0000-4000-8000-000000000001' AND event_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'" >/dev/null
test "$(psql_ci -qAtc "$claim")" = 0
test "$(psql_ci -qAtc "SELECT state FROM public.founder_notification_deliveries WHERE subscription_id='10000000-0000-4000-8000-000000000001' AND event_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'")" = unknown
test "$(psql_ci -qAtc "SELECT state FROM public.founder_notification_deliveries WHERE subscription_id='10000000-0000-4000-8000-000000000004'")" = sending
echo 'Verified isolated PostgreSQL: RLS/grants, owner isolation, single concurrent claim, retry bound, unknown terminal receipt.'
