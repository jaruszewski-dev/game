import { CABIN_CHIMNEY } from '../models/buildings';
import type { Placement } from '../models/model-instances';
import type { ModelId } from '../models/models';
import { createRandom } from '../models/random';
import type { GroundBounds } from '../scene/grid';
import { terrainHeight } from '../scene/terrain';
import type { Chimney } from './smoke';

/** Polana, na której stoi osada. Za jej krawędzią zaczynają się pagórki i puszcza. */
export const CLEARING: GroundBounds = { minX: -15, maxX: 15, minZ: -9, maxZ: 11 };

/** Kadr dla proporcji 16:9; środek zasłania okno formularza, więc osada stoi po bokach. */
export const VIEWPOINT = {
  position: [0, 3.1, 18.5] as [number, number, number],
  target: [0, 2.6, 0] as [number, number, number],
  fov: 40,
  aspect: 16 / 9,
};

type Item = Placement & { id: ModelId; variant: number };

const CABINS: readonly Item[] = [
  { id: 'cabin', variant: 0, x: -7, z: 3.4, rotation: 0.46, scale: 1.12 },
  { id: 'cabin', variant: 1, x: 7.6, z: 2.4, rotation: -0.5, scale: 1.12 },
  { id: 'cabin', variant: 2, x: -7.4, z: -4.4, rotation: 0.75, scale: 1.12 },
  { id: 'cabin', variant: 0, x: 12.6, z: -4, rotation: -0.35, scale: 1.12 },
  { id: 'cabin', variant: 1, x: 6.4, z: -6.6, rotation: 0.3, scale: 1.12 },
];

const fenceLine = (x: number, z: number, count: number, rotation: number): Item[] =>
  Array.from({ length: count }, (_, i) => ({
    id: 'fence',
    variant: i % 2,
    x: x + i * Math.cos(rotation),
    z: z - i * Math.sin(rotation),
    rotation,
  }));

const YARD: readonly Item[] = [
  ...fenceLine(-9.2, 7.2, 5, -0.1),
  ...fenceLine(5.1, 6.4, 5, 0.12),
  { id: 'woodpile', variant: 0, x: -4.5, z: 5.3, rotation: 0.35, scale: 1.05 },
  { id: 'woodpile', variant: 1, x: 10.3, z: 4.4, rotation: -0.35, scale: 1.05 },
  { id: 'well', variant: 0, x: 5.6, z: 8.3, rotation: -0.35, scale: 0.85 },
  { id: 'bush', variant: 1, x: -4.3, z: 8, rotation: 1 },
  { id: 'tallGrass', variant: 0, x: -5.4, z: 8.6 },
  { id: 'tallGrass', variant: 2, x: 6.9, z: 9.3, rotation: 2 },
  { id: 'bush', variant: 3, x: 8.1, z: 8.7, rotation: 2 },
  { id: 'smallTree', variant: 1, x: -8.4, z: 8.4, scale: 1.2 },
  { id: 'smallTree', variant: 0, x: 8.4, z: 7.6, scale: 1.3 },
  { id: 'deadTree', variant: 2, x: -2.6, z: -2.5, scale: 1.3 },
  { id: 'largeTree', variant: 0, x: -10.9, z: 3, scale: 1.5 },
  { id: 'largeTree', variant: 2, x: 11.5, z: 1.8, scale: 1.55 },
];

const isFree = (x: number, z: number) =>
  CABINS.every((cabin) => Math.hypot(cabin.x - x, cabin.z - z) > 3);

/** Skraj puszczy: rzędy świerków za polaną, w głębi wyższe. */
function forest(): Item[] {
  const random = createRandom(7);
  const trees: Item[] = [];
  const rows = [
    { z: -8.5, spacing: 2.1, scale: 1.35, reach: 15 },
    { z: -10.5, spacing: 1.7, scale: 1.7, reach: 19 },
    { z: -13, spacing: 1.7, scale: 2, reach: 22 },
    { z: -16, spacing: 1.9, scale: 2.35, reach: 26 },
  ];
  for (const { z, spacing, scale, reach } of rows) {
    for (let x = -reach; x <= reach; x += spacing) {
      const tree = {
        x: x + random.between(-0.6, 0.6),
        // Las otacza polanę łukiem.
        z: z + 0.012 * x * x + random.between(-0.7, 0.7),
      };
      const small = random.between(0, 1) < 0.18;
      const variant = Math.floor(random.between(0, 4));
      const size = scale * random.between(0.8, 1.15);
      const rotation = random.between(0, 6.28);
      if (!isFree(tree.x, tree.z)) continue;
      trees.push({
        id: small ? 'smallTree' : 'largeTree',
        variant,
        ...tree,
        y: Math.max(terrainHeight(tree.x, tree.z, CLEARING) - 0.15, 0),
        rotation,
        scale: size,
      });
    }
  }
  return trees;
}

export type InstanceGroup = { id: ModelId; variant: number; placements: Placement[] };

/** Jedna grupa to jeden wariant modelu, czyli jedno wywołanie rysowania na część. */
export function settlementGroups(): InstanceGroup[] {
  const groups = new Map<string, InstanceGroup>();
  for (const { id, variant, ...placement } of [...CABINS, ...YARD, ...forest()]) {
    const key = `${id}/${variant}`;
    const group = groups.get(key) ?? { id, variant, placements: [] };
    group.placements.push(placement);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** Punkt podany względem chaty (przed obrotem) w świecie. */
function fromCabin({ x, z, rotation = 0, scale = 1 }: Item, local: { x: number; z: number }) {
  return {
    x: x + scale * (local.x * Math.cos(rotation) + local.z * Math.sin(rotation)),
    z: z + scale * (local.z * Math.cos(rotation) - local.x * Math.sin(rotation)),
  };
}

export const CHIMNEYS: readonly Chimney[] = CABINS.map((cabin) => ({
  ...fromCabin(cabin, CABIN_CHIMNEY),
  y: CABIN_CHIMNEY.y * (cabin.scale ?? 1),
  size: cabin.scale ?? 1,
}));

/** Ciepłe światło na śniegu przed oknami dwóch najbliższych chat. */
export const WINDOW_LIGHTS = CABINS.slice(0, 2).map((cabin) => fromCabin(cabin, { x: 0, z: 2.5 }));
