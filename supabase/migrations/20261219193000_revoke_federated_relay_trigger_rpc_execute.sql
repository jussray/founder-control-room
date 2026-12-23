-- Trigger-only SECURITY DEFINER functions must not be callable through PostgREST RPC.
-- PostgreSQL checks EXECUTE when a trigger is created; trigger firing does not
-- require the invoking role to retain direct EXECUTE on the trigger function.
REVOKE ALL ON FUNCTION public.federated_relay_v31_key_immutability()
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.federated_relay_v31_message_immutability()
  FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN
  IF has_function_privilege('anon', 'public.federated_relay_v31_key_immutability()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.federated_relay_v31_key_immutability()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.federated_relay_v31_key_immutability()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.federated_relay_v31_message_immutability()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.federated_relay_v31_message_immutability()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.federated_relay_v31_message_immutability()', 'EXECUTE') THEN
    RAISE EXCEPTION 'relay_v31_trigger_function_execute_privileges_not_revoked';
  END IF;
END
$$;
