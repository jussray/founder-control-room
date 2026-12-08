// Product billing is independent of the login provider. Never accept a browser
// assertion of payment or forward a member credential to a caller-chosen URL.
import type { MemberIdentity } from './memberSession.js';

const ENDPOINT = 'https://jusspay.jussco.company/entitlements/fcr';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISSUER = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;
export type PaidAccess = 'active' | 'inactive' | 'unavailable';

export async function memberPaidAccess(member: MemberIdentity): Promise<PaidAccess> {
  const origin = process.env.SUPABASE_URL;
  const key = process.env.FCR_ENTITLEMENT_BRIDGE_KEY;
  const entitlement = process.env.FCR_ENTITLEMENT_CODE;
  const clientId = process.env.FCR_JUSSPAY_ACCESS_CLIENT_ID;
  const clientSecret = process.env.FCR_JUSSPAY_ACCESS_CLIENT_SECRET;
  if (!origin || !ISSUER.test(origin) || !UUID.test(member.userId) ||
      !key || !/^[A-Za-z0-9_-]{43,128}$/.test(key) ||
      !entitlement || !/^fcr\.[a-z0-9_.-]{1,95}$/.test(entitlement) ||
      Boolean(clientId) !== Boolean(clientSecret)) return 'unavailable';

  const issuer = origin + '/auth/v1';
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: {
        'Content-Type': 'application/json', Accept: 'application/json',
        Authorization: 'Bearer ' + key,
        ...(clientId && clientSecret ? {
          'CF-Access-Client-Id': clientId,
          'CF-Access-Client-Secret': clientSecret,
        } : {}),
      },
      body: JSON.stringify({ issuer, userId: member.userId }),
    });
    if (!response.ok) return 'unavailable';
    const raw: unknown = await response.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'unavailable';
    const row = raw as Record<string, unknown>;
    if (row.issuer !== issuer || row.userId !== member.userId || row.product !== 'fcr' ||
        row.entitlement !== entitlement || row.mode !== 'live') return 'unavailable';
    if (row.status === 'inactive' && !Object.hasOwn(row, 'paidThrough')) return 'inactive';
    if (row.status !== 'active' || typeof row.paidThrough !== 'number' ||
        !Number.isSafeInteger(row.paidThrough)) return 'unavailable';
    return row.paidThrough > Math.floor(Date.now() / 1000) ? 'active' : 'inactive';
  } catch { return 'unavailable'; }
}
