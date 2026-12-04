import { memoryAdapter } from 'better-auth/adapters/memory';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuth } from '../src/auth.js';
import { envSchema, parseEnv } from '../src/env.js';
import { validEnv } from './fixtures.js';

const env = parseEnv(envSchema, validEnv);
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const idToken = `${b64({ alg: 'RS256' })}.${b64({ sub: 'g-1', email: 'rider@example.com', email_verified: true, name: 'Rider' })}.sig`;

afterEach(() => vi.unstubAllGlobals());

/** One complete Google sign-in against a fake token endpoint. */
async function signIn(app: ReturnType<typeof createApp>) {
  const start = await app.request('/api/auth/sign-in/social', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: env.APP_URL },
    body: JSON.stringify({ provider: 'google', callbackURL: '/' }),
  });
  const state = new URL(((await start.json()) as { url: string }).url).searchParams.get('state');
  const cookie = start.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return app.request(`/api/auth/callback/google?code=fake&state=${state}`, {
    headers: { cookie, 'x-real-ip': '203.0.113.7', 'user-agent': 'RiderPhone/1.0' },
  });
}

describe('what a Google sign-in leaves in the database (TRD 8, T-41a)', () => {
  it('stores no IP address, user agent or Google token, on first and later sign-ins', async () => {
    const db: Record<string, any[]> = { user: [], session: [], account: [], verification: [] };
    const unused = async () => {
      throw new Error('sign-in must not use the community queries');
    };
    const app = createApp({
      auth: createAuth(env, memoryAdapter(db)),
      pingDb: async () => {},
      db: { query: unused, transaction: unused },
      env,
    });
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      expect(String(input instanceof Request ? input.url : input)).toContain('oauth2.googleapis.com/token');
      return Response.json({ access_token: 'secret-access', refresh_token: 'secret-refresh', id_token: idToken, expires_in: 3600, token_type: 'Bearer' });
    });

    for (const attempt of [1, 2]) {
      const res = await signIn(app);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).not.toContain('error');
      expect(db.session).toHaveLength(attempt);
    }
    expect(db.user).toHaveLength(1);
    expect(db.account).toHaveLength(1);
    for (const session of db.session!) {
      expect(session.ipAddress || null).toBeNull();
      expect(session.userAgent || null).toBeNull();
    }
    const [account] = db.account!;
    for (const key of ['accessToken', 'refreshToken', 'idToken']) expect(account[key] ?? null).toBeNull();
    expect(JSON.stringify(db)).not.toMatch(/203\.0\.113\.7|RiderPhone|secret-access|secret-refresh/);
    expect(JSON.stringify(db)).not.toContain(idToken);
  });
});
