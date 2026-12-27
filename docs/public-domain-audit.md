# Public-domain readback, not a release gate

Run the Node diagnostic from the existing repository. Set `PRIVATE_DIR="$HOME/.juss-private"` to an existing owner-only 0700 directory outside the Git checkout.

`node scripts/cloudflare-public-domain-audit.mjs --output "$PRIVATE_DIR/private-domain-receipt.json"`

Use a sanitized, separately collected provider inventory if available:

`node scripts/cloudflare-public-domain-audit.mjs --output "$PRIVATE_DIR/private-domain-receipt.json" --inventory "$PRIVATE_DIR/owner-only-observation.json" https://olympus.foundercontrolroom.org/`

Choose a new output file for every run; the CLI refuses overwrites and emits only a fixed status code on stdout. The resulting JSON is private (0600); its parent must be owner-only (0700). Do not commit or publish the result.

The explicit hostname list contains only designated public doors. It is not a
publication list. Canonical comparisons are distinct from proposed aliases.
The diagnostic only sends a bounded anonymous HTTPS GET to root; it reads no
response body, follows no redirects, sends no cookies or credentials, does not
retry, and cannot change DNS, routes, deployments, repositories, or payments.
It deliberately makes no certificate validity claim.

Supply native Cloudflare DNS, Worker custom domain, route, and Pages readback
that actually covers the hostname (including applicable wildcards). For
source parity, independently match the active version or deployment to the
exact source SHA from native provider evidence and compare with current main.
An overlapping Worker route and Pages project is not a single independently
proven serving artifact. A local JSON input is **not** an authenticated or
signed provider receipt. Refresh current evidence; past evidence is historical.

The browser cannot infer cross-origin HTTP status from `fetch(mode:'no-cors')`,
opaque responses, or image load/error events. It also cannot declare SSL
validity from a favicon event. Do not attach guessed 200/503 or "SSL valid"
labels to these results. Use this server/CLI diagnostic and independent
provider observations. The existing authenticated Founder Control Room
Proof → Evidence Inbox includes a local-only JSON receipt import. It checks
the bounded receipt schema, content hash, and same-origin founder session;
the file is not uploaded or persisted. The unsigned hash proves content
integrity, not provider authenticity. The viewer reports observations as of
import, including historical or unknown status; it performs no live scan,
auto-poll, deployment, or authority grant. Do not expose private provider
data in public pages.

## Example output (synthetic illustration only, not live evidence)

| Transport | Binding | Source | Meaning |
| --- | --- | --- | --- |
| HTTP 503 | unbound (complete current supplied inventory) | unverified | Confirm approved public artifact and protected binding lane; no stale inference. |
| HTTP 200 | bound, expected target/surface | reported exact provider source | Actual live product UI and identity still need independent verification. |
| HTTP 200 | mismatch, wrong target/surface | unverified | Reconcile native ownership and routing, no blind repoint. |
| null / TRANSPORT_UNVERIFIED | unknown | unverified | No observed status; refresh evidence. |

The receipt is a deterministic evidence record with a SHA-256 content hash,
not an authorization, credential, signature, or proof of provider authenticity.
The output explicitly leaves runtime identity, user journey and certificate
verification false. There is no automated production action.

## Managed Sites are separate

A managed ChatGPT Site may have a different source lineage, platform deployment,
audience and canonical domain from its standalone GitHub/Cloudflare product.
Use the authorized Sites project list and exact publication status to reconcile
the public live URL, audience, version and deployment ID. Do not infer a
managed URL from a product name, treat an unrelated audit Site as the product,
scan a private Site, or compare its source SHA to a separate GitHub repository
without proven lineage. Keep the managed Site evidence in its own owner-only
receipt; the ordinary Cloudflare scanner deliberately rejects those hosts.
