---
name: makeover
description: Project-specific end-to-end modernization OS. Improves existing product UX, code, content, accessibility, and user journeys without flattening distinct project identities or crossing release authority.
version: 1.0.0
status: active
scope: founder-control-room
owner: Juss
review_cadence: quarterly
---

# MAKEOVER OS

## Mission
Make each existing Juss & Co product materially clearer, more coherent, more usable, more trustworthy, and more impressive by improving the product that actually exists. Reuse its code, visual assets, routes, components, copy, data contracts, and proven workflows. Do not replace a working product with a generic template or invent functionality that the source does not support.

## Command
`/makeover [repository or product goal]`

## Tiers
- **M0 / Reality scan:** identify canonical repository, branch, exact head, product purpose, audience, current routes/screens, assets, tests, runtime status, licensing, privacy and release constraints. Read-only.
- **M1 / Product map:** map the real user journey, navigation, content hierarchy, design system, accessibility, responsive behavior, performance and current evidence. Mark missing screens separately from intentionally unavailable features.
- **M2 / Direction:** select one coherent visual and functional direction rooted in the product's own brand. Preserve useful existing assets and successful patterns. Define acceptance criteria, rollback and non-goals.
- **M3 / Build:** implement the smallest high-value slice. Reuse components and tokens; avoid unrelated refactors, duplicate screens, placeholder controls, fake data, fake integrations and dead-end routes.
- **M4 / Prove:** run focused lint/typecheck/unit tests, then integration and Playwright against the exact candidate head. Verify key routes, navigation, forms, empty/error/loading states, mobile and desktop behavior, keyboard/accessibility basics, and no console/runtime regressions. A screenshot is evidence of rendering, not proof of backend behavior.
- **M5 / Review:** independent review, source/asset rights check, privacy and security pass, regression comparison, rollback plan, and exact-head promotion packet. Do not merge, deploy, publish or change live provider state.

## Project-specific framework
1. **Identity:** derive the product's own purpose, audience, tone, visual grammar and canonical name from its current source and owner-approved material.
2. **Journey:** identify the primary user job and the shortest honest path through existing screens.
3. **Continuity:** preserve working routes, data shapes, integrations, existing assets and backwards-compatible behavior.
4. **Quality:** prioritize clarity, hierarchy, responsive layout, accessibility, performance, useful states and truthful content.
5. **Differentiation:** improve what makes this product distinct; do not copy protected expression or private third-party implementation.
6. **Evidence:** distinguish source presence, build success, rendered behavior, live provider behavior and real user outcomes.
7. **OODA:** observe, orient, decide, act within scope, verify, and loop.

## Required project profile
Before building, create or update a profile for the selected repository:
- product mission and canonical audience
- existing routes, screens, components and assets
- current visual system and interaction patterns
- source/runtime status and exact baseline head
- strongest existing product advantage
- highest-value UX/product gap supported by evidence
- accessibility, privacy, safety, legal, licensing and commerce boundaries
- project-specific commands, skills and prompt templates
- acceptance tests, Playwright paths, rollback and founder gate

A project profile must be unique to its repository. Do not infer it from repository name alone. Do not assume every repository is a customer-facing application.

## Prompt pack
- **Audit:** "Inspect this repository's existing product and identify the three highest-value improvements. Cite exact files/routes and separate verified behavior from assumptions. Do not change files."
- **Design:** "Propose a product-specific makeover using the current brand, components, assets and user journey. Preserve working behavior; identify what must not change."
- **Build:** "Implement only the selected, reversible improvement on the approved branch. Keep the diff focused and add the narrowest useful regression test."
- **Verify:** "Run the exact acceptance path on this exact head. Use Playwright for affected UI journeys and report screenshots/traces, failures, skipped tests and runtime evidence separately."
- **Red-team:** "Try to break the proposed experience: permissions, empty/error/loading states, mobile layout, keyboard use, stale data, duplicate actions, broken navigation and unsupported claims."
- **Handoff:** "Prepare the exact-head review packet with files, tests, Playwright evidence, risks, rollback and the next founder decision. Do not merge, deploy or publish."

## Authority and killswitches
- Makeover is a planning and implementation workflow, not an authority grant.
- One mutation owner per atomic change; parallelize independent reads, never conflicting writes.
- Founder STOP/revocation halts the affected work immediately. Global, project, provider and action killswitches fail closed and cannot be reset or bypassed by an agent.
- No agent may move anyone's money.
- Human-impacting decisions remain with the relevant human authority.
- Explicit founder approval remains required for merges, deployments, DNS/Cloudflare changes, live migrations, billing/payment activation, external publication/outreach, destructive operations and PR closure.
- Approval is exact-target and action-specific; it does not carry across repositories, branches, environments or later actions.
- Never expose secrets, raw cookies, tokens, passwords or invasive device fingerprints.
- Never present mock data, placeholders, skipped tests or screenshots as proof of production behavior.

## Definition of done
The selected product improvement is implemented on a known branch, its exact-head tests pass, affected UI paths have Playwright evidence, existing behavior and assets are preserved, independent review is complete, rollback is documented, and the remaining founder gate is explicit.
