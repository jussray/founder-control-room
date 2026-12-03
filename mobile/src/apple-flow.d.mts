export function completeAppleSignIn<T>(deps: {
  available(): Promise<boolean>;
  nonce(): Promise<string>;
  hash(nonce: string): Promise<string>;
  credential(hashed: string): Promise<{ identityToken: string | null }>;
  exchange(input: { provider: 'apple'; token: string; nonce: string }): Promise<T | null>;
  confirm(session: T): Promise<void>;
  clear(): Promise<void>;
}): Promise<T>;

export function verifyFounderSession<T extends { access_token: string }>(
  session: T | null,
  deps: { confirm(session: T): Promise<void>; clear(): Promise<void> }
): Promise<T | null>;
