import { createHmac } from 'node:crypto';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuth } from '../src/auth.js';
import { envSchema, parseEnv } from '../src/env.js';
import { validEnv } from './fixtures.js';

const env = parseEnv(envSchema, validEnv);
const expiresAt = new Date(Date.now() + 86_400_000);
// Queries find nothing here; the SQL itself is tested in community.test.js.
const query = async () => [];
const noDb = { query, transaction: (work) => work(query) };
const signedCookie = () => {
  const signature = createHmac('sha256', env.BETTER_AUTH_SECRET).update('session-token').digest('base64');
  return `better-auth.session_token=${encodeURIComponent(`session-token.${signature}`)}`;
};

function setup(appEnv = env, appDb = noDb) {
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
  const auth = createAuth(appEnv, memoryAdapter(db));
  return { auth, db, app: createApp({ auth, db: appDb, env: appEnv }) };
}

const signIn = (app, headers, origin = env.APP_URL) =>
  app.request('/api/auth/sign-in/social', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, ...headers },
    body: JSON.stringify({ provider: 'google', callbackURL: '/' }),
  });

afterEach(() => vi.restoreAllMocks());

describe('health', () => {
  it('GET /api/health does not touch the database', async () => {
    const query = vi.fn();
    const res = await setup(env, { query }).app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(query).not.toHaveBeenCalled();
  });

  it('GET /api/health/ready is 200 when the query works', async () => {
    const res = await setup().app.request('/api/health/ready');
    expect(res.status).toBe(200);
  });

  it('GET /api/health/ready is 503 when the query fails, without logging the message', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const query = async () => {
      throw new Error('rider@example.com');
    };
    const res = await setup(env, { query }).app.request('/api/health/ready');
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

  it('forwards the refreshed session cookie', async () => {
    // The session is older than better-auth's updateAge, so reading it extends it.
    const res = await setup().app.request('/api/me', { headers: { cookie: signedCookie() } });
    expect(res.headers.get('set-cookie')).toMatch(/better-auth\.session_token=session-token[^,]*Max-Age=[1-9]/i);
  });

  it('forwards the cookie removal for an expired session', async () => {
    const { app, db } = setup();
    db.session[0].expiresAt = new Date(Date.now() - 1000);
    const res = await app.request('/api/me', { headers: { cookie: signedCookie() } });
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toMatch(/better-auth\.session_token=;[^,]*Max-Age=0/i);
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

  // Each with the method the endpoint answers to, or the 404 would prove nothing.
  it.each([
    ['POST', 'get-access-token'],
    ['POST', 'refresh-token'],
    ['GET', 'account-info'],
    ['GET', 'list-sessions'],
  ])('does not expose %s /%s', async (method, path) => {
    const res = await setup().app.request(`/api/auth/${path}`, {
      method,
      headers: { cookie: signedCookie(), origin: env.APP_URL, 'content-type': 'application/json' },
      ...(method === 'POST' && { body: JSON.stringify({ providerId: 'google' }) }),
    });
    expect(res.status).toBe(404);
  });

  it('rate limits per client address, taken from x-real-ip only', async () => {
    const { app } = setup();
    let status;
    // x-forwarded-for is client input: varying it must not open a new bucket.
    for (let i = 0; i < 101 && status !== 429; i++) {
      status = (await signIn(app, { 'x-real-ip': '198.51.100.1', 'x-forwarded-for': `192.0.2.${i}` })).status;
    }
    expect(status).toBe(429);
    expect((await signIn(app, { 'x-real-ip': '198.51.100.2' })).status).toBe(200);
  });

  it('sets Secure cookies when APP_URL is https', async () => {
    const https = parseEnv(envSchema, { ...validEnv, APP_URL: 'https://breathsafe.web.id' });
    const res = await signIn(setup(https).app, { 'x-real-ip': '198.51.100.3' }, https.APP_URL);
    expect(res.status).toBe(200);
    const cookies = res.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    for (const cookie of cookies) expect(cookie).toMatch(/^__Secure-.*;\s*Secure/i);
  });

  it('redacts what better-auth logs', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { logger } = await setup().auth.$context;
    const failure = new Error('token=hunter2');
    const message = 'Callback failed for rider@example.com at /cb?code=oauth-code&state=oauth-state\nsecond-line';
    logger.warn(message, failure, { email: 'a@b.test' });
    logger.error(new Error('rider@example.com'));
    const logged = [...warn.mock.calls, ...error.mock.calls].flat().map(String).join('\n');
    expect(logged).toContain('[email]');
    const secrets = ['rider@example.com', 'oauth-code', 'oauth-state', 'second-line', 'hunter2', 'a@b.test', '[object'];
    for (const secret of secrets) expect(logged).not.toContain(secret);
  });
});

describe('errors', () => {
  it('uses the error shape for unknown routes', async () => {
    const res = await setup().app.request('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'Not found' } });
  });

  it('accepts a body of exactly 64 KB', async () => {
    const body = 'x'.repeat(64 * 1024);
    for (const headers of [{}, { 'content-length': String(body.length) }]) {
      expect((await setup().app.request('/nope', { method: 'POST', body, headers })).status).toBe(404);
    }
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

});
