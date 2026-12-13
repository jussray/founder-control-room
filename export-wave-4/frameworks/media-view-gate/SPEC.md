# Media View Gate — Contract

Standing law, Ray's order 2026-12-02: "Implementation of the needed media tools to view accordingly too in each pipeline that need it — end to end integrations frameworks prompts agents and skills."

## The rule

No media ships, posts, or is reported as ready from any pipeline until the producing agent has actually VIEWED the exact final file and checked it. "Media" means every image, video, reel, story, thumbnail, cover, and product shot a pipeline produces or publishes.

What counts as a view:

- **Images:** read the final file itself (the exact file that will be posted, in the exact form it will be posted — after any framing, cropping, grade, or export step), not a source, a draft, or a sibling asset.
- **Video:** view sampled frames of the final exported file as stills — frame 1, a middle frame, and the end frame at minimum — plus any frame the caption or hook depends on. The final export is what gets viewed, never the project timeline or a pre-export render.

What the view checks, every asset, every time:

1. **Brand canon** for that surface — the asset matches the established look of its lane (palette, typography, frame treatment, brand presence). Standing canon examples: Truth Weaver near-black + thin gold line (never navy, never a braided/rope frame); JBH product photos post exactly as pulled from the store CDN — no grade, no frame, no bands, no blur-fill; Juss&Co sunset-lotus world (deep violet + gold + Didone serif).
2. **Reference/blueprint fidelity** — when a reference or blueprint image exists, compare element by element: layout, position, copy, type, icons, button styles. "In the spirit of" is a fail.
3. **Framing truth** — the media and its caption describe the product or process as it actually works. No sold-product framing for products that are not for sale (Truth Weaver products carry IN DEVELOPMENT · NOT FOR SALE framing until Ray rules otherwise); no feature, step, or result shown that the real product does not do; app posts show the real process in the app; game posts show people actually playing (illustration in the game's own style if no photo exists, never presented as a photograph).
4. **Rendered text** — every word rendered inside the media is legible, spelled correctly, and says what it was supposed to say. Garbled, clipped, or wrong text is a fail even when the rest of the image is fine.

## On fail

- Do not post. Do not report ready.
- Fix or regenerate ONCE, then re-view the new final file.
- If it is still off after that one fix, stop and report to Ray with the viewed evidence (what was viewed, what failed, the asset itself or its frames) — never ship an unviewed or known-off asset silently, and never loop regenerating.

## Devil clauses — what is NOT a view

- A file existing is not a view.
- A render or export succeeding is not a view.
- Dimensions, format, file size, or other metadata matching expectations is not a view.
- A hash match against a previously approved file is not a view of this run's asset (it proves identity of bytes, not that the bytes are right — and a wrong asset approved once stays wrong).
- One frame of a video is not the video.
- Viewing a different size, crop, or export of the same asset is not viewing the asset that ships.
- The run's report must name, per asset, what was viewed and what was checked. A report that says "media ready" without naming the view does not satisfy the gate.

## Cost discipline

- View the final file once per asset per run. One re-view after a fix. No more.
- The gate is a checkpoint, not a review board: check the four items above, pass or fail, move.

## Scope — every pipeline that produces or publishes media

- FB/IG posting lanes and the rotation renewer (`truthweaver-hourly-posts`, `tw-law-of-the-day`, `jussco-fb-posts`, `fb-rotation-renewer`, and any successor lane)
- Creator-targets stories (`jussco-creator-targets`)
- Demo videos for every project
- Build-win posts
- Product shots and Marketplace/social product media
- StoryEngine visuals (covers, images, video)
- Site builds carrying visual assets

Where a pipeline's own rules are stricter (e.g. JBH verbatim-photo law, the visual set verification skill's set-level checks), the stricter rule governs; this gate is the floor, not the ceiling. Set-level checks under the visual-set-verification skill still apply on top of the per-asset view this gate requires.
