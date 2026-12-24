import { runCommand } from '@osada/db';
import { withSession } from '../../../auth/api';
import { getDb } from '../../../auth/server';
import {
  type CommandRejection,
  commandRequestSchema,
  type FarmResponse,
} from '../../../game/farm-api';
import { requestClock } from '../../../server/clock';
import { readJsonBody } from '../../../server/json-body';

export const POST = withSession(async (request, { user }) => {
  const clock = requestClock(request);
  const command = await readJsonBody(request, commandRequestSchema);
  const { error, snapshot } = await runCommand(getDb(), user.id, command, clock);

  if (error === null) return Response.json(snapshot satisfies FarmResponse);
  const rejection: CommandRejection = { code: error, ...snapshot };
  return Response.json(rejection, { status: error === 'STALE_REVISION' ? 409 : 422 });
});
