const allowed = new Set(['https://foundercontrolroom.org', 'https://api.foundercontrolroom.org']);

export function requireFcrOrigin(value) {
  const normalized = typeof value === 'string' ? value.trim().replace(/\/$/, '') : '';
  if (!allowed.has(normalized)) throw new Error('Unapproved FCR API origin.');
  return normalized;
}
