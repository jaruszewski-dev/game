import type { Cue } from './timeline';

/** Chwila, którą rysuje scena. Zmienia ją tylko nagrywanie, przed każdą klatką. */
export type StageClock = {
  cue: Cue;
  /** Obraz do galerii: ta sama chwila, ale bez podmuchu. */
  stillOnly: boolean;
};
