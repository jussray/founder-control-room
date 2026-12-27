export interface PartnerPilotScope {
  readonly opportunity: string;
  readonly externalCustomer: string;
  readonly task: string;
  readonly deployment: string;
  readonly bundle: string;
}
export interface PartnerPilotResult {
  state: 'hold' | 'review';
  missing: string[];
  evidenceState: 'unverified' | 'incomplete_adapter_report' | 'complete_adapter_report';
  draftOnly: true;
  canAuthorize: false;
  canSubmit: false;
}
export function partnerScopeDigest(scope: PartnerPilotScope): string;
export function partnerGate(evidence?: unknown, options?: {
  verifyBundle?: (scope: PartnerPilotScope) => unknown;
  clock?: () => number;
}): PartnerPilotResult;
