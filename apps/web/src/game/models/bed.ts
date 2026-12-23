import { type BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../scene/palette';
import { MeshBuilder, type Ring } from './mesh-builder';
import { createRandom } from './random';

/** Wysokość grzbietu zagonu. Skrzynia chowa pod sobą nierówności śniegu (`MAX_GROUND_RELIEF`). */
export const BED_SOIL_HEIGHT = 0.25;
/** Środki trzech zagonów na osi Z; rośliny sadzimy wzdłuż nich. */
export const BED_ROWS = [-0.27, 0, 0.27] as const;

const FURROW_HEIGHT = 0.19;
const BEAM_TOP = 0.23;
const POST_TOP = 0.28;
const OUTER = 0.475;
const INNER = 0.405;
const UNDERGROUND = -0.05;

type Box = { x: [number, number]; z: [number, number]; y: [number, number] };

const rectangle = ({ x, z }: Box, y: number, inset = 0): Ring => [
  new Vector3(x[1] - inset, y, z[1] - inset),
  new Vector3(x[0] + inset, y, z[1] - inset),
  new Vector3(x[0] + inset, y, z[0] + inset),
  new Vector3(x[1] - inset, y, z[0] + inset),
];

/** Skrzynka bez spodu, z wierzchem zwężonym o `inset`. */
function addBox(mesh: MeshBuilder, box: Box, side: string, top: string, inset = 0): void {
  const upper = rectangle(box, box.y[1], inset);
  mesh.band(rectangle(box, box.y[0]), upper, side);
  const [a, b, c, d] = upper;
  if (!a || !b || !c || !d) return;
  mesh.triangle(a, d, b, top);
  mesh.triangle(b, d, c, top);
}

/** Drewniana skrzynia 1x1 z trzema zagonami ciemnej ziemi i resztkami śniegu. */
export function createBed(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const mesh = new MeshBuilder();

  // Zagony: przekrój wzdłuż osi Z, lekko pofalowany wzdłuż osi X.
  const profile = [-INNER, -0.27, -0.135, 0, 0.135, 0.27, INNER];
  const columns = [-INNER, -0.14, 0.14, INNER];
  const soil = profile.map((z, row) =>
    columns.map((x, column) => {
      const inside = column > 0 && column < columns.length - 1;
      const height = row % 2 === 1 ? BED_SOIL_HEIGHT : FURROW_HEIGHT;
      return new Vector3(
        x + (inside ? random.between(-0.05, 0.05) : 0),
        height + random.between(-0.012, 0.012),
        z,
      );
    }),
  );
  for (let row = 0; row < profile.length - 1; row++) {
    for (let column = 0; column < columns.length - 1; column++) {
      const a = soil[row]?.[column];
      const b = soil[row]?.[column + 1];
      const c = soil[row + 1]?.[column + 1];
      const d = soil[row + 1]?.[column];
      if (!a || !b || !c || !d) continue;
      const color = row % 2 === 0 ? PALETTE.soilDark : PALETTE.soil;
      mesh.triangle(a, d, c, color);
      mesh.triangle(a, c, b, color);
    }
  }

  for (const sign of [-1, 1]) {
    const edge: [number, number] = sign < 0 ? [-OUTER, -INNER] : [INNER, OUTER];
    const long: [number, number] = [-INNER, INNER];
    const top = () => BEAM_TOP + random.between(-0.015, 0.01);
    addBox(mesh, { x: long, z: edge, y: [UNDERGROUND, top()] }, PALETTE.plank, PALETTE.plank);
    addBox(mesh, { x: edge, z: long, y: [UNDERGROUND, top()] }, PALETTE.plankDark, PALETTE.plank);

    // Śnieg na dwóch z czterech desek; na pozostałych widać drewno.
    const start = random.between(-0.36, -0.1);
    const drift: [number, number] = [start, start + random.between(0.3, 0.45)];
    const snowEdge: [number, number] = [edge[0] - 0.008, edge[1] + 0.008];
    const alongX = random.between(0, 1) < 0.5;
    addBox(
      mesh,
      {
        x: alongX ? drift : snowEdge,
        z: alongX ? snowEdge : drift,
        y: [BEAM_TOP - 0.03, BEAM_TOP + 0.04],
      },
      PALETTE.snow,
      PALETTE.snow,
      0.02,
    );

    for (const other of [-1, 1]) {
      const x = sign * 0.437;
      const z = other * 0.437;
      const half = 0.055;
      const post: Box = {
        x: [x - half, x + half],
        z: [z - half, z + half],
        y: [UNDERGROUND, POST_TOP + random.between(-0.015, 0.015)],
      };
      mesh.band(rectangle(post, post.y[0]), rectangle(post, post.y[1]), PALETTE.plankDark);
      mesh.tip(rectangle(post, post.y[1]), new Vector3(x, post.y[1] + 0.05, z), PALETTE.snow);
    }
  }
  return mesh.build();
}
