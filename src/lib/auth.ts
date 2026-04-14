import { createMiddleware } from 'hono/factory';
import type { Env } from '../types';

export const bearerAuth = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const header = c.req.header('Authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const token = header.slice(7);
  if (token !== c.env.API_SECRET_KEY) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  await next();
});
