import { ApiError } from '../server/api-error';
import { toSafeError } from './safe-error';
import { findSession, type Session } from './server';

type Handler = (request: Request, session: Session) => Response | Promise<Response>;

const errorResponse = ({ status, code }: ApiError) => Response.json({ code }, { status });

/** Każdy rzucony stąd błąd jest już oczyszczony. */
async function respond(request: Request, handler: Handler): Promise<Response> {
  const session = await findSession(request.headers);
  if (!session) return errorResponse(new ApiError(401, 'UNAUTHORIZED'));
  try {
    return await handler(request, session);
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error);
    throw toSafeError(error);
  }
}

/**
 * Dla API gry: bez ważnej sesji odpowiada 401 i nie woła `handler`. Nieoczekiwane błędy dają 500,
 * a szczegóły trafiają tylko do logu. Odpowiedzi są prywatne, więc nic ich nie zapamiętuje.
 */
export function withSession(handler: Handler) {
  return async (request: Request): Promise<Response> => {
    const response = await respond(request, handler).catch((error: unknown) => {
      console.error('[API]', error);
      return errorResponse(new ApiError(500, 'INTERNAL_ERROR'));
    });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  };
}
