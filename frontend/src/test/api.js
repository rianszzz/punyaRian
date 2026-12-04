import { vi } from 'vitest';

export const ME = {
  id: 'u1',
  name: 'Budi',
  email: 'budi@example.com',
  memberships: [{ id: 'b1', name: 'Basecamp Contoh' }],
  coordinated: [],
};

export const unauthorized = [401, { error: { code: 'unauthorized', message: 'Login required' } }];

/**
 * A fake `fetch`. Routes are keyed "METHOD /api/path" and may be changed while the test runs. An answer
 * is [status, JSON body], or 'offline' to make fetch reject as without a network.
 */
export function fakeApi(routes) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      const key = `${init.method ?? 'GET'} ${url}`;
      const body = init.body ? JSON.parse(init.body) : undefined;
      calls.push({ key, body, headers: init.headers ?? {} });
      const route = routes[key];
      if (route === undefined) throw new Error(`unexpected request ${key}`);
      const answer = typeof route === 'function' ? route(body) : route;
      if (answer === 'offline') throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(answer[1]), { status: answer[0] });
    }),
  );
  return { routes, calls, keys: () => calls.map((call) => call.key) };
}
