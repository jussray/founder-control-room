# Public Opportunity Engine publication adapter

Source candidate only; it is not mounted, deployed, or an approved publication.
The company client performs an anonymous simple GET from its canonical
www origin, and expects the versioned public signals contract. A source link
is a lead to validate, not a market score or a sales result.

The adapter has no provider calls, queries, authenticated records, filesystem
access, new bindings, or write authority. Its immutable JSON input and exact
SHA-256 must come from a trusted server release composer after a separate
founder/editorial approval of the exact bytes, never from the request or
a caller-created digest. The review hash is not authority by itself.
No publication means 503, as does expired, malformed, mismatched or empty data.

Manifest contract: jussco/public-opportunity-publication@v1. Four exact fields:
contract, reviewedAt, expiresAt, opportunities. Dates are canonical UTC
millisecond instants, max seven-day review interval. Each of one to three
topics has title and one to three sources; each source has title, canonical
HTTPS primary-source article URL, publishedAt (calendar date). Only reviewed
OpenAI announcement and Google Search blog path patterns are allowed in v1.
Canonical JSON is JSON.stringify(parsed object), with no newline/duplicate keys.
The GET projection always marks links unverified; no confidence, market score,
revenue or customer claim. Views do not initiate research.

Before release: editorially approve exact article titles/links/dates and bytes;
provide a trusted exact digest and expiry; integrate adapter at the exact
native server route with an explicit canonical-origin CORS configuration
and existing rate limits, rejecting any unexpected body/credentials/query.
Do not broaden existing CORS or bypass the normal release chain. Verify
same-origin policy, transport/body handling, no paid provider traffic,
missing/expired behavior, exact deployed version and the real company UI
with an independent browser. Replace or revoke an approved artifact through
the protected release path; an old artifact automatically expires.
No current manifest or publication authority is included in this change.
