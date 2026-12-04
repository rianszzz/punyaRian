// The real migrations and the real SQL on an in-process Postgres (PGlite, dev only). Only the
// session lookup is faked: "x-user: u1" means signed in as u1.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import type { Auth } from '../src/auth.js';
import type { Db, Query } from '../src/db/pool.js';
import { envSchema, parseEnv } from '../src/env.js';
import { newInviteCode } from '../src/services/basecamps.js';
import { contributorTag } from '../src/services/contributions.js';
import { wibDay } from '../src/services/days.js';
import { validEnv } from './fixtures.js';

const env = parseEnv(envSchema, validEnv);
const pg = new PGlite();
const on = (target: Pick<PGlite, 'query'>): Query =>
  async <Row>(sql: string, params?: unknown[]) => (await target.query<Row>(sql, params)).rows;
const db: Db = { query: on(pg), transaction: (work) => pg.transaction((tx) => work(on(tx))) };

const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const [user] = await db.query('select id, name, email from "user" where id = $1', [headers.get('x-user')]);
      return { headers: new Headers(), response: user ? { user } : null };
    },
    signOut: async () => ({ headers: new Headers({ 'set-cookie': 'session=; Max-Age=0' }) }),
  },
} as unknown as Auth;

let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  for (const name of ['001_auth.sql', '002_community.sql']) {
    await pg.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
}, 60_000);
afterAll(() => pg.close());

