import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { isLocalHost, type Env } from './env.js';
import { safeError } from './errors.js';

export function trustedOrigins(appUrl: string): string[] {
  return isLocalHost(new URL(appUrl).hostname) ? [appUrl, 'http://localhost:5173'] : [appUrl];
}

/** First line only, with emails and URL query strings (OAuth code, state, tokens) removed. */
export function redact(message: string): string {
  return (message.split('\n')[0] ?? '').replace(/\?\S*/g, '?[redacted]').replace(/[^\s"'():=]+@[^\s"'():]+/g, '[email]');
}

export function createAuth(env: Env, database: BetterAuthOptions['database']) {
  return betterAuth({
    appName: 'BreathSafe',
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    database,
    trustedOrigins: trustedOrigins(env.APP_URL),
    socialProviders: {
      google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    },
    account: { encryptOAuthTokens: true },
    // NF-03: Google tokens never reach the browser. /list-sessions would expose session tokens to scripts.
    disabledPaths: ['/get-access-token', '/refresh-token', '/account-info', '/list-sessions'],
    // Without this, better-auth only rate limits when NODE_ENV=production.
    rateLimit: { enabled: true },
    advanced: {
      useSecureCookies: env.APP_URL.startsWith('https:'),
      ipAddress: { ipAddressHeaders: ['x-real-ip'] },
    },
    telemetry: { enabled: false },
    // Unexpected errors reach app.onError instead of being dumped to the console by the router.
    onAPIError: { throw: true },
    logger: {
      level: 'warn',
      log: (level, message: unknown, ...args: unknown[]) => {
        const text = typeof message === 'string' ? redact(message) : safeError(message);
        console[level](`[auth] ${text}`, ...args.filter((a) => a instanceof Error).map(safeError));
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
