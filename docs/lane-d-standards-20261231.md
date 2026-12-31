# Lane D standards — 2026-12-31

Code: `src/control-room/deployReceiptStandards.ts` (+ tests). Pure verdicts; no
network, switch, payment, or publishing side effects.

- **Deploy stranded sentinel:** live `/version` SHA vs main SHA. Mismatch =
  STRANDED, alert, no "deployed" claim. Witnessed 2026-12-31: live
  `7faf9684` vs main `43e233d3`. Promotion/deploy itself stays on the
  existing deploy path; this guard makes stranding impossible to miss or
  misreport (never-fail-twice recurrence guard).
- **Evidence 404:** `GET /api/public-evidence` contract validator
  (200 + service/gitSha/generatedAt/receipts[]). Live jussco endpoint was
  404/0B on 2026-12-31; serving it needs the `jussco-production`
  environment approval (founder tap) — not bypassed here.
- **Support-bot crisis:** live guide still routes only
  suicide/kill-myself/self-harm/end-my-life/want-to-die to 988; the widened
  crisis-intent carrier (crisis/hurt-myself/emergency-help, guard 6/6) is
  staged for `jussray/jussray`, which sat at the 10-open-PR WIP limit, so it
  was staged and named, not force-created.
- **Social/news/gossip:** same standards for her, projects, and works.
  Drafts sync to verified receipts only; publish requires VERIFIED status,
  live witness, single money door, viewed media, and an exact-hash founder
  tap. No post without tap.
- **Exclusive graphics pilot:** one pilot per genre (cinema-people,
  editorial-news, gossip-readable, product-hero, game-world, luxury-hair),
  founder eye before batch, original worlds, per-product faces
  (mermaid-lake = jussco only), readable over glass, truly animated video.
- **Entitlement / take-back:** kill switch is external-only. Founder and
  publishers are exempt; crisis paths are never gated; unpaid external use
  fails closed and routes through the $1 intro / paid door.
