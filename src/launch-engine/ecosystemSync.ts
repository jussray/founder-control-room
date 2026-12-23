import { evaluateReadiness, type ReleaseGate } from './readiness.js';

/** Ecosystem cards show verified state only — never aspirational launch copy. */
export interface EcosystemCard {
  product: string;
  label: string;
  canLaunch: boolean;
  blockers: string[];
}

export function ecosystemCard(product: string, head: string, gates: ReleaseGate[]): EcosystemCard {
  const verdict = evaluateReadiness(head, gates);
  return {
    product,
    label: verdict.canLaunch ? 'Production verified' : 'In development · launch hold',
    canLaunch: verdict.canLaunch,
    blockers: verdict.blockers,
  };
}