beforeEach(async () => {
  await pg.exec('truncate "user" cascade');
  for (const id of ['coord', 'u1', 'u2', 'u3', 'outsider']) {
    await db.query('insert into "user" (id, name, email, "emailVerified") values ($1, $1, $2, true)', [id, `${id}@example.com`]);
  }
  app = createApp({ auth, db, env, pingDb: async () => {} }); // fresh rate limit windows
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Options = { user?: string; body?: unknown; headers?: Record<string, string> };
async function call(method: string, path: string, { user, body, headers }: Options = {}) {
  const res = await app.request(path, {
    method,
    headers: { origin: env.APP_URL, 'content-type': 'application/json', ...(user && { 'x-user': user }), ...headers },
    ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  return { status: res.status, headers: res.headers, json: (await res.json()) as any };
}

const today = () => wibDay();
const daysAgo = (n: number) => wibDay(Date.now() - n * 86_400_000);
const item = (over: object = {}) => ({ day: today(), hour: 8, areaCell: '-6.37,106.83', band: 'yellow', ...over });

const create = async (user = 'coord', name = 'Pangkalan') =>
  (await call('POST', '/api/basecamps', { user, body: { name } })).json as { id: string; inviteCode: string };
const join = (user: string, inviteCode: string) => call('POST', '/api/basecamps/join', { user, body: { inviteCode } });
const share = (user: string, basecampId: string, items: object[] = [item()]) =>
  call('POST', '/api/contributions', { user, body: { basecampId, items } });
const summary = (id: string, user = 'coord') => call('GET', `/api/basecamps/${id}/summary`, { user });
const count = async (table: string) => (await db.query<{ n: number }>(`select count(*)::int as n from ${table}`))[0]!.n;

/** A basecamp coordinated by coord with u1, u2 and u3 as members. */
async function team() {
  const basecamp = await create();
  for (const user of ['u1', 'u2', 'u3']) await join(user, basecamp.inviteCode);
  return basecamp;
}

describe('basecamps', () => {
  it('creates with a random code, joins once, and lists both roles in /api/me', async () => {
    const created = await call('POST', '/api/basecamps', { user: 'coord', body: { name: '  Pangkalan  ' } });
    expect(created.status).toBe(201);
    const { id, inviteCode } = created.json;
    expect(created.json).toEqual({ id, name: 'Pangkalan', inviteCode: expect.stringMatching(/^[2-9A-HJ-NP-Z]{10}$/) });
    expect(new Set(Array.from({ length: 500 }, newInviteCode)).size).toBe(500);

    // Typed by hand: lower case, spaces and a dash are forgiven.
    const typed = `${inviteCode.slice(0, 5)}-${inviteCode.slice(5)} `.toLowerCase();
    for (const attempt of [typed, inviteCode]) {
      expect(await join('u1', attempt)).toMatchObject({ status: 200, json: { id, name: 'Pangkalan' } });
    }
    expect(await count('membership')).toBe(1);

    expect((await call('GET', '/api/me', { user: 'u1' })).json).toEqual({
      id: 'u1', name: 'u1', email: 'u1@example.com', memberships: [{ id, name: 'Pangkalan' }], coordinated: [],
    });
    expect((await call('GET', '/api/me', { user: 'coord' })).json).toMatchObject({
      memberships: [], // creating a basecamp does not make the coordinator a contributor
      coordinated: [{ id, name: 'Pangkalan', inviteCode }],
    });
  });

  it('answers unknown and malformed invite codes the same way', async () => {
    for (const code of ['AAAAAAAAAA', 'short', 'AAAAA\u0000AAAA', "' or 1=1 --"]) {
      expect(await join('u1', code)).toMatchObject({ status: 404, json: { error: { code: 'invalid_code' } } });
    }
  });

  it.each([{}, { name: '' }, { name: '   ' }, { name: 'x'.repeat(61) }, { name: 'a\u0000b' }, { name: 'ok', extra: 1 }])(
    'rejects the basecamp body %j',
    async (body) => {
      expect(await call('POST', '/api/basecamps', { user: 'coord', body })).toMatchObject({
        status: 400,
        json: { error: { code: 'invalid_request' } },
      });
    },
  );
});

describe('authorisation', () => {
  const writes: [string, string][] = [
    ['POST', '/api/basecamps'],
    ['POST', '/api/basecamps/join'],
    ['POST', '/api/contributions'],
    ['DELETE', '/api/contributions'],
    ['DELETE', '/api/me'],
  ];

  it.each([...writes, ['GET', '/api/me'], ['GET', '/api/basecamps/00000000-0000-4000-8000-000000000000/summary']])(
    '%s %s needs a session',
    async (method, path) => {
      expect((await call(method, path)).status).toBe(401);
    },
  );

  it.each(writes)('%s %s refuses a foreign or missing origin and non-JSON content', async (method, path) => {
    for (const origin of ['https://evil.example', 'null', '', `${env.APP_URL}.evil.example`]) {
      expect(await call(method, path, { user: 'u1', headers: { origin } })).toMatchObject({
        status: 403,
        json: { error: { code: 'forbidden_origin' } },
      });
    }
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', '']) {
      expect((await call(method, path, { user: 'u1', headers: { 'content-type': type } })).status).toBe(415);
    }
    expect(await count('"user"')).toBe(5);
    expect(await count('basecamp')).toBe(0);
  });

  it('shows the summary to the coordinator of that basecamp only, without revealing which ids exist', async () => {
    const mine = await team();
    const theirs = await create('outsider', 'Lain');
    expect((await summary(mine.id)).status).toBe(200);

    const refusals = [
      await summary(mine.id, 'u1'), // member
      await summary(mine.id, 'outsider'), // coordinator of another basecamp
      await summary(theirs.id), // not theirs
      await summary('00000000-0000-4000-8000-000000000000'), // does not exist
      await summary('not-a-uuid'),
    ];
    for (const refusal of refusals) {
      expect(refusal.status).toBe(404);
      expect(refusal.json).toEqual({ error: { code: 'not_found', message: 'Basecamp not found' } });
    }
  });

  it('accepts contributions from members only', async () => {
    const { id } = await team();
    for (const [user, basecampId] of [
      ['outsider', id],
      ['coord', id], // coordinating is not membership
      ['u1', '00000000-0000-4000-8000-000000000000'],
    ] as const) {
      expect(await share(user, basecampId)).toMatchObject({ status: 404, json: { error: { code: 'not_found' } } });
    }
    expect(await count('contribution')).toBe(0);
  });
});

describe('contribution validation', () => {
  it('uses the WIB calendar date: today to 30 days back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T17:30:00Z')); // 00:30 on 5 December in WIB
    expect(wibDay()).toBe('2026-12-05');
    const { id } = await team();
    for (const day of ['2026-12-05', '2026-11-05']) expect((await share('u1', id, [item({ day })])).status).toBe(200);
    for (const day of ['2026-12-06', '2026-11-04']) expect((await share('u1', id, [item({ day })])).status).toBe(400);
  });

  it.each([
    { day: '2026-13-01' },
    { day: '2026-12-04T00:00:00Z' },
    { hour: 24 },
    { hour: -1 },
    { hour: 8.5 },
    { hour: '8' },
    { areaCell: '-6.4,106.8' },
    { areaCell: '-6.37123,106.83456' },
    { areaCell: '-6.37, 106.83' },
    { areaCell: '91.00,106.83' },
    { areaCell: '-6.37,181.00' },
    { band: 'purple' },
    { band: undefined },
    { pm25: 80 },
    { name: 'u1' },
  ])('rejects an item with %j, storing nothing from the request', async (over) => {
    const { id } = await team();
    const res = await share('u1', id, [item(), item(over)]);
    expect(res.status).toBe(400);
    expect(res.json.error.message).toMatch(/^Invalid request: items\.1/);
    expect(await count('contribution')).toBe(0);
  });

  it('caps the rows per request and rejects broken bodies', async () => {
    const { id } = await team();
    const rows = (n: number) => Array.from({ length: n }, (_, i) => item({ hour: i % 24, areaCell: `-6.${String(i).padStart(2, '0').slice(-2)},106.${80 + Math.floor(i / 100)}` }));
    expect(await share('u1', id, rows(500))).toMatchObject({ status: 200, json: { accepted: 500 } });
    expect((await share('u1', id, rows(501))).status).toBe(400);
    expect((await share('u1', id, [])).status).toBe(400);
    expect((await call('POST', '/api/contributions', { user: 'u1', body: '{"basecampId":' })).status).toBe(400);
    expect((await share('u1', 'x')).status).toBe(400);
  });

  it('stores one spelling per cell', async () => {
    const { id } = await team();
    // toFixed(2) writes "-0.00" just south of the equator.
    await share('u1', id, [item({ areaCell: '-0.00,109.33' }), item({ areaCell: '0.00,109.33' })]);
    await share('u2', id, [item({ areaCell: '00.00,109.33' })]);
    expect(await db.query('select distinct area_cell from contribution')).toEqual([{ area_cell: '0.00,109.33' }]);
    expect(await count('contribution')).toBe(2);
  });
});

