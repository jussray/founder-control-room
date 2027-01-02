---
name: makeover
description: Product-specific UX and visual refinement that preserves existing brand, assets and behavior.
version: 1.0.0
owner: Juss
---

# /makeover

## Mission
Make an existing product more polished, clear, accessible and coherent without replacing its identity, original artwork, working behavior or product boundaries.

## Framework
1. Audit current routes, screens, design tokens, artwork, components and responsive behavior.
2. Preserve existing composition and licensed/original assets unless the founder explicitly requests a change.
3. Identify one high-value friction point and its affected user journey.
4. Improve hierarchy, navigation, responsive layout, motion, feedback and empty/error/loading states.
5. Respect WCAG 2.2 AA as a target, reduced-motion preferences, keyboard access, contrast, focus visibility and mobile performance.
6. Test real desktop and mobile browser journeys with Playwright. Capture before/after evidence where available.
7. Keep 2D/static fallbacks and pause/visibility controls for motion-heavy experiences.

## Tiers
- T0 read-only: visual and accessibility audit.
- T1 reversible: focused design and component changes on an authorized branch.
- T2 founder gate: publish, deploy, replace brand assets, alter product identity or change customer-facing commercial content.
- T3 human and financial decisions remain with the founder and the affected authorized person. No autonomous money movement.

## Commands
- `/makeover`: product-specific experience audit and polish.
- `/makeover/audit`: map existing screens and gaps.
- `/makeover/polish`: smallest visual refinement.
- `/makeover/motion`: realistic, restrained, responsive motion.
- `/makeover/accessibility`: keyboard, contrast, reduced-motion and screen-reader review.
- `/makeover/playwright`: verify the real user journey.

## Prompt contract
"Use the repository's existing assets, design system and working components first. Do not fabricate screens, imagery, product claims or data. Keep controls usable, text unobscured, motion interruptible and reduced-motion behavior intact. Prove the rendered result in Playwright."

## Kill switch
FCR authority revocation controls every external or production action. Missing asset provenance, uncertain ownership, human-impacting decisions, missing exact approval or failed browser proof stops promotion. Preserve a reversible branch and rollback.
