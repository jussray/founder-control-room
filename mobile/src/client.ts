import 'react-native-url-polyfill/auto';
import { requireFcrOrigin } from './fcr-origin.mjs';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { completeAppleSignIn, verifyFounderSession } from './apple-flow.mjs';
import * as SecureStore from 'expo-secure-store';
import { createClient, type Session } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
const fcrOrigin = (process.env.EXPO_PUBLIC_FCR_ORIGIN?.trim() ?? '').replace(/\/$/, '');

function required(value: string, label: string): string {
  if (!value) throw new Error(`${label} is required for Founder Control Room mobile.`);
  return value;
}

const secureSessionStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

export const mobileSupabase = createClient(
  required(supabaseUrl, 'EXPO_PUBLIC_SUPABASE_URL'),
  required(supabaseAnonKey, 'EXPO_PUBLIC_SUPABASE_ANON_KEY'),
  {
    auth: {
      storage: secureSessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);

export async function signInFounder(email: string, password: string): Promise<Session> {
  const { data, error } = await mobileSupabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error || !data.session) throw error ?? new Error('Founder session was not created.');
  const verified = await verifyFounderSession(data.session, { confirm: confirmFounderSession, clear: clearLocalFounderSession });
  if (!verified) throw new Error('FOUNDER_ACCESS_UNCONFIRMED');
  return verified;
}

export async function appleSignInAvailable(): Promise<boolean> {
  return process.env.EXPO_PUBLIC_FCR_APPLE_SIGN_IN === 'true' &&
    Platform.OS === 'ios' && await AppleAuthentication.isAvailableAsync();
}

export async function signInFounderWithApple(): Promise<Session> {
  return completeAppleSignIn<Session>({
    available: appleSignInAvailable,
    nonce: async () => Array.from(await Crypto.getRandomBytesAsync(32), byte => byte.toString(16).padStart(2, '0')).join(''),
    hash: nonce => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce),
    credential: nonce => AppleAuthentication.signInAsync({ nonce }),
    exchange: async input => {
      const { data, error } = await mobileSupabase.auth.signInWithIdToken(input);
      if (error) throw error;
      return data.session;
    },
    confirm: confirmFounderSession,
    clear: clearLocalFounderSession,
  });
}

export async function signOutFounder(): Promise<void> {
  const { error } = await mobileSupabase.auth.signOut();
  if (error) throw error;
}

export async function currentFounderSession(): Promise<Session | null> {
  const { data, error } = await mobileSupabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

async function clearLocalFounderSession(): Promise<void> {
  const { error } = await mobileSupabase.auth.signOut({ scope: 'local' });
  if (error) throw new Error('FOUNDER_SESSION_CLEANUP_FAILED');
}

async function confirmFounderSession(session: Session): Promise<void> {
  const result = await founderGet<{ tasks: DashboardTask[] }>('/dashboard/tasks', session);
  if (!Array.isArray(result.tasks)) throw new Error('FOUNDER_ACCESS_UNCONFIRMED');
}

export async function restoreFounderSession(): Promise<Session | null> {
  return verifyFounderSession(await currentFounderSession(), { confirm: confirmFounderSession, clear: clearLocalFounderSession });
}

async function founderGet<T>(path: string, exactSession?: Session): Promise<T> {
  const session = exactSession ?? await currentFounderSession();
  if (!session?.access_token) throw new Error('Sign in to Founder Control Room first.');

  const response = await fetch(`${requireFcrOrigin(fcrOrigin)}${path}`, {
    method: 'GET',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      Accept: 'application/json',
    },
  });

  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || `Founder Control Room read failed (${response.status}).`);
  return payload;
}

export type DashboardTask = {
  id: string;
  title: string;
  status: string;
  risk_level: string | null;
  updated_at: string;
  project: { slug: string; name: string } | null;
};

export type DashboardActivity = {
  id: string;
  event_type: string;
  severity: string;
  created_at: string;
  project: { slug: string; name: string } | null;
};

export type ProofSnapshot = {
  state?: string;
  status?: string;
  readiness?: string;
  [key: string]: unknown;
};

export function loadTasks() {
  return founderGet<{ tasks: DashboardTask[] }>('/dashboard/tasks');
}

export function loadActivity() {
  return founderGet<{ activity: DashboardActivity[] }>('/dashboard/activity');
}

export function loadCosts() {
  return founderGet<{ totalUsd: number; byAgent: Array<{ agentName: string; costUsd: number }> }>('/dashboard/costs');
}

export function loadProofEngine(projectSlug: string) {
  const slug = encodeURIComponent(projectSlug.trim());
  if (!slug) throw new Error('Enter a project slug first.');
  return founderGet<{ project: { slug: string; name: string }; snapshot: ProofSnapshot }>(
    `/dashboard/proof-engine?projectSlug=${slug}`,
  );
}
