# FCR Operator Relay Contract

Status: founder-approved bridge slice

## Purpose

Let a governed operator hand a bounded task to another governed peer operator through Founder Control Room so the founder does not have to copy/paste between ChatGPT/Codex, Claude/Claude Code, Gemini, Perplexity, DeepSeek, and Muse.

## Peer operator lane

Peer relay operators:

- `gemini`
- `codex`
- `claude-code`
- `perplexity`
- `deepseek`
- `muse`

Allowed relay capabilities:

- `research`
- `propose`
- `review`
- `implement`

A relay capability describes the requested work class. It is not mutation permission, spend permission, or a bypass around a stricter provider-cost policy. The current cost-control boundary may reject paid semantic `review` before provider dispatch; that blocker must remain explicit rather than being bypassed through the relay.

## DeepSeek dual-role boundary

`deepseek` is a governed peer relay operator subject to the same zero-authority relay ceiling as every other peer.

`deepseek-instructor` is a separate bounded instructor/adversary identity defined by `src/lib/agentInterop.ts` and `docs/DEEPSEEK_INSTRUCTOR_CONTRACT.md`. It is not a peer mutation operator and must never be silently substituted for `deepseek`.

The instructor lane may challenge, teach, synthesize, and extract portable patterns. Its output returns to FCR as proposal data and never becomes direct repository/provider/tool authority.

## Muse source and runtime boundary

`muse` is a governed peer, independent challenger, and cross-provider drift-analysis lane. The server adapter requires the configured Muse model and server-held `MODEL_API_KEY`. Neither registry membership nor the presence of source code or a binding name proves a real provider response. Live proof requires the actual Meta provider response identity (`provider:meta:<id>`) bound to the exact authenticated request and deployed head; unavailable, restricted, or cost-blocked requests remain blocked without substitution. See `.control-room/MUSE.md` for the non-authorizing operating contract.

## Relay authority

Every peer relay request carries this exact authority ceiling:

```json
{
  "externalWrite": false,
  "merge": false,
  "deploy": false,
  "publish": false,
  "providerMutation": false
}
```

The receiving operator can analyze or return proposed implementation content, but it cannot inherit mutation authority merely because another operator requested work.

## Continuity binding

Each relay request binds:

- source operator
- target operator
- capability
- goal
- bounded context summary
- optional source reference
- context fingerprint
- sensitivity
- creation and expiry time
- canonical request hash

Each relay response binds back to the exact relay id and request hash, reverses the operator direction, carries evidence references and unresolved items, requests no authority, and has its own canonical response hash.

A hash protects packet identity only when the canonical input and persisted expected hash are trusted. Authenticated transport/runtime identity must separately prove which configured operator/provider actually answered.

## Conflict handling

FCR does not select a winner merely because one operator answered first, sounded more confident, or produced a more fluent explanation.

When valid peer responses materially conflict, FCR must:

1. preserve each response independently with its operator identity, relay id, request hash, response hash, evidence references, unresolved items, and provider/runtime provenance;
2. expose the disagreement instead of synthesizing false consensus;
3. classify the governing outcome as `consensus`, `conflict`, `blocked`, or `invalid` at the council/adjudication layer without changing the underlying relay receipts;
4. prefer an objective discriminator such as tests, typecheck/lint, build output, Playwright, provider logs, security checks, or a bounded verification relay;
5. keep the conflict unresolved until the discriminator or founder decision is recorded with evidence.

A relay response is evidence, not authority. Disagreement never grants any peer permission to merge, deploy, publish, spend, or mutate a provider.

## Intended conversational behavior

When the founder says, for example, `tell Claude to build this`, `ask Gemini to attack the visual direction`, `tell Perplexity to research this`, `tell DeepSeek to attack this`, or `ask Muse to challenge the evidence`, the active operator should be able to create a relay request, have FCR dispatch it to the exact requested provider/operator runtime when available and policy permits that request, validate the response, and return it to the active conversation without founder copy/paste.

If the target operator runtime is unavailable, unauthenticated, or blocked by current provider-cost policy, FCR must return a precise blocked state. It must never silently substitute a different provider or a different role and claim that the requested operator answered.

## Restricted-context dispatch boundary (2026-10-13)

`src/lib/operatorRelayDispatch.ts` must enforce `relayMayDispatch` before selecting **any** provider, injected adapter, or custom operator handler. The shared gate rejects `restricted` relay packets and malformed authority, even with a hash-valid request. The HTTP route returns `403 relay_disclosure_denied` without passing protected context to the adapter.

Existing `public` and `internal` relay paths remain available subject to existing runtime and spend controls. Do **not** infer that `internal` payloads are universally safe: sensitivity is supplied by the caller, and a SHA256 request hash binds bytes, not owner consent, trusted data classification, signed NDA status, model training/retention obligations, or recipient-specific approval. Treat `CONFIDENTIAL` data as `restricted` until a separately authorized and verified release policy exists.

This is defense in depth, **not** complete NDA or confidentiality enforcement. Trusted classification, release approvals, provider terms, output/log handling, and cross-tenant boundaries remain independent verification gates. Read `.claude/skills/confidentiality-gate/SKILL.md` and `docs/REPOSITORY_PRIVACY_PROGRAM.md`. Never place signed agreements, protected prompts, or proprietary source in public GitHub.

## Proof gate

The bridge is not proven by packet validation alone. Completion requires:

1. contract/unit tests;
2. the authenticated canonical FCR relay endpoint;
3. a real target-operator dispatch adapter;
4. a response bound to the exact request hash;
5. Playwright proof from the FCR surface that a founder-issued relay request reaches the requested operator and its validated response returns;
6. provider/runtime evidence showing which operator actually answered.

Until all six pass on the same exact deployed head, the status is `SOURCE_WIRED_LIVE_UNPROVEN`, not `VERIFIED`.