describe('storage', () => {
  it('keeps no user id, one row per key, and the worst band', async () => {
    const { id } = await team();
    // Duplicates inside one request.
    expect((await share('u1', id, [item({ band: 'green' }), item({ band: 'red' }), item({ band: 'yellow' })])).json).toEqual({ accepted: 1 });
    // Repeated upload with a better band must not improve the stored one.
    expect((await share('u1', id, [item({ band: 'green' })])).status).toBe(200);
    const rows = await db.query<Record<string, unknown>>('select * from contribution');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ band: 'red', contributor_tag: contributorTag(env.CONTRIB_SECRET, 'u1', today()) });
    expect(JSON.stringify(rows)).not.toContain('u1');
    // And a worse band replaces it.
    await share('u2', id, [item({ band: 'green' })]);
    await share('u2', id, [item({ band: 'yellow' })]);
    expect((await db.query('select band from contribution order by band')).map((r: any) => r.band)).toEqual(['red', 'yellow']);
  });
});

describe('privacy threshold', () => {
  it('hides a group with 2 contributors completely and shows it with 3', async () => {
    const { id } = await team();
    await share('u1', id, [item({ band: 'red' })]);
    await share('u2', id, [item({ band: 'red' })]);
    await share('u2', id, [item({ band: 'red' })]); // a duplicate upload is not a third contributor
    const two = await summary(id);
    expect(two.json).toEqual({
      basecamp: { id, name: 'Pangkalan' }, minContributors: 3, from: daysAgo(30), to: today(), cells: [],
    });

    await share('u3', id, [item({ band: 'green' })]);
    expect((await summary(id)).json.cells).toEqual([
      { day: today(), hour: 8, areaCell: '-6.37,106.83', contributors: 3, bands: { green: 1, yellow: 0, red: 2 } },
    ]);
  });

  it('never adds up contributors across days, hours, cells or basecamps', async () => {
    const { id } = await team();
    // One rider on three days has three different tags and must still count as nobody.
    await share('u1', id, [item(), item({ day: daysAgo(1) }), item({ day: daysAgo(2) })]);
    expect(await db.query('select distinct contributor_tag from contribution')).toHaveLength(3);
    // Two others, never in the same group as three.
    await share('u2', id, [item(), item({ day: daysAgo(1), hour: 9 })]);
    await share('u3', id, [item({ day: daysAgo(2), areaCell: '-6.38,106.83' })]);
    const other = await create('outsider', 'Lain');
    await join('u3', other.inviteCode);
    await share('u3', other.id);
    expect((await summary(id)).json.cells).toEqual([]);
  });
});

