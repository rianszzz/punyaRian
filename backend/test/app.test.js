import { createHmac } from 'node:crypto';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuth, redact } from '../src/auth.js';
import { envSchema, parseEnv } from '../src/env.js';
import { validEnv } from './fixtures.js';

const env = parseEnv(envSchema, validEnv);
const expiresAt = new Date(Date.now() + 86_400_000);
// Queries find nothing here; the SQL itself is tested in community.test.ts.
const query = async () => [];
const noDb = { query, transaction: (work) => work(query) };
const signedCookie = () => {
  const signature = createHmac('sha256', env.BETTER_AUTH_SECRET).update('session-token').digest('base64');
  return `better-auth.session_token=${encodeURIComponent(`session-token.${signature}`)}`;
};

function setup(pingDb = async () => {}) {
  // In-memory stand-in for Postgres: no database or Google account needed.
  const db = {
    user: [
      {
        id: 'u1',
        name: 'Rider',
        email: 'rider@example.com',
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    session: [
      { id: 's1', userId: 'u1', token: 'session-token', expiresAt, createdAt: new Date(), updatedAt: new Date() },
    ],
    account: [],
    verification: [],
  };
  const auth = createAuth(env, memoryAdapter(db));
  return { auth, db, app: createApp({ auth, pingDb, db: noDb, env }) };
}

afterEach(() => vi.restoreAllMocks());

describe('health', () => {
  it('GET /api/health does not touch the database', async () => {
    const pingDb = vi.fn();
    const res = await setup(pingDb).app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(pingDb).not.toHaveBeenCalled();
  });

  it('GET /api/health/ready is 200 when the query works', async () => {
    const res = await setup().app.request('/api/health/ready');
    expect(res.status).toBe(200);
  });

  it('GET /api/health/ready is 503 when the query fails, without logging the message', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await setup(async () => {
      throw new Error('rider@example.com');
    }).app.request('/api/health/ready');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'unavailable' });
    expect(log.mock.calls.flat().join(' ')).not.toContain('rider@example.com');
  });
});

describe('/api/me', () => {
  it('is 401 without a session', async () => {
    const res = await setup().app.request('/api/me');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: 'unauthorized', message: 'Login required' } });
  });

  it('is 401 with a forged cookie', async () => {
    const res = await setup().app.request('/api/me', {
      headers: { cookie: 'better-auth.session_token=session-token.forged' },
    });
    expect(res.status).toBe(401);
  });

  it('returns the account and its basecamps with a session', async () => {
    const res = await setup().app.request('/api/me', { headers: { cookie: signedCookie() } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: 'u1',
      name: 'Rider',
      email: 'rider@example.com',
      memberships: [],
      coordinated: [],
    });
  });

  it('DELETE ends the real better-auth session and expires its cookie', async () => {
    const { app, db } = setup();
    const res = await app.request('/api/me', {
      method: 'DELETE',
      headers: { cookie: signedCookie(), origin: env.APP_URL, 'content-type': 'application/json' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deletedContributions: 0 });
    expect(res.headers.get('set-cookie')).toMatch(/better-auth\.session_token=;[^,]*Max-Age=0/i);
    expect(db.session).toHaveLength(0);
  });
});

describe('/api/auth', () => {
  it('starts Google sign-in with PKCE, state and a callback based on APP_URL', async () => {
    const res = await setup().app.request('/api/auth/sign-in/social', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: env.APP_URL, host: 'attacker.example' },
      body: JSON.stringify({ provider: 'google', callbackURL: '/' }),
    });
    expect(res.status).toBe(200);
    const url = new URL((await res.json()).url);
    expect(url.hostname).toBe('accounts.google.com');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:8080/api/auth/callback/google');
    expect(url.searchParams.get('code_challenge')).toBeTruthy();
    expect(url.searchParams.get('state')).toBeTruthy();
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    expect(res.headers.get('set-cookie')).toMatch(/SameSite=Lax/i);
  });

  it.each(['get-access-token', 'refresh-token', 'account-info', 'list-sessions'])(
    'does not expose /%s',
    async (path) => {
      const res = await setup().app.request(`/api/auth/${path}`, { method: 'POST' });
      expect(res.status).toBe(404);
    },
  );
});

describe('errors', () => {
  it('uses the error shape for unknown routes', async () => {
    const res = await setup().app.request('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'Not found' } });
  });

  it('rejects bodies over 64 KB, with and without Content-Length', async () => {
    const { app } = setup();
    const body = 'x'.repeat(64 * 1024 + 1);
    for (const headers of [{}, { 'content-length': String(body.length) }]) {
      const res = await app.request('/api/auth/sign-in/social', { method: 'POST', body, headers });
      expect(res.status).toBe(413);
      expect(await res.json()).toMatchObject({ error: { code: 'payload_too_large' } });
    }
  });

  it('hides internal errors from the response and the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { app, auth } = setup();
    vi.spyOn(auth, 'handler').mockRejectedValue(new Error('rider@example.com token=abc -6.20,106.81'));
    const res = await app.request('/api/auth/callback/google?code=oauth-code');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: 'internal_error', message: 'Internal server error' } });
    const logged = log.mock.calls.flat().join(' ');
    expect(logged).toContain('/api/auth/*');
    for (const private_ of ['rider@example.com', 'abc', '106.81', 'oauth-code']) expect(logged).not.toContain(private_);
  });

  it('redacts emails and query strings from auth log messages', () => {
    expect(redact('Failed for rider@example.com at https://x.test/cb?code=abc&state=def\nmore')).toBe(
      'Failed for [email] at https://x.test/cb?[redacted]',
    );
  });
});
