import { Hono } from 'hono';
import { safeError } from './errors.js';

export function healthRoutes(db) {
  return new Hono()
    .get('/', (c) => c.json({ status: 'ok' }))
    .get('/ready', async (c) => {
      try {
        await db.query('select 1');
        return c.json({ status: 'ok' });
      } catch (error) {
        console.error('[health] database not ready:', safeError(error));
        return c.json({ status: 'unavailable' }, 503);
      }
    });
}
