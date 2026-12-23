/**
 * Build-time release identity stamp.
 *
 * The committed placeholder is null. Every Wrangler build runs
 * scripts/verify-worker-build-authority.mjs first (wrangler.worker.toml
 * [build] command), and that membrane rewrites this module with the exact
 * validated source SHA before bundling. Production identity therefore does
 * not depend on a deploy-time GIT_SHA variable surviving promotion paths
 * that do not pass --var (the #247 gitSha:null failure class).
 */
export const BUILD_GIT_SHA: string | null = null;
