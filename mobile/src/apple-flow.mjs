export async function completeAppleSignIn(deps) {
  if (!await deps.available()) throw new Error('Apple sign-in unavailable.');
  const nonce = await deps.nonce();
  if (typeof nonce !== 'string' || !/^[a-f0-9]{64}$/.test(nonce)) throw new Error('Invalid sign-in challenge.');
  const hashed = await deps.hash(nonce);
  if (typeof hashed !== 'string' || !/^[a-f0-9]{64}$/.test(hashed)) throw new Error('Invalid sign-in challenge.');
  const credential = await deps.credential(hashed);
  if (typeof credential?.identityToken !== 'string' || !credential.identityToken) throw new Error('Apple identity token missing.');
  try {
    const session = await deps.exchange({ provider: 'apple', token: credential.identityToken, nonce });
    if (!session) throw new Error('Founder session not created.');
    await deps.confirm(session);
    return session;
  } catch (error) {
    await deps.clear();
    throw error;
  }
}

// Do not expose a restored or password-authenticated session until FCR authorizes it.
export async function verifyFounderSession(session, {confirm, clear}) {
  if (!session) return null;
  try {
    if (typeof session.access_token !== 'string' || !session.access_token) throw new Error('Missing token');
    await confirm(session);
    return session;
  } catch {
    try { await clear(); } catch { throw new Error('FOUNDER_SESSION_CLEANUP_FAILED'); }
    throw new Error('FOUNDER_ACCESS_UNCONFIRMED');
  }
}
