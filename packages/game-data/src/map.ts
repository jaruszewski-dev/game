import { START_MAP_SIZE } from './data';
import type { MapObstacle, ObstacleId, TilePosition } from './schemas';

const LEGEND: Readonly<Record<string, ObstacleId | undefined>> = {
  g: 'tallGrass',
  b: 'bush',
  d: 'deadTree',
  s: 'smallTree',
  L: 'largeTree',
};
const EMPTY_TILE = '.';

// Osie: x rośnie na wschód, y na południe. Wiersz 0 to północ, kolumna 0 to zachód.
// Wiersze powstały raz, z generatora spoza repo (ziarno 67); można je edytować ręcznie.
const START_MAP_ROWS: readonly string[] = [
  'sLgLbsLLLLsLsLLgLLgsssLLLbdgLLLL',
  'dLLLLLdsgdbsbLggLLLdgLdddsgLsLsL',
  'LssLdLbgsssdLLLLdgsLsssLLbLbLLbL',
  'bdLLbLssLgLdLsdsLLLsLLbsLsLLLgLL',
  'LbggggbgdsggsLbbsLsLLLsLsLLssdLs',
  'gLsLdgbsLbsgssggssbLsLLdgLdbssbL',
  'gggbgsLssgbbbsdbdLgdLLsLLLLbLddL',
  'bbgdsbsssgbsgsbbdbsdbLbLbLbLLLsL',
  'bdsgsdbbLdbbsbdbsLgbbbsLsdLLssdL',
  'sLgddbssbdbgssgbdgssbsssLdbbLLLL',
  'dLgsbbgbdbsLsdgLdgsbgbsbbLssLLdL',
  'gsgssbbggbgbdsbssLsdLbsddLdLbbss',
  'gbbgggbdggbLbgbdsLLggsdLsbsLLLsg',
  'dgdbgdbLbbsgbbsgdggLsLgsbbLLsdbL',
  'gdgbb.bsd..gbgdsgbLgdbLgLbbLgLbL',
  'bb..b...bs..ssgbbsdddssLsbgLbLLs',
  'gs..g......g..gbgsdLbssgsbbbsssd',
  '.........g..s..bgggssLbbbssdLLLL',
  '..L.............bbggdsgdLssssLLs',
  'b...............gggbbsdgggLgbLLL',
  '....g...........bbggssgbddgddddb',
  '.............d.gb.bgddssgdssgLbL',
  '................b.ggbdsLLgbsgsLL',
  '............g.....dbgLsggdbbLssL',
  'b.............g.gggsbggdbgggbsbd',
  '..................gbbLLsbdLdsLLL',
  '..b.........g.....bbbdgbbLbbgsLs',
  '................dggbdbddLssLgLLb',
  '.........L......bggsgbssssgLbLss',
  '..s.b.........ddgggsgdbggdsLbdLL',
  'b.........s...sgggLbssLdsggLgLsb',
  'g.s..b.........gdbsgbgLbsLdsLsss',
];

/** Zwraca przeszkody wierszami: rosnąco po `y`, potem po `x`. */
export const parseMapRows = (rows: readonly string[]): MapObstacle[] => {
  if (rows.length !== START_MAP_SIZE) {
    throw new Error(`Mapa ma ${rows.length} wierszy zamiast ${START_MAP_SIZE}`);
  }
  return rows.flatMap((row, y) => {
    if (row.length !== START_MAP_SIZE) {
      throw new Error(`Wiersz ${y} ma długość ${row.length} zamiast ${START_MAP_SIZE}`);
    }
    return [...row].flatMap((symbol, x) => {
      if (symbol === EMPTY_TILE) return [];
      const obstacleId = LEGEND[symbol];
      if (!obstacleId) throw new Error(`Nieznany znak "${symbol}" na polu (${x}, ${y})`);
      return [{ x, y, obstacleId }];
    });
  });
};

/** Mapa startowa, identyczna dla każdego gracza. Pole bez przeszkody jest puste. */
export const START_MAP: {
  readonly start: Readonly<TilePosition>;
  readonly obstacles: readonly Readonly<MapObstacle>[];
} = {
  start: { x: 7, y: 24 },
  obstacles: parseMapRows(START_MAP_ROWS),
};
