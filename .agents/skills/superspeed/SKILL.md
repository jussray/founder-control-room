---
name: superspeed
description: Public command registration for bounded execution planning and verification. Detailed operating methods remain in the private founder-controlled profile.
version: 1.0.0
status: active
scope: founder-control-room
owner: Juss
---

# SUPERSPEED

**Command:** `/superspeed [goal]`

This public file registers the command name and its non-authorizing boundary only.

- Purpose: request a concise status, dependency, and verification plan for the stated goal.
- Execution: `executionAllowed: false`.
- Private profile: detailed tiers, frameworks, prompts, parallel-work rules, and project-specific methods are maintained outside this public repository.
- Fallback: if an authorized private profile is unavailable, remain read-only and report that the profile is unavailable.
- Authority: speed never bypasses required checks, independent review, founder approvals, or product-local safeguards.
- Evidence: queued, skipped, cancelled, stale, mocked, or incomplete checks are not passes.
- Stop: founder STOP/revocation takes precedence and cannot be reset by an agent.

## Definition of done

The public command is discoverable, non-authorizing, and does not expose private prompts, proprietary methods, or execution credentials.
