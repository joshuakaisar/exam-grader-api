import type { Context } from 'hono';
import type { ErrorResponse } from '../types';

export function errorResponse(c: Context, status: number, error: string, details?: unknown) {
  const body: ErrorResponse = { error };
  if (details !== undefined) {
    body.details = details;
  }
  return c.json(body, status as any);
}

export function notFound(c: Context, resource = 'Resource') {
  return errorResponse(c, 404, `${resource} not found`);
}

export function badRequest(c: Context, details?: unknown) {
  return errorResponse(c, 400, 'Bad request', details);
}
