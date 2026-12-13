-- A Codex review is proposal evidence only. Commit its mission and creation
-- event together, and never backfill or overwrite attribution on a retry.
CREATE FUNCTION public.reserve_codex_review_proposal(p_proposal jsonb, p_requested_by_user_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_draft public.missions%ROWTYPE;
  v_policy jsonb;
  v_event_id text;
  v_created boolean;
BEGIN
  v_draft := jsonb_populate_record(NULL::public.missions, p_proposal);
  v_policy := v_draft.policy_snapshot;
  IF coalesce(btrim(p_requested_by_user_id), '') = ''
    OR v_draft.id IS NULL OR v_draft.project_id IS NULL
    OR v_draft.status::text IS DISTINCT FROM 'proposed'
    OR v_policy->>'source' IS DISTINCT FROM 'codex_pr_review'
    OR v_policy->>'authority' IS DISTINCT FROM 'proposal_only'
    OR v_policy->'mutation_authorized' IS DISTINCT FROM 'false'::jsonb
    OR coalesce(v_policy->>'proposal_fingerprint', '') !~ '^sha256:[a-f0-9]{64}$'
  THEN
    RAISE EXCEPTION 'invalid_codex_proposal' USING ERRCODE = '22023';
  END IF;
  v_event_id := 'codex-review-proposed:' || v_draft.id::text;

  INSERT INTO public.missions (id, project_id, title, description, status, base_ref,
    risk_level, policy_snapshot, builder_agent)
  VALUES (v_draft.id, v_draft.project_id, v_draft.title, v_draft.description,
    v_draft.status, v_draft.base_ref, v_draft.risk_level, v_policy, v_draft.builder_agent)
  ON CONFLICT (id) DO NOTHING;
  v_created := FOUND;

  IF v_created THEN
    INSERT INTO public.project_events (project_id, event_type, severity, decision, source_event_id, metadata)
    VALUES (v_draft.project_id, 'codex_review_mission_proposed', 'warning', 'founder_review_required',
      v_event_id, jsonb_build_object(
        'mission_id', v_draft.id, 'repository', v_policy->'repository',
        'pull_request', v_policy->'pull_request', 'review_id', v_policy->'review_id',
        'comment_id', v_policy->'comment_id', 'source_commit', v_policy->'source_commit',
        'proposal_fingerprint', v_policy->'proposal_fingerprint',
        'requested_by_user_id', p_requested_by_user_id));
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.missions AS m
    JOIN public.project_events AS e ON e.project_id = m.project_id
    WHERE m.id = v_draft.id AND m.project_id = v_draft.project_id
      AND m.policy_snapshot @> v_policy
      AND e.source_event_id = v_event_id AND e.event_type = 'codex_review_mission_proposed'
      AND e.metadata->'mission_id' = to_jsonb(v_draft.id)
      AND e.metadata->'proposal_fingerprint' = v_policy->'proposal_fingerprint'
      AND coalesce(btrim(e.metadata->>'requested_by_user_id'), '') <> ''
  ) THEN
    RAISE EXCEPTION 'codex_proposal_readback_conflict' USING ERRCODE = '40001';
  END IF;

  RETURN jsonb_build_object('mission_id', v_draft.id, 'created', v_created);
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_codex_review_proposal(jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_codex_review_proposal(jsonb, text) TO service_role;
