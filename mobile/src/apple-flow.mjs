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
    await deps.confirm();
    return session;
  } catch (error) {
    await deps.clear();
    throw error;
  }
}
