import { findSession, type Session } from './server';

/** Dla API gry: bez ważnej sesji odpowiada 401 i nie woła `handler`. */
export function withSession(
  handler: (request: Request, session: Session) => Response | Promise<Response>,
) {
  return async (request: Request): Promise<Response> => {
    const session = await findSession(request.headers);
    if (!session) return Response.json({ code: 'UNAUTHORIZED' }, { status: 401 });
    return handler(request, session);
  };
}
