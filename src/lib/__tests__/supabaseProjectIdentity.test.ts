import { describe, expect, it } from 'vitest';
import {
  CONTROL_ROOM_SUPABASE_PROJECT_REF,
  validateControlRoomSupabaseUrl,
} from '../supabaseProjectIdentity.js';

const CONTROL_ROOM_URL = `https://${CONTROL_ROOM_SUPABASE_PROJECT_REF}.supabase.co`;

describe('validateControlRoomSupabaseUrl', () => {
  it('accepts the exact Founder Control Room Supabase project', () => {
    const result = validateControlRoomSupabaseUrl(CONTROL_ROOM_URL, {
      nodeEnv: 'production',
    });

    expect(result.origin).toBe(CONTROL_ROOM_URL);
  });

  it('accepts a trailing slash on the project origin', () => {
    const result = validateControlRoomSupabaseUrl(`${CONTROL_ROOM_URL}/`, {
      nodeEnv: 'production',
    });

    expect(result.origin).toBe(CONTROL_ROOM_URL);
  });

  it('rejects a different Supabase project ref', () => {
    expect(() =>
      validateControlRoomSupabaseUrl('https://abcdefghijklmnopqrst.supabase.co', {
        nodeEnv: 'production',
      }),
    ).toThrow('does not match the Founder Control Room project ref');
  });

  it('rejects a cloud URL that does not use HTTPS', () => {
    expect(() =>
      validateControlRoomSupabaseUrl(
        `http://${CONTROL_ROOM_SUPABASE_PROJECT_REF}.supabase.co`,
        { nodeEnv: 'production' },
      ),
    ).toThrow('must use HTTPS');
  });

  it('rejects custom cloud ports', () => {
    expect(() =>
      validateControlRoomSupabaseUrl(`${CONTROL_ROOM_URL}:8443`, {
        nodeEnv: 'production',
      }),
    ).toThrow('must not specify a custom port');
  });

  it('rejects embedded credentials', () => {
    expect(() =>
      validateControlRoomSupabaseUrl(
        `https://user:password@${CONTROL_ROOM_SUPABASE_PROJECT_REF}.supabase.co`,
        { nodeEnv: 'production' },
      ),
    ).toThrow('must not contain embedded credentials');
  });

  it('rejects nested paths, query parameters, and fragments', () => {
    expect(() =>
      validateControlRoomSupabaseUrl(`${CONTROL_ROOM_URL}/rest/v1`, {
        nodeEnv: 'production',
      }),
    ).toThrow('must point to the project origin');

    expect(() =>
      validateControlRoomSupabaseUrl(`${CONTROL_ROOM_URL}?debug=true`, {
        nodeEnv: 'production',
      }),
    ).toThrow('must not contain query parameters or a fragment');

    expect(() =>
      validateControlRoomSupabaseUrl(`${CONTROL_ROOM_URL}#debug`, {
        nodeEnv: 'production',
      }),
    ).toThrow('must not contain query parameters or a fragment');
  });

  it('rejects malformed URLs', () => {
    expect(() =>
      validateControlRoomSupabaseUrl('not-a-url', { nodeEnv: 'production' }),
    ).toThrow('must be a valid absolute URL');
  });

  it('allows IPv4 local Supabase only with an explicit test opt-in', () => {
    const result = validateControlRoomSupabaseUrl('http://127.0.0.1:54321', {
      nodeEnv: 'test',
      allowLocal: true,
    });

    expect(result.origin).toBe('http://127.0.0.1:54321');
  });

  it('allows IPv6 local Supabase only with an explicit development opt-in', () => {
    const result = validateControlRoomSupabaseUrl('http://[::1]:54321', {
      nodeEnv: 'development',
      allowLocal: true,
    });

    expect(result.origin).toBe('http://[::1]:54321');
  });

  it('rejects local Supabase without the explicit opt-in', () => {
    expect(() =>
      validateControlRoomSupabaseUrl('http://localhost:54321', {
        nodeEnv: 'development',
      }),
    ).toThrow(
      'requires SUPABASE_ALLOW_LOCAL=true with NODE_ENV=development or test',
    );
  });

  it('rejects local Supabase in production even with the opt-in flag', () => {
    expect(() =>
      validateControlRoomSupabaseUrl('http://localhost:54321', {
        nodeEnv: 'production',
        allowLocal: true,
      }),
    ).toThrow(
      'requires SUPABASE_ALLOW_LOCAL=true with NODE_ENV=development or test',
    );
  });

  it('rejects local Supabase in staging even with the opt-in flag', () => {
    expect(() =>
      validateControlRoomSupabaseUrl('http://localhost:54321', {
        nodeEnv: 'staging',
        allowLocal: true,
      }),
    ).toThrow(
      'requires SUPABASE_ALLOW_LOCAL=true with NODE_ENV=development or test',
    );
  });

  it('treats an unknown environment as production', () => {
    expect(() =>
      validateControlRoomSupabaseUrl('http://localhost:54321', {
        allowLocal: true,
      }),
    ).toThrow(
      'requires SUPABASE_ALLOW_LOCAL=true with NODE_ENV=development or test',
    );
  });
});

describe('explicit Gate 0 isolated cloud project', () => {
  const testRef = 'abcdefghijklmnopqrst';
  const testUrl = 'https://' + testRef + '.supabase.co';
  const opts = { nodeEnv: 'test', gate0TestProjectRef: testRef };
  it('adds the selected test project without removing production', () => {
    expect(validateControlRoomSupabaseUrl(testUrl, opts).origin).toBe(testUrl);
    expect(validateControlRoomSupabaseUrl(CONTROL_ROOM_URL, opts).origin).toBe(CONTROL_ROOM_URL);
    expect(() => validateControlRoomSupabaseUrl('https://zyxwvutsrqponmlkjihg.supabase.co', opts)).toThrow();
    expect(() => validateControlRoomSupabaseUrl('http://127.0.0.1:54321', { ...opts, allowLocal: true })).toThrow();
  });
  it('never permits an override outside test or with an invalid or production ref', () => {
    for (const nodeEnv of ['production', 'staging', 'development', undefined]) {
      expect(() => validateControlRoomSupabaseUrl(testUrl, { ...opts, nodeEnv })).toThrow();
      expect(validateControlRoomSupabaseUrl(CONTROL_ROOM_URL, { ...opts, nodeEnv }).origin).toBe(CONTROL_ROOM_URL);
    }
    for (const gate0TestProjectRef of ['', CONTROL_ROOM_SUPABASE_PROJECT_REF, testRef + ',other', 'bad/ref']) {
      expect(() => validateControlRoomSupabaseUrl(testUrl, { ...opts, gate0TestProjectRef })).toThrow();
    }
  });
  it('rejects insecure and noncanonical test origins', () => {
    for (const url of ['http://' + testRef + '.supabase.co', testUrl + ':8443', testUrl + '/rest/v1', testUrl + '?x=1', testUrl + '#x', 'https://' + testRef + '.supabase.co.example.invalid']) {
      expect(() => validateControlRoomSupabaseUrl(url, opts)).toThrow();
    }
  });
});
