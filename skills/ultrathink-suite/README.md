# ULTRATHINK / ATTACK / GODMODE skill suite

This directory index adds four **companion skills** to Founder Control Room. It does not replace the existing Juss Founder OS, `juss-flow-launch-loop`, `devil`, TypeScript audit skills, or founder merge authority.

| Skill | Responsibility |
| --- | --- |
| [ultrathink-attack-godmode](../ultrathink-attack-godmode/SKILL.md) | Observe, attack assumptions, implement minimal authorized repairs, test |
| [repair-to-proof](../repair-to-proof/SKILL.md) | Exact-head CI/security review, proof matrix, release gate |
| [continuity-proof-ledger](../continuity-proof-ledger/SKILL.md) | Durable provenance, fingerprints, cookies, supersession and cross-agent handoffs |
| [urlfix](../urlfix/SKILL.md) | URL → browser test → issue ledger → authoritative root-cause repair → same-path proof |
| [superthink](../../.agents/skills/superthink/SKILL.md) | Strategic option expansion, differentiation, and adversarial decision selection |
| [superspeed](../../.agents/skills/superspeed/SKILL.md) | Parallel bounded execution, focused repair, and exact-head verification |
| [makeover](../../.agents/skills/makeover/SKILL.md) | Project-specific modernization of existing product UX, code, assets, and journeys |

## Routing
- `/ultrathink` in Claude Code → **canonical `.claude/skills/ultrathink/SKILL.md`**, then canonical ULTRATHINK/DEVIL and `/goalfix` on authorized repair; a distinct companion may be used only through explicit handoff.
- `/godmode`, `attack/godmode` → **ultrathink-attack-godmode**, then **repair-to-proof** for the verification boundary.
- `/goalfix`, `/fixfast`, `/repair-verify-merge` → **canonical `.ai/skills/goalfix/SKILL.md` first**. Invoke ULTRATHINK companions only through the canonical Goalfix workflow when its authority and scope require them; never register a second competing Goalfix handler.
- `/repair-to-proof`, `merge review`, `exact-head gate` → **repair-to-proof**.
- `/continuity`, `/receipt`, `fingerprints and cookies` → **continuity-proof-ledger**.
- `/urlfix <url>` or a bounded live-site repair request → **urlfix**, then **ultrathink-attack-godmode** + **goalfix** semantics for repair and **repair-to-proof** for release truth.
- Cross-agent work should use the ledger after every meaningful action and preserve independent project boundaries.

## New command routing
- `/superthink` → **superthink** for strategic intelligence; it never grants execution authority.
- `/superspeed` → **superspeed** for accelerated, bounded execution; it never skips checks or founder gates.
- Composed `/superthink/superspeed` runs strategy selection before execution planning and preserves one mutation owner per atomic change.

## Authority and precedence
Before running, read the repo's [AGENTS.md](../../AGENTS.md), [Juss Founder OS](../../.ai/skills/juss-founder-os/SKILL.md), [Juss Flow Launch Loop](../../.ai/skills/juss-flow-launch-loop/SKILL.md), and [Founder Merge Authority](../../docs/FOUNDER_MERGE_AUTHORITY.md). No skill invocation, user shorthand, green CI, or `mergeable=true` grants merge approval. Each merge needs fresh founder approval for exact repository, PR, base SHA and head SHA.

## Verification status
This index registers **source-level routing guidance**. It is not evidence that an agent runtime, skill registry, FCR database, or other projects have automatically loaded these files. Prove activation and handoffs separately before claiming runtime integration.

## Paired repair contract

The existing [ULTRATHINK / ATTACK / GODMODE companion](../ultrathink-attack-godmode/SKILL.md#mandatory-paired-reasoning-and-hostile-pr-gate) requires 5W1H, evidence-based 80/20 selection, paired Red Team/Devil, L99, OODA, Bill Gates, Elon Musk and Lindy passes. Drafts and open PRs remain untrusted until exact-head checks, Playwright for user-facing browser-path repairs and required independent review pass. The skill verifier checks this source contract; it does not prove runtime adoption, execution or release authority.
