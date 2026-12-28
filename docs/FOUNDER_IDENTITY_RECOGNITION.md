# Founder identity recognition candidate (not authority)
Base FCR main 95735a3ce3ac7e43d176e9ebab56ca29595a6588.

FCR founder login currently requires provider-confirmed user ID and email to
match one server-owned allowlist row. External member login explicitly refuses
founder promotion until issuer, client and subject binding is independently
verified. Chief maintains its own provider UUID and prebound provider identity;
PromptOS and JussPay use issuer-qualified customer subjects; SOL's public
customer authentication remains separate from its self-hosted Console token.

This source-only server recognition boundary requires an independently verified,
short-lived MFA-backed alias tuple, one current registry record with exact
issuer/client/subject/product/tenant, explicit independently approved enrollment
receipt, non-revocation and a current canonical founder record. It never accepts
email or inferred account ownership as authority, never issues a session,
entitlement or privilege, never creates a registry row, and exposes no endpoint.
Recognition results are server-internal, not tokens or inter-app identity proof.

Before integration, separately review an enrollment/revocation registry and
authoritative adapter that binds the founder's actual verified identities, exact
provider issuer, client and stable subject, approved product-specific audience
and current canonical FCR founder identity. Prove independent approval,
uniqueness, tenant boundaries, revocation and production readback. Keep actual
account sessions, customer data, payment entitlements, MFA and action approvals
separate. No cross-product storage or tracking identifier is introduced. Never
use browser fingerprints, IP, ambient cookies, email equality, or mutable
metadata as founder authority. Exact hosted tests, independent review and
authorized live HTTP feature proof remain distinct requirements.
