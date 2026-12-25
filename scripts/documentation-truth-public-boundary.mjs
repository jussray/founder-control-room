import { validatePublicReadme } from './verify-sauce-source-guard.mjs';

// The public README is independently constrained by the existing exact allowlist.
// Operational invariants belong in the authoritative governance documents.
export function publicDocumentationChecks({ readme, globalAi, truthDecay }) {
  return [
    [typeof readme === 'string' && !readme.includes('**Last refreshed:**'), 'README must not present a manually refreshed date as durable current repository authority'],
    [validatePublicReadme(readme).length === 0, 'README must match the reviewed public disclosure allowlist'],
    [typeof globalAi === 'string' && globalAi.includes('current identity is resolved at use time'), 'GLOBAL_AI must resolve current repository identity at use time'],
    [typeof truthDecay === 'string' && truthDecay.includes('Documentation truth gate'), 'truth-decay audit must describe the Documentation truth gate'],
    [typeof truthDecay === 'string' && truthDecay.includes('Economic Intelligence is now explicitly part of the same truth-sensitive registry'), 'truth-decay audit must register Economic Intelligence as a truth-sensitive execution surface'],
    [typeof truthDecay === 'string' && truthDecay.includes('first-party LinkedIn') && truthDecay.includes('provider-neutral n8n') && truthDecay.includes('provider readback'), 'truth-decay audit must describe the current founder-content execution mesh'],
    [typeof truthDecay === 'string' && truthDecay.includes('`.control/capability.json`') && truthDecay.includes('canonical capability authority'), 'truth-decay audit must name capability.json as canonical capability authority'],
  ];
}
