// FCR teach lane v1 (Ray, 2026-12-30) — the missing 1/13 capability.
// Lesson plan -> explain -> practice -> check understanding, routing to
// assets Ray already owns (plan/explain lanes in FCR, Chief for tutoring
// dialogue, StoryEngine for narrative practice). Honest state: exists in
// code once this lands; NOT live-taught to strangers until a door is
// witnessed. Publishing a lesson outward is always a founder tap.

import { checkEntitlement, type Entitlement } from './entitlementGate.js';

export const TEACH_LANE_VERSION = 'fcr/teach-lane@v1' as const;

export type TeachStage = 'plan' | 'explain' | 'practice' | 'check';

export interface TeachStep {
  stage: TeachStage;
  /** Existing owner that executes this stage. */
  owner: 'founder-control-room' | 'chief-ai-machine' | 'StoryEngine';
  instruction: string;
  /** Outward/publishing steps need the founder tap; learning steps do not. */
  founderTap: boolean;
}

export interface LessonPlan {
  version: typeof TEACH_LANE_VERSION;
  topic: string;
  learnerLevel: 'beginner' | 'intermediate' | 'advanced';
  state: 'exists';
  steps: TeachStep[];
  publish: { action: 'founder_tap'; honest: string };
}

const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;

/** Build a lesson plan. Deterministic scaffold; content generation routes
 *  to the owning lanes at run time — this never fakes taught content. */
export function planLesson(topic: string, learnerLevel: LessonPlan['learnerLevel'] = 'beginner', entitlement?: Entitlement | null, at = new Date().toISOString()): LessonPlan {
  const gate = checkEntitlement(entitlement, at);
  if (!gate.allowed) throw new Error(`entitlement_denied: ${gate.reason}`);
  const clean = topic.trim();
  if (!clean) throw new Error('topic required');
  if (!LEVELS.includes(learnerLevel)) throw new Error(`unknown level: ${learnerLevel}`);
  return {
    version: TEACH_LANE_VERSION,
    topic: clean,
    learnerLevel,
    state: 'exists',
    steps: [
      { stage: 'plan', owner: 'founder-control-room', founderTap: false,
        instruction: `Plan lane: break "${clean}" into ${learnerLevel} objectives with proof of done per objective.` },
      { stage: 'explain', owner: 'founder-control-room', founderTap: false,
        instruction: `Explain lane: teach each objective plain-words first, evidence/receipts attached, no invented claims.` },
      { stage: 'practice', owner: 'chief-ai-machine', founderTap: false,
        instruction: 'Chief tutoring dialogue for guided practice; StoryEngine narrative practice when story form fits.' },
      { stage: 'check', owner: 'founder-control-room', founderTap: false,
        instruction: 'Check understanding with scored questions; below threshold loops back to explain, never advances on a fake pass.' },
    ],
    publish: { action: 'founder_tap', honest: 'Lesson exists as a plan; publishing/posting it outward waits for the founder tap.' },
  };
}

export interface CheckResult {
  score: number; // 0..1
  passed: boolean;
  next: 'advance' | 're-explain';
}

/** Score a check-understanding attempt. Exact-match per answer key. */
export function checkUnderstanding(
  answers: readonly string[],
  answerKey: readonly string[],
  passThreshold = 0.8,
): CheckResult {
  if (!answerKey.length) throw new Error('answer key required');
  if (answers.length !== answerKey.length) throw new Error('answers must match answer key length');
  if (passThreshold <= 0 || passThreshold > 1) throw new Error('passThreshold must be in (0,1]');
  const norm = (s: string) => s.trim().toLowerCase();
  const correct = answers.filter((a, i) => norm(a) === norm(answerKey[i])).length;
  const score = correct / answerKey.length;
  const passed = score >= passThreshold;
  return { score, passed, next: passed ? 'advance' : 're-explain' };
}
