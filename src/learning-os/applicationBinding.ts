/** Detached recovery adapter. Only the server-owned RPC transport may validate
 * stored evidence and consume scoped approvals. No route or broker is enabled. */
export interface LearningApplicationInput {
  learningId: string;
  originMissionId: string;
  targetMissionId: string;
  executionId: string;
  outcomeId: string;
  originDomain: string;
  targetDomain: string;
  howApplied: string;
  permissionId?: string;
  crossDomainReason?: string;
}
type Rpc = (name: 'learning_apply_verified_bound', args: Record<string, string | null>) => PromiseLike<{
  data: unknown;
  error: unknown;
}>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value) && value !== '00000000-0000-0000-0000-000000000000';
}
function validText(value: unknown, min: number, max: number): value is string {
  return typeof value === 'string' && value === value.trim() && value.length >= min && value.length <= max;
}
export async function applyBoundLearning(input: LearningApplicationInput, rpc: Rpc): Promise<'APPLIED'> {
  if (![input.learningId, input.originMissionId, input.targetMissionId, input.executionId, input.outcomeId].every(validId)
    || input.originMissionId.toLowerCase() === input.targetMissionId.toLowerCase()
    || !validText(input.originDomain,2,64) || !validText(input.targetDomain,2,64)
    || !validText(input.howApplied,8,2000)) throw new Error('LEARNING_APPLICATION_INPUT_INVALID');
  if (input.originDomain !== input.targetDomain) {
    if (!validId(input.permissionId) || !validText(input.crossDomainReason,12,2000)) throw new Error('LEARNING_CROSS_DOMAIN_APPROVAL_REQUIRED');
  } else if (input.permissionId !== undefined || input.crossDomainReason !== undefined) {
    throw new Error('LEARNING_UNNECESSARY_CROSS_DOMAIN_AUTHORITY');
  }
  let result: Awaited<ReturnType<Rpc>>;
  try {
    result = await rpc('learning_apply_verified_bound', {
      p_learning_id: input.learningId.toLowerCase(), p_expected_state:'RETAINED',
      p_execution_id: input.executionId.toLowerCase(), p_outcome_id: input.outcomeId.toLowerCase(),
      p_expected_target_mission_id: input.targetMissionId.toLowerCase(), p_target_domain: input.targetDomain,
      p_how_applied: input.howApplied, p_cross_domain_reason: input.crossDomainReason ?? null,
      p_founder_permission_id: input.permissionId?.toLowerCase() ?? null,
    });
  } catch { throw new Error('LEARNING_APPLY_DENIED'); }
  if (result?.error) throw new Error('LEARNING_APPLY_DENIED');
  const data = result?.data;
  if (!data || typeof data !== 'object' || !('id' in data) || !('state' in data)
    || data.id !== input.learningId.toLowerCase() || data.state !== 'APPLIED') throw new Error('LEARNING_APPLY_RECEIPT_MISMATCH');
  return 'APPLIED';
}
