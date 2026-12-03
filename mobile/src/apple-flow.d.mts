export function completeAppleSignIn<T>(deps: {
  available(): Promise<boolean>;
  nonce(): Promise<string>;
  hash(nonce: string): Promise<string>;
  credential(hashed: string): Promise<{ identityToken: string | null }>;
  exchange(input: { provider: 'apple'; token: string; nonce: string }): Promise<T | null>;
  confirm(): Promise<void>;
  clear(): Promise<void>;
}): Promise<T>;
