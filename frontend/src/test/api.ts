import { vi } from 'vitest';
import type { Me } from '../data/api';

export const ME: Me = {
  id: 'u1',
  name: 'Budi',
  email: 'budi@example.com',
  memberships: [{ id: 'b1', name: 'Basecamp Contoh' }],
  coordinated: [],
};

/** [status, JSON body]. 'offline' makes fetch reject, as without a network. */
export type Answer = [number, unknown] | 'offline';
export const unauthorized: Answer = [401, { error: { code: 'unauthorized', message: 'Login required' } }];

/** A fake `fetch`. Routes are keyed "METHOD /api/path" and may be changed while the test runs. */
export function fakeApi(routes: Record<string, Answer | ((body: any) => Answer)>) {
  const calls: { key: string; body: any; headers: Record<string, string> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${url}`;
      const body = init.body ? JSON.parse(init.body as string) : undefined;
      calls.push({ key, body, headers: (init.headers ?? {}) as Record<string, string> });
      const route = routes[key];
      if (route === undefined) throw new Error(`unexpected request ${key}`);
      const answer = typeof route === 'function' ? route(body) : route;
      if (answer === 'offline') throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(answer[1]), { status: answer[0] });
    }),
  );
  return { routes, calls, keys: () => calls.map((call) => call.key) };
}
