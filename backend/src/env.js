import { z } from 'zod';

export const isLocalHost = (hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

const required = z.string({ error: 'is required' });
const secret = required.min(32, 'must be at least 32 characters');

export const envSchema = z.object({
  DATABASE_URL: required
    .pipe(z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// URL' }))
    .refine((v) => URL.parse(v)?.port !== '6543', 'must use the session pooler (port 5432), not port 6543'),
  BETTER_AUTH_SECRET: secret,
  CONTRIB_SECRET: secret,
  GOOGLE_CLIENT_ID: required,
  GOOGLE_CLIENT_SECRET: secret,
  APP_URL: required
    .pipe(z.url({ protocol: /^https?$/, error: 'must be an http(s) URL' }))
    .refine((v) => {
      const url = URL.parse(v);
      return !!url && (url.protocol === 'https:' || isLocalHost(url.hostname));
    }, 'must use https unless the host is localhost')
    .refine((v) => {
      const url = URL.parse(v);
      return !!url && url.href === `${url.origin}/`;
    }, 'must be an origin only, without path, query or credentials')
    .transform((v) => new URL(v).origin),
  PORT: z.coerce.number().int().min(1).max(65535, 'must be a port number').default(3000),
});

/** Throws an Error naming each bad variable. Never includes values. */
export function parseEnv(schema, source) {
  // An empty variable (`NAME=`) counts as not set.
  const set = Object.fromEntries(Object.entries(source).filter(([, v]) => v?.trim()));
  const result = schema.safeParse(set);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment:\n${[...new Set(problems)].join('\n')}`);
}

/** For entry points: print the problem and stop. */
export function loadEnv(schema) {
  try {
    return parseEnv(schema, process.env);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
