import type { ReleaseGate } from './readiness.js';

/** Auth proof: signup, login, and workspace isolation are separate claims. */
export interface AuthObservation {
  signupProven: boolean;
  loginProven: boolean;
  isolationProven: boolean;
  anonymousAccessDenied: boolean;
  headSha: string;
  evidenceId: string;
}

export function authGate(head: string, obs: AuthObservation): ReleaseGate {
  const base = { id: 'auth:signup-login-isolation', required: true };
  const proven = obs.signupProven && obs.loginProven && obs.isolationProven && obs.anonymousAccessDenied;
  if (!proven) return { ...base, status: 'UNKNOWN', verifiedSha: '', evidenceId: '' };
  if (obs.headSha !== head || !obs.evidenceId.trim()) {
    return { ...base, status: 'UNKNOWN', verifiedSha: '', evidenceId: '' };
  }
  return { ...base, status: 'PASS', verifiedSha: head, evidenceId: obs.evidenceId };
}
