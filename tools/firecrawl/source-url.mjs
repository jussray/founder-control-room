// Public search candidates are document references, not verified or safe-to-fetch URLs.
const identityKeys = new Set([
  'id','doc','docid','document','document_id','page','p','section','chapter',
  'title','version','article','number','year','lang','language','citation',
  'docket','case','case_id','item','record','record_id'
]);

export function normalizeCandidateUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !host.includes('.') || host.endsWith('.') || host.endsWith('.local') ||
        host.endsWith('.internal') || host.endsWith('.localhost') ||
        /^[0-9.]+$/.test(host) || host.startsWith('[')) return null;
    // Preserve the full query exactly when every parameter is a recognized
    // public identifier. Reject unknown or credential-like keys instead of
    // silently substituting a different document or retaining tokenized links.
    for (const [key, value] of url.searchParams) {
      if (!identityKeys.has(key.toLowerCase()) ||
          !/^[A-Za-z0-9_.:/ -]{1,160}$/.test(value)) return null;
    }
    url.hash = '';
    return url.href;
  } catch { return null; }
}
