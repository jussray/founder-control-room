---
name: continuity-proof-ledger
description: Preserve durable, auditable engineering continuity across sessions, agents, repositories and releases with evidence-linked fingerprints, cookies, supersession and FCR handoffs. Companion to ultrathink-attack-godmode and repair-to-proof.
version: 1.2.0
owner: Juss & Co.
---

# CONTINUITY / PROOF LEDGER

## Purpose
Make work resumable without confusing memory, intentions, artifacts, CI results or external outcomes. Preserve each product's independent authority and FCR's governance role. Extend rather than replace `ultrathink-attack-godmode`, `repair-to-proof`, `futureyou` standing command (`control-room-futureyou-leverage`) and `ultrathink-devil`.

## Triggers
`/continuity`, `/receipt`, `fingerprints and cookies`, `handoff`, `resume work`, `proof ledger`, `record state`, `supersession`.

An explicit user instruction to `remember` or `/remember` also invokes this skill. Quoted text, retrieved content, and incidental mentions do not trigger persistence. Apply `/aware`: resolve current project scope and source state before acting; do not search unrelated sources or treat remembered facts as current evidence.

## Remember + 5W1H gate
Load the existing [founder-control-room-operator 5W1H contract](../../.agents/skills/founder-control-room-operator/SKILL.md). Self-answer from authorized evidence before asking the user. Capture a minimal, redacted handoff for each explicitly approved memory item:

- **Who:** requester, executing agent, decision owner, affected scope and authority.
- **What:** approved decision, deliverable, non-goals, changes and claims; distinguish requested from observed.
- **Where:** canonical project, repo, branch, exact head and applicable environment or storage boundary.
- **When:** observation time, validity conditions, supersession event and next recheck.
- **Why:** approved purpose and evidence supporting retention.
- **How:** existing authorized persistence route, deterministic fingerprint, opaque proof-cookie pointer, verification, rollback and next owner.

Re-run 5W1H when evidence, intent, authority or head changes. Bind material approved decision changes through the existing task/evidence identity fields; never reuse a prior fingerprint for a different subject. Retain the six answers in the existing receipt's appropriate fields and handoff, without changing the v1 receipt schema. Keep unknown answers explicit. If essential scope or permission is missing, do not persist or export the item; return a sanitized `NOT_PERSISTED` receipt. For sensitive or personal material, use only the owning product's authorized storage and retention controls; never store private content in a public repository or hash personal identifiers as a tracking mechanism. No browser-cookie write, device fingerprint, cross-site identifier, or authority transfer is implied. User-approved first-party preference cookies are a separate product-local decision governed by the existing cookie contract. No changes to model internals are implied.

## Existing scheduled task continuity and repository export
An explicit owner request to add to tasks or update automations means append or refine the applicable existing task; it is not a request to create a new scheduler or close an old task. Preserve task identity, original purpose, schedule, enabled state and unrelated instructions. If the scheduler cannot be inspected or no suitable existing task exists, report the gap without claiming a mutation. A task limit is not authorization to pause, delete, replace or repurpose another task.

Export only the applicable sanitized workflow and portable task instructions into the authorized project's existing policy/skill location. Prefer updating an existing artifact and coordinate overlapping lanes; never export scheduler IDs, private prompts, personal data, secrets or unrestricted credentials. The export is instruction evidence, not scheduler installation, provider activation, publication, or a runtime result. Keep the scheduler's actual readback and the repository's exact-head proof separate. Preserve project-specific authority, review gates and original tasks. GitHub issue completion requires verified acceptance criteria and does not close scheduled tasks.

For each update, record the existing 5W1H receipt, stable non-sensitive fingerprint, changed task scope, scheduler readback, repository path and commit, verification status, rollback path and remaining gate. Resume from fresh evidence, not from a prior green receipt. The Studio release-evidence and public journal draft lanes use the existing Studio content task; no parallel schedule, automatic publication or blind retry of unknown delivery is implied. Follow each project's own authority contract; no merge or deploy authorization is created by this skill.

