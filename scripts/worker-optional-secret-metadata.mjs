/**
 * Wrangler accepts [secrets].required, not a [secrets].optional key.
 * Keep the optional-feature name registry in a comment-only TOML block so
 * Wrangler receives valid configuration while repository-only fail-closed
 * validators can still check every optional name and plain-var collision.
 * This adapter never reads secret values.
 */
export function restoreCommentedOptionalSecretMetadata(source) {
  if (typeof source !== 'string') throw new TypeError('wrangler source must be a string');
  const lines = source.split(/\r?\n/);
  let inBlock = false;
  let found = false;
  let completed = false;

  const normalized = lines.map((line, index) => {
    // A final newline is not an unexpected un-commented entry. Let the
    // unterminated-block assertion produce the deterministic failure.
    if (inBlock && index === lines.length - 1 && line === '') return line;
    if (!inBlock) {
      if (!/^\s*#\s*optional\s*=\s*\[\s*$/.test(line)) return line;
      if (found) throw new Error('duplicate commented optional secret registry');
      found = true;
      inBlock = true;
    }

    const comment = line.match(/^(\s*)#\s?(.*)$/);
    if (!comment) throw new Error('non-comment entry in optional secret metadata');
    const restored = comment[1] + comment[2];
    if (/^\s*\]\s*$/.test(restored)) {
      inBlock = false;
      completed = true;
    }
    return restored;
  });

  if (found && !completed) throw new Error('unterminated commented optional secret registry');
  return found ? normalized.join('\n') : source;
}
