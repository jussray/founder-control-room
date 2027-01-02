# Juss Beautiful Hair — Archived Storefront Makeover Plan

Status: PREPARED / BLOCKED. The source repository `jussray/Juss-beautiful-hair-` is archived. No files in that repository can be changed until its owner unarchives it. This plan does not change repository state or authorize checkout activation.

## Founder outcome
Turn the existing Juss Beautiful Hair storefront into a polished, presentation-ready merchandise shop using the existing React/Vite/Tailwind foundation and existing page/component assets. Preserve the repository's history and avoid creating a second storefront.

## Existing source assets to preserve
The previously inspected README describes an existing storefront foundation with:
- React, Vite, and Tailwind.
- Home, Shop, Product, Cart, Checkout, and Confirmation screens.
- About, FAQ, Contact, Shipping, Returns, Privacy, and Terms content.
- A Supabase authentication foundation.
- A contact/reservation-style checkout path rather than verified on-site payment processing.

These are README-level facts. Actual source files, component quality, product assets, route wiring, data models, and current dependencies must be re-inspected after unarchive before implementation.

## Target experience
1. **Home:** clear brand story, strong hero, featured merchandise, category discovery, and visible trust information.
2. **Shop:** real catalog sourced from the existing data model where possible; clear category and availability states.
3. **Product:** existing product imagery and copy, options/variants where supported, care details, shipping/returns links.
4. **Cart:** reliable quantity and removal behavior, empty/loading/error states, and transparent totals where data is known.
5. **Checkout:** preserve the current safe contact/reservation path until an approved payment architecture is independently verified. No live charge path is part of this makeover.
6. **Support pages:** retain and refine About, FAQ, Contact, Shipping, Returns, Privacy, and Terms.
7. **Presentation mode:** a coherent demo journey with clearly labeled sample catalog data if live inventory is not verified.

## Build sequence after unarchive
- Inspect repository HEAD, branches, working workflows, package scripts, routes, components, assets, Supabase schema references, and existing tests.
- Identify the canonical storefront and ensure this repo does not conflict with the active `jussbeautifulhair-site` repository.
- Map every existing screen to its current source file; reuse and improve before adding anything.
- Repair missing routes and states, including the README-noted admin-route gap only if confirmed in source and authorized for this public storefront.
- Improve responsive layout, accessibility, image handling, loading/empty/error states, navigation, product discovery, and visual consistency.
- Use synthetic products/orders for a presentation demo unless live catalog/inventory is verified and approved for display.
- Run focused typecheck/lint/tests, then Playwright across home → shop → product → cart → checkout/contact. Inspect screenshots and traces.
- Prepare a presentation brief that distinguishes built screens, simulated data, connected services, and unverified production capabilities.

## Founder authority and kill switches
GLOBAL_PAUSE, REPO_PAUSE, AGENT_REVOKE, DEPLOY_LOCK, PUBLISH_LOCK, DATA_LOCK, and COMMERCE_LOCK must fail closed. No agent may move money, activate billing, create purchases, issue refunds, alter payouts, expose secrets, publish, deploy, merge, alter DNS, or mutate live data. Checkout/payment activation is a separate founder decision and is not authorized here.

## Acceptance evidence
- Source branch and exact HEAD recorded.
- Every changed screen mapped to exact source paths.
- No duplicate storefront authority.
- Responsive and accessibility checks recorded.
- Playwright journey evidence with screenshots/traces.
- Clear distinction between synthetic demo and live commerce.
- Rollback path and founder review gate.

## Rollback
Keep changes on an isolated branch. Revert only the focused makeover commits. Preserve all pre-existing history and production configuration.

## Next gate
Owner unarchives `jussray/Juss-beautiful-hair-`. Until then, implementation is blocked; continue using existing canonical storefront assets and avoid duplicate work.

## OpenAI presentation packet

The presentation must show the existing product being improved, not imply a finished production store before the archive is restored and the real journey is tested.

### Suggested 6-slide narrative
1. **Brand and customer problem:** introduce Juss Beautiful Hair and the customer need the existing store is designed to serve. Use owner-approved brand assets only.
2. **Existing foundation:** show the actual React/Vite/Tailwind structure and the existing Home, Shop, Product, Cart, Checkout, Confirmation, and support-page journey. Label this as source-foundation evidence.
3. **Experience upgrade:** demonstrate the planned premium home, discoverable catalog, clear product details, reliable cart states, and mobile navigation using the repository's own assets.
4. **Trust and governance:** show shipping/returns/privacy content, explicit availability, the safe contact/reservation checkout boundary, and founder-controlled release gates.
5. **Proof, not promises:** show Playwright screenshots/traces, exact commit, accessibility/responsive results, and a clear separation between synthetic demo data and live inventory.
6. **Roadmap and ask:** explain what is ready, what remains blocked by archive status, and what owner decision is required next.

### Demonstration script after unarchive
- Open the storefront home and identify the existing assets reused.
- Navigate to Shop and select a real, owner-approved catalog item or clearly labeled synthetic demo item.
- Open the product page and inspect the information hierarchy and support links.
- Add/remove an item in the cart and demonstrate empty/error/loading states.
- Continue to the existing contact/reservation checkout path; do not simulate a successful payment.
- Show the responsive mobile journey and the Playwright trace.
- Close with the release checklist and exact unresolved approval gates.

### Claims to avoid
Do not claim a live payment gateway, real inventory, fulfilled orders, active production deployment, verified customer metrics, official OpenAI partnership, or production-ready checkout unless separate current evidence proves each claim. A presentation to OpenAI is not an endorsement or partnership claim.