describe('withdrawal and account deletion', () => {
  async function seeded() {
    const basecamp = await team();
    const items = [item(), item({ day: daysAgo(1) }), item({ day: daysAgo(30), hour: 23 })];
    for (const user of ['u1', 'u2', 'u3']) await share(user, basecamp.id, items);
    return basecamp;
  }

  it('withdraws every day and basecamp of this user only, and reports the count', async () => {
    const { id } = await seeded();
    const other = await create('outsider', 'Lain');
    await join('u1', other.inviteCode);
    await share('u1', other.id);

    expect(await call('DELETE', '/api/contributions', { user: 'u1' })).toMatchObject({ status: 200, json: { deletedContributions: 4 } });
    expect(await count('contribution')).toBe(6);
    expect((await summary(id)).json.cells).toEqual([]);
    expect((await call('DELETE', '/api/contributions', { user: 'u1' })).json).toEqual({ deletedContributions: 0 });
    expect(await count('membership')).toBe(4); // withdrawing is not leaving
  });

  it('withdraws rows older than the upload window too', async () => {
    const { id } = await team();
    const old = daysAgo(200);
    await db.query(
      `insert into contribution (basecamp_id, day, hour, area_cell, band, contributor_tag) values ($1, $2, 1, '1.00,1.00', 'red', $3)`,
      [id, old, contributorTag(env.CONTRIB_SECRET, 'u1', old)],
    );
    expect((await call('DELETE', '/api/contributions', { user: 'u1' })).json).toEqual({ deletedContributions: 1 });
  });

  it('deletes the account: contributions, user and membership, leaving others alone', async () => {
    await seeded();
    const res = await call('DELETE', '/api/me', { user: 'u1' });
    expect(res).toMatchObject({ status: 200, json: { deletedContributions: 3 } });
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect([await count('"user"'), await count('membership'), await count('contribution')]).toEqual([4, 2, 6]);
    expect((await call('GET', '/api/me', { user: 'u1' })).status).toBe(401);
  });

  it('cascades a coordinator account to their basecamp and everything in it', async () => {
    await seeded();
    expect((await call('DELETE', '/api/me', { user: 'coord' })).json).toEqual({ deletedContributions: 0 });
    expect([await count('basecamp'), await count('membership'), await count('contribution')]).toEqual([0, 0, 0]);
  });

  it('removes nothing if deleting the user fails', async () => {
    await seeded();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await pg.exec(`create function boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$;
                   create trigger boom before delete on "user" for each row execute function boom();`);
    try {
      expect((await call('DELETE', '/api/me', { user: 'u1' })).status).toBe(500);
      expect([await count('"user"'), await count('contribution')]).toEqual([5, 9]);
    } finally {
      await pg.exec('drop trigger boom on "user"; drop function boom()');
    }
  });
});

describe('abuse and logging', () => {
  it.each([
    ['POST', '/api/basecamps', { name: 'x' }, 5],
    ['POST', '/api/basecamps/join', { inviteCode: 'AAAAAAAAAA' }, 10],
    ['POST', '/api/contributions', {}, 30],
    ['DELETE', '/api/contributions', undefined, 10],
  ] as const)('rate limits %s %s per user', async (method, path, body, max) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let i = 0; i < max; i++) expect((await call(method, path, { user: 'u1', body })).status).not.toBe(429);
    const limited = await call(method, path, { user: 'u1', body });
    expect(limited).toMatchObject({ status: 429, json: { error: { code: 'rate_limited' } } });
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await call(method, path, { user: 'u2', body })).status).not.toBe(429);
    vi.setSystemTime(Date.now() + 61 * 60_000);
    expect((await call(method, path, { user: 'u1', body })).status).not.toBe(429);
  });

  it('logs no ids, codes or coordinates when a query fails', async () => {
    const { id } = await team();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(pg, 'transaction').mockRejectedValue(new Error('Key (user_id)=(u1) -6.37,106.83 u1@example.com'));
    expect((await share('u1', id)).status).toBe(500);
    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toContain('/api/contributions');
    for (const secret of [id, '106.83', '(u1)', 'u1@example.com']) expect(logged).not.toContain(secret);
  });
});
