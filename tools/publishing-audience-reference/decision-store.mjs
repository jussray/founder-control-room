// Server-only. The supplied client must be the existing trusted FCR service-role client.
export function createEditorialDecisionStore(client) {
  return {
    async claimDecision({ founderUserId, decisionId, action, now }) {
      if (typeof founderUserId !== 'string' || !founderUserId.trim() ||
          typeof decisionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(decisionId) ||
          action !== 'editorial-draft-create' || !Number.isSafeInteger(now) || now < 0) return null;
      const { data, error } = await client.from('founder_editorial_draft_decisions')
        .update({ state: 'consumed', consumed_at: now })
        .eq('id', decisionId)
        .eq('founder_user_id', founderUserId)
        .eq('action', action)
        .eq('state', 'approved')
        .gt('expires_at', now)
        .select('id,founder_user_id,action,provider,digest,state,expires_at,consumed_at')
        .maybeSingle();
      if (error) throw Error('editorial_decision_store_unavailable');
      if (!data) return null;
      return { id: data.id, founderUserId: data.founder_user_id, action: data.action,
        provider: data.provider, digest: data.digest, state: data.state,
        expiresAt: data.expires_at, consumedAt: data.consumed_at };
    },
  };
}
