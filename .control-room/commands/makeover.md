# /makeover — Existing-Asset Product Upgrade

Purpose: make the product clearer, more coherent, more accessible, and more credible using the assets already in this repository.

## Route
1. INVENTORY: inspect existing pages, routes, components, design tokens, content, images, product data, workflows, and tests.
2. PRESERVE: identify the canonical source and keep working assets, history, and unrelated changes intact.
3. DIAGNOSE: map broken, missing, inconsistent, inaccessible, or misleading journeys to exact files and evidence.
4. DESIGN: define the smallest coherent upgrade using existing brand language and reusable components.
5. BUILD: implement only authorized, reversible changes on an isolated branch. No duplicate app, design system, or storefront.
6. VERIFY: run focused checks, then Playwright for real user-facing journeys. Inspect screenshots/traces and report failures honestly.
7. HANDOFF: provide exact changed paths, commit, proof, risks, rollback, and founder decision gates.

## Required output
- Current user journey and canonical source.
- Existing assets reused and gaps identified.
- Before/after behavior described without invented claims.
- Accessibility, responsive, error, loading, and empty states covered.
- VERIFIED / INFERRED / UNKNOWN / BLOCKED / STALE status.
- Exact-head proof and rollback path.

## Hard boundaries
No autonomous payment, billing, purchase, subscription, refund, payout, secret handling, public publishing, deployment, merge, DNS, destructive operation, or live-data mutation. No agent may override founder authority or kill switches. A visual mockup is not proof of a working product.
