// The real migrations, SQL and transaction code on an in-process Postgres. Only the session
// lookup is faked: "x-user: u1" means signed in as u1.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { envSchema, parseEnv } from '../src/env.js';
import { newInviteCode } from '../src/basecamps.js';
import { contributorTag } from '../src/contributions.js';
import { wibDay } from '../src/days.js';
import { rateLimit } from '../src/guards.js';
import { testDatabase } from './db.js';
import { validEnv } from './fixtures.js';

const env = parseEnv(envSchema, validEnv);
// A fixed clock (12:00 WIB), so no test can straddle WIB midnight.
const NOW = new Date('2026-12-04T05:00:00Z');
let pg;
let db;
let connections;

const auth = {
  api: {
    getSession: async ({ headers }) => {
      const [user] = await db.query('select id, name, email from "user" where id = $1', [headers.get('x-user')]);
      return { headers: new Headers(), response: user ? { user } : null };
    },
    signOut: async () => ({ headers: new Headers({ 'set-cookie': 'session=; Max-Age=0' }) }),
  },
};

let app;

const addUser = (id) =>
  db.query('insert into "user" (id, name, email, "emailVerified") values ($1, $1, $2, true) on conflict do nothing', [
    id,
    `${id}@example.com`,
  ]);

beforeAll(async () => {
  ({ pg, db, connections } = await testDatabase(env.DATABASE_URL));
}, 60_000);
afterAll(() => pg.close());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  await pg.exec('truncate "user" cascade');
  for (const id of ['coord', 'u1', 'u2', 'u3', 'outsider']) await addUser(id);
  connections.length = 0;
  app = createApp({ auth, db, env }); // fresh rate limit windows
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  // A client must never go back to the pool inside a transaction.
  for (const statements of connections) {
    expect(statements.at(-1)).toBe('release');
    expect(statements.at(-2)).toMatch(/^(commit|rollback)$/i);
  }
});

async function call(method, path, { user, body, headers } = {}) {
  const res = await app.request(path, {
    method,
    headers: { origin: env.APP_URL, 'content-type': 'application/json', ...(user && { 'x-user': user }), ...headers },
    ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  return { status: res.status, headers: res.headers, json: await res.json() };
}

const today = () => wibDay();
const daysAgo = (n) => wibDay(Date.now() - n * 86_400_000);
const item = (over = {}) => ({ day: today(), hour: 8, areaCell: '-6.37,106.83', band: 'yellow', ...over });

const create = async (user = 'coord', name = 'Pangkalan') =>
  (await call('POST', '/api/basecamps', { user, body: { name } })).json;
const join = (user, inviteCode) => call('POST', '/api/basecamps/join', { user, body: { inviteCode } });
const share = (user, basecampId, items = [item()]) =>
  call('POST', '/api/contributions', { user, body: { basecampId, items } });
const summary = (id, user = 'coord') => call('GET', `/api/basecamps/${id}/summary`, { user });
const count = async (table) => (await db.query(`select count(*)::int as n from ${table}`))[0].n;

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
      id: 'u1',
      name: 'u1',
      email: 'u1@example.com',
      memberships: [{ id, name: 'Pangkalan' }],
      coordinated: [],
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

  it.each([
    {},
    { name: '' },
    { name: '   ' },
    { name: 'x'.repeat(61) },
    { name: 'a\u0000b' },
    { name: 'ok', extra: 1 },
  ])('rejects the basecamp body %j', async (body) => {
    expect(await call('POST', '/api/basecamps', { user: 'coord', body })).toMatchObject({
      status: 400,
      json: { error: { code: 'invalid_request' } },
    });
  });
});

describe('authorisation', () => {
  const writes = [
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
    ]) {
      expect(await share(user, basecampId)).toMatchObject({ status: 404, json: { error: { code: 'not_found' } } });
    }
    expect(await count('contribution')).toBe(0);
  });
});

describe('contribution validation', () => {
  it('uses the WIB calendar date: today to 30 days back', async () => {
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
    const rows = (n) =>
      Array.from({ length: n }, (_, i) =>
        item({ hour: i % 24, areaCell: `-6.${String(i).padStart(2, '0').slice(-2)},106.${80 + Math.floor(i / 100)}` }),
      );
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
    expect(
      (await share('u1', id, [item({ band: 'green' }), item({ band: 'red' }), item({ band: 'yellow' })])).json,
    ).toEqual({ accepted: 1 });
    // Repeated upload with a better band must not improve the stored one.
    expect((await share('u1', id, [item({ band: 'green' })])).status).toBe(200);
    const rows = await db.query('select * from contribution');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ band: 'red', contributor_tag: contributorTag(env.CONTRIB_SECRET, 'u1', today()) });
    expect(JSON.stringify(rows)).not.toContain('u1');
    // And a worse band replaces it.
    await share('u2', id, [item({ band: 'green' })]);
    await share('u2', id, [item({ band: 'yellow' })]);
    expect((await db.query('select band from contribution order by band')).map((r) => r.band)).toEqual([
      'red',
      'yellow',
    ]);
  });
});