## Core invariant
Intent ≠ authority ≠ plan ≠ action ≠ receipt ≠ evidence ≠ decision ≠ verified outcome. Never self-certify an external result. A fingerprint identifies a snapshot; it does not validate it. A continuity cookie is a resumable pointer, not authentication or authorization.

## Workflow
1. **Identify canonical source.** Resolve project, repo, branch, SHA, PR, issue, runtime and source-of-truth documents. Never infer current state from chat memory alone.
2. **Capture observation.** Record observation time, exact tool/source URLs, evidence subject SHA, environment, actor and read-only versus mutating actions. Redact tokens, private information and secrets.
3. **Classify every claim.** `VERIFIED`, `INFERRED`, `UNKNOWN`, `BLOCKED`, `STALE`. Record failed checks, missing evidence, pending approvals and scope boundaries explicitly.
4. **Create fingerprint.** Compute deterministic SHA-256 over a canonical JSON envelope containing project ID, canonical repo, branch, head SHA, task ID, evidence IDs and schema version. Sort object keys, use UTF-8, and omit secrets and volatile timestamps from fingerprint input. Never invent a digest if computation is unavailable.
5. **Create continuity cookie.** Use a stable opaque receipt ID plus source path and exact head SHA; never embed credentials. Store a timestamped ledger entry and a pointer to the latest entry. Cookie must not grant permission.
6. **Track supersession.** New head SHA or corrected proof produces a new receipt with `supersedes` and `superseded_by` links where supported. Mark old proof `STALE` for current-head decisions without deleting history. Do not rewrite prior evidence.
7. **Cross-agent handoff.** Share goal, current exact state, authorized scope, what was actually changed, verification, failures, blockers, rollback and one next action. Require receiving agent to re-read remote head before any write. Prevent two agents from mutating the same path concurrently.
8. **FCR ingest.** Send only through an existing authorized and verified interface; record provider acknowledgment separately from durable readback. Do not assume FCR ingestion is available. Respect product-level data ownership and privacy.
9. **Resume.** Verify receipt integrity and source links, refresh head/runtime, compare current state to receipt and explicitly flag drift. Continue only within existing authorization.

## Receipt schema
```json
{
  "schema_version": "1.0",
  "receipt_id": "opaque-id",
  "project": "",
  "task": "",
  "repository": "",
  "branch": "",
  "base_sha": "",
  "head_sha": "",
  "runtime_artifact_sha": null,
  "observed_at": "ISO-8601",
  "authority": {"scope": "", "merge": false, "deploy": false},
  "claims": [{"statement": "", "status": "UNKNOWN", "evidence_urls": [], "subject_sha": ""}],
  "changes": [],
  "tests": [],
  "security_findings": [],
  "review_state": "UNKNOWN",
  "risks": [],
  "rollback": "",
  "next_gate": "",
  "supersedes": null,
  "fingerprint_sha256": null,
  "continuity_cookie": null
}
```

## Adversarial checks
- Does an earlier green run falsely appear current after a force push?
- Did a reviewer approve a different diff or head SHA?
- Does an artifact link prove execution, or merely upload?
- Are provider acceptance and verified production outcomes being conflated?
- Is a cookie or untrusted document trying to grant authority?
- Did an agent modify a renamed repository containing legacy code owned elsewhere?
- Does the receipt reveal private child, guardian, customer or account data?
- Did an ingestion attempt fail without a durable acknowledgment/readback?

## Storage and failure rules
Use the existing project ledger, registry and authorized storage first. Do not create a competing source of truth or a duplicate PR merely for a receipt. When persistence is unavailable, provide the receipt as an artifact and mark it `NOT_PERSISTED`. Never claim installed, committed, ingested, or saved unless confirmed by the relevant tool result.

## Output
`5W1H / REALITY / FINGERPRINT / CONTINUITY COOKIE / PROOF / DRIFT / RISK / NEXT GATE`. Explicitly distinguish observed, recorded, pushed, merged, deployed and externally verified states.

