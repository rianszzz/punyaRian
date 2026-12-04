import { describe, expect, it } from 'vitest';
import { trustedOrigins } from '../src/auth.js';
import { poolConfig } from '../src/db/pool.js';
import { envSchema, parseEnv } from '../src/env.js';
import { validEnv } from './fixtures.js';

const parse = (override: Record<string, string | undefined>) => parseEnv(envSchema, { ...validEnv, ...override });
const failure = (override: Record<string, string | undefined>) => {
  try {
    parse(override);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected the environment to be rejected');
};

describe('env', () => {
  it('accepts a valid environment, defaults PORT and normalises APP_URL', () => {
    expect(parse({ APP_URL: 'https://breathsafe.web.id/', PORT: '' })).toMatchObject({
      APP_URL: 'https://breathsafe.web.id',
      PORT: 3000,
    });
  });

  it.each(Object.keys(validEnv))('names %s when it is missing or empty', (name) => {
    expect(failure({ [name]: undefined })).toContain(`${name}: is required`);
    expect(failure({ [name]: '' })).toContain(`${name}: is required`);
  });

  it.each(['BETTER_AUTH_SECRET', 'CONTRIB_SECRET', 'GOOGLE_CLIENT_SECRET'])(
    'rejects a %s shorter than 32 characters without printing it',
    (name) => {
      const message = failure({ [name]: 'short-secret-value' });
      expect(message).toContain(`${name}: must be at least 32 characters`);
      expect(message).not.toContain('short-secret-value');
    },
  );

  it.each([
    ['DATABASE_URL', 'not-a-url-hunter2'],
    ['DATABASE_URL', 'postgres://u:hunter2@db.example.com:6543/postgres'],
    ['APP_URL', 'http://hunter2.example.com'],
    ['APP_URL', 'https://example.com/hunter2'],
    ['PORT', 'hunter2'],
  ])('rejects a bad %s without printing it', (name, value) => {
    const message = failure({ [name]: value });
    expect(message).toContain(`${name}:`);
    expect(message).not.toContain('hunter2');
  });

  it('trusts the Vite dev origin only when APP_URL is localhost', () => {
    expect(trustedOrigins('http://localhost:8080')).toEqual(['http://localhost:8080', 'http://localhost:5173']);
    expect(trustedOrigins('https://breathsafe.web.id')).toEqual(['https://breathsafe.web.id']);
  });
});

describe('database pool config', () => {
  const remote = 'postgres://u:p@aws-0-x.pooler.supabase.com:5432/postgres';

  it('verifies TLS for remote hosts and keeps URL parameters from overriding it', () => {
    const config = poolConfig(`${remote}?sslmode=require`);
    expect(config.ssl).toEqual({ rejectUnauthorized: true });
    expect(config.connectionString).not.toContain('sslmode');
    expect(config.max).toBe(5);
    expect(poolConfig(`${remote}?sslmode=disable`).ssl).toEqual({ rejectUnauthorized: true });
  });

  it('allows an explicit opt-out of verification and no TLS on localhost', () => {
    expect(poolConfig(`${remote}?sslmode=no-verify`).ssl).toEqual({ rejectUnauthorized: false });
    expect(poolConfig('postgres://u:p@localhost:5432/postgres').ssl).toBe(false);
  });
});
