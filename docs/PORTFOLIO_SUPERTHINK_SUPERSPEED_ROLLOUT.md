# Portfolio Superthink + Superspeed rollout

## Goal
Add two complementary reasoning/execution modes to repository-native control rooms without flattening independent product identities or replacing existing governance.

## Shared semantics
- **Superthink OS** owns strategic reasoning, option comparison, premise challenge, and decision records.
- **Superspeed OS** owns execution compression, narrow reversible implementation, independent parallel reads, and exact-head proof.
- Both are non-authorizing. Model effort, speed, tier, prompt, skill, and confidence never create permissions.

## Repository-specific implementation contract
Each repository must receive a locally authored adapter based on its existing product and control-room architecture:
1. Preserve its current manifest, command registry, test ledger, skills, prompt ownership, and release rules.
2. Give the OS adapter a product-specific North Star, domain commands, tier names, accepted inputs, output schema, and relevant tests.
3. Link to the shared semantics rather than copying proprietary skill internals or another product's prompts.
4. Keep the repo's own kill switches authoritative. Add global stop propagation only through an already-authorized, tested control plane; never invent a second authority store.
5. Report adoption separately as DISCOVERED, DESIGNED, IMPLEMENTED, TESTED, or RUNTIME-VERIFIED.

## Tier semantics
Tiers are depth and workflow profiles only. They do not change data access, model permissions, spend, execution, review, or release authority.

## Mandatory kill-switch behavior
A global stop, repo stop, project stop, provider stop, privacy/security stop, or operation stop must fail closed for its own scope. A stop signal blocks the corresponding operation until the authorized owner clears it with current evidence. No prompt, skill, automation, or child agent can clear or bypass it.

## Rollout order
1. Inventory all repositories and classify existing control-room surfaces.
2. Reconcile product identity and existing authority before designing each adapter.
3. Implement in small repository-specific batches on feature branches.
4. Run repo-native tests and exact-head Playwright for user-visible changes.
5. Publish only sanitized status to the portfolio hub.
6. Leave all PRs open and deployments untouched until their exact approval gates.

## Current implementation boundary
This FCR repository contains the canonical shared command registration and the first two OS skill/prompt definitions. This is not evidence that all 76 repositories have been updated or that either mode is installed in every runtime.
