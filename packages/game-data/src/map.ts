import { START_MAP_SIZE } from './data';
import {
  isInArea,
  type MapBuilding,
  type MapObstacle,
  type ObstacleId,
  type TilePosition,
} from './schemas';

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
  'LbLssLgLdLsdsLLLsLLbsLsL',
  'gggbgdsggsLbbsLsLLLsLsLL',
  'LdgbsLbsgssggssbLsLLdgLd',
  'bgsLssgbbbsdbdLgdLLsLLLL',
  'dsbsssgbsgsbbdbsdbLbLbLb',
  'gsdbbLdbbsbdbsLgbbbsLsdL',
  'ddbssbdbgssgbdgssbsssLdb',
  'sbbgbdbsLsdgLdgsbgbsbbLs',
  'ssbbggbgbdsbssLsdLbsddLd',
  'gggbdggbLbgbdsLLggsdLsbs',
  'bgdbLbbsgbbsgdggLsLgsbbL',
  'bb.bsd..gbgdsgbLgdbLgLbb',
  '.b...bs..ssgbbsdddssLsbg',
  '.g......g..gbgsdLbssgsbb',
  '......g..s..bgggssLbbbss',
  '.............bbggdsgdLss',
  '.............gggbbsdgggL',
  '.............bbggssgbddg',
  '..........d.gb.bgddssgds',
  '.............b.ggbdsLLgb',
  '.........g.....dbgLsggdb',
  '...........g.gggsbggdbgg',
  '...............gbbLLsbdL',
  '.........g.....bbbdgbbLb',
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
  readonly buildings: readonly Readonly<MapBuilding>[];
  readonly obstacles: readonly Readonly<MapObstacle>[];
} = {
  start: { x: 4, y: 21 },
  buildings: [
    { id: 'playerCabin', x: 0, y: 15, width: 3, height: 3 },
    { id: 'pickup', x: 0, y: 19, width: 2, height: 3 },
  ],
  obstacles: parseMapRows(START_MAP_ROWS),
};

export const buildingAt = (tile: TilePosition): Readonly<MapBuilding> | undefined =>
  START_MAP.buildings.find((building) => isInArea(building, tile));
