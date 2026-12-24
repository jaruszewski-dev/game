import { readFarm } from '@osada/db';
import { withSession } from '../../../auth/api';
import { getDb, getMarketSeed } from '../../../auth/server';
import type { MarketResponse } from '../../../game/farm-api';
import { requestClock } from '../../../server/clock';
import { quoteMarket } from '../../../server/market';

export const GET = withSession(async (request, { user }) => {
  const snapshot = await readFarm(getDb(), user.id, requestClock(request));
  const body: MarketResponse = { ...snapshot, market: quoteMarket(getMarketSeed(), snapshot) };
  return Response.json(body);
});
