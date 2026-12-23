import { getAuth } from '../../../../auth/server';

/** Reszta API Better Auth (np. zmiana konta) jest zamknięta, dopóki gra jej nie potrzebuje. */
const ALLOWED_PATHS = new Set([
  '/api/auth/sign-up/email',
  '/api/auth/sign-in/email',
  '/api/auth/sign-out',
]);

export async function POST(request: Request): Promise<Response> {
  if (!ALLOWED_PATHS.has(new URL(request.url).pathname)) {
    return Response.json({ code: 'NOT_FOUND' }, { status: 404 });
  }
  return getAuth().handler(request);
}
