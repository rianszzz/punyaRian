export const errorBody = (code: string, message: string) => ({ error: { code, message } });

/**
 * What is safe to log about an error: type, code and stack frames. Messages and
 * other properties are dropped because they can echo emails, tokens or coordinates.
 */
export function safeError(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const code = (error as { code?: unknown }).code;
  const frames = error.stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? [];
  return [`${error.name}${typeof code === 'string' ? ` [${code}]` : ''}`, ...frames].join('\n');
}
