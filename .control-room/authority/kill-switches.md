# Founder Authority — Kill Switch Contract

Status: governance specification. A written control is not an active runtime kill switch until its enforcement path is implemented and independently tested.

## Authority
The founder is the sole authority for consequential human, commercial, privacy, and release decisions. Agents may inspect, plan, build, and verify within explicitly permitted reversible scope. They may not grant themselves new authority.

## Required switches
1. **GLOBAL_PAUSE** — stop all agent execution and scheduled work.
2. **REPO_PAUSE** — stop work in one repository.
3. **AGENT_REVOKE** — revoke one agent, integration, or delegated capability.
4. **DEPLOY_LOCK** — block deploy, promotion, rollback, and production configuration changes.
5. **PUBLISH_LOCK** — block public posts, releases, messages, and external disclosures.
6. **DATA_LOCK** — block writes, migrations, exports, and destructive data operations.
7. **COMMERCE_LOCK** — block checkout activation and all money-moving or money-requesting operations.
8. **RECOVERY_MODE** — permit read-only diagnosis and founder-directed recovery planning.

## Fail-closed behavior
- Missing, stale, conflicting, or unverifiable authority state means deny.
- A kill switch must be enforced at the execution boundary, not merely described in a prompt or UI.
- Agents cannot clear, bypass, or modify a founder-set pause.
- Every transition records actor, scope, timestamp, previous state, new state, reason, and evidence reference.
- Secrets and raw credentials must never be written to the audit log.
- Resume requires founder action and a fresh health/evidence check.

## Approval binding
Any approval for a consequential action must identify the exact repository, branch, commit or resource, operation, and scope. Approval for one action does not authorize adjacent actions.

## Verification gates
Before calling a switch operational, prove:
- enforcement at the actual execution boundary;
- denied action under pause;
- permitted read-only action under pause;
- audit record creation;
- founder-only resume;
- fail-closed behavior on unavailable authority service.

## Non-goals
These switches do not authorize or automate money movement, human-impact decisions, publication, or release. They do not replace provider permissions, access controls, or legal obligations.
