# FutureYou/Me V6 policy candidate

Status: source-only. This pure decision evaluator does not verify signatures, authorize execution, persist receipts, activate any provider, or change deployed access.

Trusted route policy, identity, entitlement, and human approval must come from existing server verifiers, not caller assertions. A public read route cannot also declare paid or privileged access; conflicts fail closed. Protected routes require fresh role-scoped identity and applicable subject/product/environment-bound entitlement. Policy changes require a currently verified, exact actor/action/digest/environment-bound approval and the existing independent execution gate. Missing, expired, malformed or unavailable proof never becomes an allow. Known secret exposure or an authoritative security blocker cannot be waived by payment, public status or approval. Routes that require a security clearance require a fresh, exact-digest and environment-bound verified proof. This evaluator does not scan secrets or perform active defense. Public help and safety routes remain free; product-specific stricter controls remain in force.

A decision yields a non-authorizing receipt proposal (`durable: false`, `executionAuthorized: false`). A later approved adapter must independently verify and persist minimized receipts using the existing authority/evidence store; fail closed on persistence failure before any protected action. No endpoint, production binding, secret, billing, migration, new runtime or release gate is included here.

Run `npx vitest run src/security/future-you-me.test.js` and the existing typecheck and test gates. The 64 synthetic JSON conformance cases are portable fixtures for later independently verified adapters; no browser, user data, production, or external requests are used.

Rollback: revert this source-only candidate; no data or deployment changes were introduced.