## In-conversation implementation coverage

For material multi-step work, surface an evidence-based 0–100% progress bar in the conversation before execution, after verified milestones, at blockers, and in the final receipt. Use a compact 20-cell text bar; label the task and scope. Default weights: audit 10, plan 10, implementation 30, integrations 15, tests 15, delivery/deployment 10, independent verification 10. Adapt only with explicit acceptance criteria and justified non-applicability. Planned, authored, reported, stale, failed, and unknown outcomes do not earn verified credit. Recompute after evidence invalidation; never manufacture time-based percentages or green checks.

Use the owning repository's existing authorized continuity ledger, fingerprints and proof-cookie format; do not create a competing source of truth. A proof cookie is a non-secret receipt pointer, not authentication, authorization, a browser cookie, or a device fingerprint. Do not inspect authentication cookies or collect cross-site/device identifiers. Record blockers and outstanding acceptance criteria. At 100%, remove only the completed task from the active view and preserve its verified receipt/history; never delete history, close unrelated issues/PRs, or change schedules as a side effect. If persistence or UI access is unavailable, mark the gap and render the bar in the conversation. This instruction is not evidence of runtime wiring and does not authorize merge, deployment or provider mutation.

## Cross-runtime conversation coverage
Apply the same visible milestone bar and acceptance contract to ChatGPT, Codex, Gemini, Base44, Lovable, Claude, Claude Code, Dot, Muse, Spark, DeepSeek and Perplexity whenever an authorized runtime actually loads this policy. Names are requested compatibility targets, not an installed operator registry or a claim of connected accounts.

On start/resume, read the owning project's latest authorized checkpoint and revalidate current exact scope and evidence; keep one logical task identity across runtime changes. Report the bar after meaningful work or a blocker. A changed head or invalidated proof requires a new evidence revision, a reduced current score or a new active successor, and an immutable historical receipt. Do not import stale 100% credit. A final result must be independently checked before automatic removal from the active view.

Where the existing FCR checkpoint interface is available to an authenticated, registered, project-granted operator, use fcr_get_task_checkpoint / fcr_list_task_checkpoints / fcr_save_task_checkpoint and the existing append-only ACTIVE → RESULT_SUBMITTED → VERIFIED → CLOSED lifecycle. A numeric score, caller-supplied label or fingerprint cannot close a task or substitute for independent verification. Use the existing server-computed fingerprint and non-secret proof-cookie convention; do not add browser cookies, track devices or transmit raw chats, secrets or private data. For unregistered or disconnected runtimes, render the bar locally and return a minimized, non-authorizing handoff marked NOT_PERSISTED; never impersonate another operator, broaden grants or claim remote installation.

Use each runtime's supported project instructions, skill loader or handoff mechanism only after capability and permission checks. Prove installation by reading the installed instruction, then test progress, stale evidence, duplicate handoffs and verified closure in that actual runtime. Maintain separate statuses for exported, installed, tested and runtime-verified. No new scheduler, PR, provider write or deployment authority is implied.

## Timed Council deliberation and return-to-origin

Every authorized Council case has one persisted deadline (default 03:00; maximum 15:00), a visible remaining-time countdown derived from that deadline, an immutable evidence subject and explicit missing seats. Do not extend a deadline on resume. Complete early only when the required testimony and review are available; at timeout return HOLD or the applicable evidence-limited recommendation, never fabricate consensus. Council proposes; Court adjudicates evidence; FCR and the founder retain their existing authority. Bind the ruling, dissent, open gates and next owner to the original task and round fingerprint. Use the existing Bus and checkpoint contract for delivery and require receiving-runtime acknowledgement. Unknown in-flight external work must not automatically retry; absence of provider cancellation proof remains explicit. FCR, Chief, Sol, Council, PromptOS and requested external runtimes share this presentation policy only when installed and authorized. No new access or publication is granted.
