import { runCommand } from '@osada/db';
import { withSession } from '../../../auth/api';
import { getDb, getMarketSeed } from '../../../auth/server';
import {
  type CommandRejection,
  type CommandResponse,
  commandRequestSchema,
} from '../../../game/farm-api';
import { requestClock } from '../../../server/clock';
import { readJsonBody } from '../../../server/json-body';
import { marketFactorsAt, quoteMarket } from '../../../server/market';

export const POST = withSession(async (request, { user }) => {
  const clock = requestClock(request);
  const body = await readJsonBody(request, commandRequestSchema);
  const seed = getMarketSeed();
  const { error, snapshot, sale } = await runCommand(getDb(), user.id, body, clock, (now) =>
    marketFactorsAt(seed, now),
  );

  if (error !== null) {
    const rejection: CommandRejection = { code: error, ...snapshot };
    const outdated = error === 'FARM_CHANGED' || error === 'STALE_REVISION';
    return Response.json(rejection, { status: outdated ? 409 : 422 });
  }
  const response: CommandResponse = {
    ...snapshot,
    ...(sale && { sale }),
    ...(body.command.type === 'sell' && { market: quoteMarket(seed, snapshot) }),
  };
  return Response.json(response);
});
