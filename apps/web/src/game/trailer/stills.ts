import type { Cue } from './timeline';

/** Obrazy do galerii: wybrane chwile wideo bez podmuchu śniegu. */
export const STILLS = {
  settlement: { shot: 'flyover', time: 2.8 },
  clearing: { shot: 'clearing', time: 1.9 },
  sowing: { shot: 'sowing', time: 3.9 },
  crops: { shot: 'growth', time: 3.6 },
  harvest: { shot: 'harvest', time: 5 },
} as const satisfies Readonly<Record<string, Cue>>;
export type StillId = keyof typeof STILLS;
