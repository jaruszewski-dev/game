import { createUserAppearance } from '@osada/db';
import { withSession } from '../../../auth/api';
import { withSafeErrors } from '../../../auth/safe-error';
import { getDb } from '../../../auth/server';
import { parseAppearance } from '../../../game/character/appearance';

/** Poprawny wygląd zajmuje poniżej 100 bajtów. */
const MAX_BODY_BYTES = 1024;

/** Treść JSON albo `null`, gdy jest za duża lub zepsuta. Nie wczytuje nic ponad limit. */
async function readSmallJson(request: Request): Promise<unknown> {
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    // Wyjście z pętli zamyka strumień, więc reszta treści nie trafia do pamięci.
    for await (const chunk of request.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_BODY_BYTES) return null;
      text += decoder.decode(chunk, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  }
}

/** Zapisuje wygląd z kreatora. Działa raz: istniejącej postaci nie zmienia. */
export const POST = withSession(async (request, { user }) => {
  const appearance = parseAppearance(await readSmallJson(request));
  if (!appearance) return Response.json({ code: 'INVALID_REQUEST' }, { status: 400 });

  const created = await withSafeErrors(() => createUserAppearance(getDb(), user.id, appearance));
  if (!created) return Response.json({ code: 'CHARACTER_EXISTS' }, { status: 409 });
  return new Response(null, { status: 204 });
});