describe('contributor tag', () => {
  // Stored rows can only be withdrawn while this exact value keeps coming out.
  it('is HMAC-SHA256(secret, "userId:day")', () => {
    expect(contributorTag('b'.repeat(32), 'u1', '2026-12-04')).toBe(
      '65775fea31193d4c32ac6bafb0cce27343cd058430c177c53bc82f09c5cd9db8',
    );
  });
});

describe('transactions', () => {
  // PGlite has one session, so two requests cannot be raced here: check the locks that are taken.
  it.each([
    ['an upload', 'share', (id) => share('u1', id)],
    ['a withdrawal', 'update', () => call('DELETE', '/api/contributions', { user: 'u1' })],
    ['an account deletion', 'update', () => call('DELETE', '/api/me', { user: 'u1' })],
  ])('%s is one transaction that first locks the user row for %s', async (_, mode, action) => {
    const { id } = await team();
    connections.length = 0;
    expect((await action(id)).status).toBe(200);
    expect(connections).toHaveLength(1);
    const [begin, lock] = connections[0];
    expect(begin).toBe('begin');
    expect(lock).toMatch(new RegExp(`from "user"[^]*\\bfor ${mode}\\b`));
    expect(connections[0].at(-2)).toBe('commit');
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
      basecamp: { id, name: 'Pangkalan' },
      minContributors: 3,
      from: daysAgo(30),
      to: today(),
      cells: [],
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

    expect(await call('DELETE', '/api/contributions', { user: 'u1' })).toMatchObject({
      status: 200,
      json: { deletedContributions: 4 },
    });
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

  it('deletes contributions before the user, so the cascade cannot swallow the count', async () => {
    const { id, inviteCode } = await create();
    await join('coord', inviteCode);
    await share('coord', id);
    expect((await call('DELETE', '/api/me', { user: 'coord' })).json).toEqual({ deletedContributions: 1 });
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
    ['POST', '/api/basecamps', { name: 'x' }, 5, 60],
    ['POST', '/api/basecamps/join', { inviteCode: 'AAAAAAAAAA' }, 10, 15],
    ['POST', '/api/contributions', {}, 30, 10],
    ['DELETE', '/api/contributions', undefined, 10, 10],
    ['DELETE', '/api/me', undefined, 5, 10],
  ])('rate limits %s %s per user', async (method, path, body, max, minutes) => {
    const hit = async (user = 'u1') => {
      await addUser(user); // DELETE /api/me removes it
      return call(method, path, { user, body });
    };
    for (let i = 0; i < max; i++) expect((await hit()).status).not.toBe(429);
    const limited = await hit();
    expect(limited).toMatchObject({ status: 429, json: { error: { code: 'rate_limited' } } });
    expect(limited.headers.get('retry-after')).toBe(String(minutes * 60));
    expect((await hit('u2')).status).not.toBe(429);
    vi.setSystemTime(NOW.getTime() + minutes * 60_000 - 1);
    expect((await hit()).status).toBe(429);
    vi.setSystemTime(NOW.getTime() + minutes * 60_000);
    expect((await hit()).status).not.toBe(429);
  });

  it('drops only expired rate limit windows once 10 000 users have one', async () => {
    const limiter = rateLimit(1, 1);
    const allowed = async (id) => {
      let passed = false;
      const c = { var: { user: { id } }, header: () => {}, json: () => {} };
      await limiter(c, async () => (passed = true));
      return passed;
    };
    for (let i = 0; i < 9_999; i++) await allowed(`old-${i}`);
    vi.setSystemTime(NOW.getTime() + 30_000);
    await allowed('live');
    vi.setSystemTime(NOW.getTime() + 70_000);
    // Memory is not visible through the API, so watch the deletes.
    const deletes = vi.spyOn(Map.prototype, 'delete');
    await allowed('new');
    expect(deletes.mock.calls.filter(([key]) => String(key).startsWith('old-'))).toHaveLength(9_999);
    expect(await allowed('live')).toBe(false);
  });

  it('logs no ids, codes or coordinates when a query fails', async () => {
    const { id } = await team();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const query = pg.query.bind(pg);
    vi.spyOn(pg, 'query').mockImplementation(async (sql, params) => {
      if (sql.includes('insert into contribution')) {
        throw new Error('Key (user_id)=(u1) -6.37,106.83 u1@example.com');
      }
      return query(sql, params);
    });
    expect((await share('u1', id)).status).toBe(500);
    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toContain('/api/contributions');
    for (const secret of [id, '106.83', '(u1)', 'u1@example.com']) expect(logged).not.toContain(secret);
  });
});
