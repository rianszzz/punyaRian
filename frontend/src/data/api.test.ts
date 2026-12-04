import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, ME, unauthorized } from '../test/api';
import {
  ApiError,
  deleteAccount,
  returningFromGoogle,
  sendContributions,
  signInWithGoogle,
  signOut,
  withdrawContributions,
} from './api';
import { session } from './session';

afterEach(() => vi.unstubAllGlobals());

const row = { day: '2026-12-04', hour: 7, areaCell: '-6.37,106.83', band: 'green' as const };

describe('api client', () => {
  it('declares JSON on every write, also without a body', async () => {
    const api = fakeApi({
      'DELETE /api/me': [200, { deletedContributions: 1 }],
      'DELETE /api/contributions': [200, { deletedContributions: 0 }],
      'POST /api/auth/sign-out': [200, { success: true }],
    });
    await deleteAccount();
    await withdrawContributions();
    await signOut();
    expect(api.calls.map((c) => c.headers['content-type'])).toEqual(Array(3).fill('application/json'));
    expect(api.calls.map((c) => c.body)).toEqual([undefined, undefined, {}]);
  });

  it.each([
    [[403, { error: { code: 'forbidden_origin', message: 'Origin not allowed' } }], 403, 'forbidden_origin'],
    [[400, { code: 'BAD_REQUEST', message: 'Invalid' }], 400, 'BAD_REQUEST'], // better-auth's shape
    [[429, { message: 'Too many requests' }], 429, 'http_error'],
    [[200, null], 200, 'bad_response'],
    ['offline', 0, 'offline'],
  ] as const)('turns %j into an ApiError', async (answer, status, code) => {
    fakeApi({ 'POST /api/auth/sign-out': answer as never });
    const error = await signOut().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status, code });
  });

  it('sends at most 500 rows per request', async () => {
    const api = fakeApi({ 'POST /api/contributions': (body) => [200, { accepted: body.items.length }] });
    expect(await sendContributions('b1', Array(1001).fill(row))).toBe(1001);
    expect(api.calls.map((c) => c.body.items.length)).toEqual([500, 500, 1]);
    expect(api.calls[0]!.body).toMatchObject({ basecampId: 'b1' });
  });

  it('goes to the URL the server returns, and remembers the trip', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { assign });
    const api = fakeApi({
      'POST /api/auth/sign-in/social': [200, { url: 'https://accounts.google.com/o/oauth2/auth?x=1', redirect: true }],
    });
    await signInWithGoogle('/komunitas');
    expect(api.calls[0]!.body).toEqual({ provider: 'google', callbackURL: '/komunitas', errorCallbackURL: '/komunitas' });
    expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/auth?x=1');
    expect(returningFromGoogle()).toBe(true);
  });

  it.each([{}, { url: 'javascript:alert(1)' }])('does not leave for %j', async (body) => {
    const assign = vi.fn();
    vi.stubGlobal('location', { assign });
    fakeApi({ 'POST /api/auth/sign-in/social': [200, body] });
    await expect(signInWithGoogle('/komunitas')).rejects.toThrow();
    expect(assign).not.toHaveBeenCalled();
    expect(returningFromGoogle()).toBe(false);
  });
});

describe('session', () => {
  it('follows the server, and keeps what it knew while offline', async () => {
    const api = fakeApi({ 'GET /api/me': 'offline' });
    await session.refresh();
    expect(session.get()).toEqual({ status: 'error' });
    api.routes['GET /api/me'] = [200, ME];
    await session.refresh();
    expect(session.get()).toEqual({ status: 'in', me: ME });
    api.routes['GET /api/me'] = 'offline';
    await session.refresh();
    expect(session.get().status).toBe('in');
    api.routes['GET /api/me'] = unauthorized;
    await session.refresh();
    expect(session.get()).toEqual({ status: 'out', expired: true });
  });

  it('is not signed in again by an answer that was already on its way', async () => {
    fakeApi({ 'GET /api/me': [200, ME] });
    const late = session.refresh();
    session.end();
    await late;
    expect(session.get()).toEqual({ status: 'out' });
  });
});
