# Public product site watch

Read-only public homepage observation, independent of build and release events.
Run on a founder-controlled private runner with Node >=22.13 and the existing
Playwright dependency/Chromium. The repository contains only the monitor and
synthetic tests; never commit screenshots, approval records, runtime receipts,
alert destinations, or credentials.

## Run

Choose an absolute directory outside the checkout, owned by the runner and
mode 0700. Install the repository's locked dependencies and Chromium using
the normal approved setup; no new package is required.

    node --test workflows/evidence-os/public-site-watch.test.mjs
    node scripts/public-site-watch.mjs "$HOME/.local/state/juss-public-watch" chief promptos

Omit the product IDs to check all 15 configured public root URLs. These are
candidate monitoring targets, not proof they are currently live or canonical.
The default expected route is a direct HTTP 200 at the named root; redirects
are reported without following them, so an intentionally changed canonical
route requires review rather than silently changing expectations.

For hourly independent execution, add the following to the private runner's
existing scheduler after review (replace the absolute checkout/state paths):

    10 * * * * cd /absolute/checkout && node scripts/public-site-watch.mjs /absolute/private-state

The runner's private notification channel must be configured to deliver stdout
to the founder only. No notification destination is provisioned by this change.
Normal unchanged runs emit no stdout. Nonzero exit and stderr indicate monitor
failure, not a site incident; route those to private operator health logging.
Do not run the live monitor in a public GitHub Actions job or upload its receipts.

## Approved screen references

Place founder-approved 1280x720 PNGs in the private state directory. Set its
references.json using actual approval records and SHA-256 digests, for example
this structure (placeholder values are deliberately invalid):

    {
      "chief": {"file":"chief.png","sha256":"REPLACE_WITH_ACTUAL_SHA256","approval":"REPLACE_WITH_APPROVAL_RECORD"},
      "promptos": {"file":"promptos.png","sha256":"REPLACE_WITH_ACTUAL_SHA256","approval":"REPLACE_WITH_APPROVAL_RECORD"}
    }

Use an actual approved screenshot at the exact viewport and browser settings,
not an automatically captured current production screen. Approval provenance is
provided by the founder; a string alone is not independent evidence of approval.
The monitor checks the PNG digest and compares rendered pixels with the pinned
reference. At the initial policy threshold, more than 2% of pixels differing by
more than 24 in any RGB channel is classified as SCREEN_DRIFT. This is a
heuristic, not semantic or accessibility proof. Video, animation, varying fonts,
or third-party assets may require an explicitly reviewed comparison policy.
Missing references, hash mismatch, incomplete or blocked capture, browser
failure, access challenges, and unverifiable transport remain uncertain.
No automatic baseline updates. The browser starts without a saved session;
it blocks non-GET/HEAD traffic, foreign origins, WebSockets, downloads and
unapproved navigation and does not follow upstream redirects. Public GET
behavior must still be safe on the monitored sites. This is not a browser
sandbox or a guarantee against all network side channels.

## Evidence and alerting

Each run creates a private timestamped receipt directory, including observed URL,
HTTP status, routing class, screen classification, reference and screenshot hashes,
and screenshots where available. Redirect destinations omit query, fragment and
non-root path details. No raw headers, tokens, response bodies or private page
journeys are recorded. Two consecutive equivalent observations confirm a
change; stable states do not repeat and confirmed recovery is reported. The
initial healthy state is silent; initial persistent uncertainty is reported once.
The alert includes previous/new classification, first/confirmation timestamps,
a stable incident identifier and local evidence path. State is persisted atomically
and overlapping invocations are blocked. Receipts retain alerts even if the
runner's stdout delivery fails; notification delivery and crash reconciliation are
the private runner's responsibility. A crashed process can leave a lock: inspect
the runner before clearing it manually. Keep all records outside version control;
retention/deletion is a separate founder decision.

This implementation does not deploy, change DNS, authenticate, submit forms,
modify any monitored product, use a payment API, or approve a release.
