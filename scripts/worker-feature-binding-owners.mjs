import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseWranglerSecretRegistry } from './wrangler-secret-registry.mjs';

// Name-only INTENDED ownership map, not credential provisioning, validity,
// activation, or authorization. All names remain Worker optional bindings.
// Never move a name into [vars] without provider-side collision review.
export const FEATURE_BINDING_OWNERS = Object.freeze({
  "jbh": [
    "JBH_RECEIPT_INGEST_TOKEN"
  ],
  "github": [
    "MCP_GITHUB_TOKEN",
    "GITHUB_PRIVATE_KEY",
    "FCR_OPERATIONS_GITHUB_READ_TOKEN"
  ],
  "founder_remote_evidence": [
    "FCR_REMOTE_MCP_READ_TOKEN",
    "FCR_DISTRIBUTION_READ_TOKEN",
    "FCR_EVIDENCE_GATEWAY_TOKEN"
  ],
  "firecrawl": [
    "FCR_FIRECRAWL_API_KEY"
  ],
  "gmail": [
    "FCR_GMAIL_EXPECTED_EMAIL",
    "FCR_GMAIL_FROM_EMAIL",
    "FCR_GMAIL_INBOX_LABEL_ID",
    "FCR_GMAIL_INBOX_PROJECT_SLUG",
    "FCR_GMAIL_ACCESS_TOKEN",
    "FCR_GMAIL_REFRESH_TOKEN",
    "FCR_GMAIL_CLIENT_ID",
    "FCR_GMAIL_CLIENT_SECRET"
  ],
  "google_search_console": [
    "FCR_GSC_OAUTH_JSON"
  ],
  "project_bridges": [
    "TRUTHWEAVER_FCR_SERVICE_TOKEN",
    "FCR_TRUTH_COMPASS_READ_TOKEN",
    "FCR_SOLCONTINUITY_READ_TOKEN"
  ],
  "commerce": [
    "FCR_SHOPIFY_WEBHOOK_SECRET",
    "FCR_WHOP_WEBHOOK_SECRET",
    "FCR_COMMERCE_HASH_SALT"
  ],
  "signalloop_review": [
    "SIGNAL_LOOP_FCR_INGRESS_TOKEN"
  ],
  "protect_security_observation": [
    "FCR_PROTECT_EVENT_INGEST_SECRET"
  ],
  "jusspay": [
    "JUSSPAY_RECEIPT_INGEST_KEY"
  ],
  "cloudflare": [
    "FCR_CLOUDFLARE_MCP_READ_TOKEN",
    "FCR_WORKER_DEPLOYMENT_READ_TOKEN",
    "FCR_OPERATIONS_CF_LOGS_DATASET",
    "FCR_OPERATIONS_CF_LOGS_TOKEN",
    "FCR_OPERATIONS_CLOUDFLARE_ACCOUNT_ID",
    "FCR_OPERATIONS_CLOUDFLARE_ANALYTICS_TOKEN",
    "FCR_OPERATIONS_CLOUDFLARE_TOKEN",
    "FCR_OPERATIONS_CLOUDFLARE_WORKERS"
  ],
  "other_ai_providers": [
    "ANTHROPIC_API_KEY",
    "PERPLEXITY_API_KEY",
    "MODEL_API_KEY"
  ],
  "zapier": [
    "ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL"
  ],
  "founder_review_email": [
    "FOUNDER_REVIEW_EMAIL_INGRESS_SECRET"
  ],
  "n8n": [
    "N8N_FOUNDER_CONTENT_WEBHOOK_URL",
    "N8N_FOUNDER_CONTENT_BEARER_TOKEN",
    "N8N_FOUNDER_CONTENT_EXPECTED_WORKFLOW_FINGERPRINT",
    "N8N_FOUNDER_CONTENT_IDENTITY_HMAC_SECRET"
  ],
  "google_calendar": [
    "FCR_OPERATIONS_CALENDAR_ID",
    "FCR_OPERATIONS_CALENDAR_OAUTH_JSON",
    "FCR_OPERATIONS_MEETINGS_CALENDAR_ID",
    "FCR_OPERATIONS_MEETINGS_ENABLED",
    "FCR_OPERATIONS_MEETINGS_OAUTH_JSON"
  ],
  "facebook": [
    "FCR_OPERATIONS_FACEBOOK_GRAPH_VERSION",
    "FCR_OPERATIONS_FACEBOOK_PAGE_ID",
    "FCR_OPERATIONS_FACEBOOK_PAGE_TOKEN"
  ],
  "google_analytics": [
    "FCR_OPERATIONS_GA4_OAUTH_JSON",
    "FCR_OPERATIONS_GA4_PROPERTY_ID"
  ],
  "granola": [
    "FCR_OPERATIONS_GRANOLA_ENABLED",
    "GRANOLA_ALLOWED_FOLDER_ID",
    "GRANOLA_API_KEY",
    "GRANOLA_READ_ENABLED"
  ],
  "linear": [
    "FCR_OPERATIONS_LINEAR_KEY",
    "FCR_OPERATIONS_LINEAR_PROJECT_ID",
    "FCR_OPERATIONS_LINEAR_USER_ID"
  ],
  "stripe": [
    "FCR_OPERATIONS_STRIPE_WITNESS_ENABLED"
  ],
  "vercel": [
    "FCR_OPERATIONS_VERCEL_PROJECT_ID",
    "FCR_OPERATIONS_VERCEL_TEAM_ID",
    "FCR_OPERATIONS_VERCEL_TOKEN"
  ],
  "youtube": [
    "FCR_OPERATIONS_YOUTUBE_CHANNEL_ID",
    "FCR_OPERATIONS_YOUTUBE_OAUTH_JSON"
  ]
});

export function auditWorkerFeatureBindingOwners(wranglerSource, owners = FEATURE_BINDING_OWNERS) {
  const registry = parseWranglerSecretRegistry(wranglerSource);
  const optionalSet = new Set(registry.optional);
  const seen = new Set();
  const duplicate = new Set();
  const unregistered = new Set();
  for (const values of Object.values(owners)) {
    if (!Array.isArray(values)) throw new TypeError('owner entry must be an array');
    for (const name of values) {
      if (seen.has(name)) duplicate.add(name);
      seen.add(name);
      if (!optionalSet.has(name)) unregistered.add(name);
    }
  }
  const unmapped = registry.optional.filter((name) => !seen.has(name)).sort();
  return {
    ok: duplicate.size === 0 && unregistered.size === 0 && unmapped.length === 0,
    requiredCount: registry.required.length,
    optionalCount: registry.optional.length,
    ownerCount: Object.keys(owners).length,
    duplicate: [...duplicate].sort(),
    unmapped,
    unregistered: [...unregistered].sort(),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const source = readFileSync(new URL('../wrangler.worker.toml', import.meta.url), 'utf8');
  const report = auditWorkerFeatureBindingOwners(source);
  // Keep structured audit details available through the exported function.
  // CLI logs must contain fixed opaque event codes only.
  if (report.ok) {
    console.log('WORKER_FEATURE_BINDING_OWNERS_OK');
  } else {
    console.error('WORKER_FEATURE_BINDING_OWNERS_BLOCKED');
    process.exitCode = 1;
  }
}
