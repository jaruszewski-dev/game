import { readFarm } from '@osada/db';
import { withSession } from '../../../auth/api';
import { getDb } from '../../../auth/server';
import type { FarmResponse } from '../../../game/farm-api';
import { requestClock } from '../../../server/clock';

export const GET = withSession(async (request, { user }) => {
  const farm: FarmResponse = await readFarm(getDb(), user.id, requestClock(request));
  return Response.json(farm);
});
