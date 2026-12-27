import { type MapBuilding, START_MAP } from '@osada/game-data';
import type { ThreeEvent } from '@react-three/fiber';
import { PLAYER_CABIN_CHIMNEY } from '../models/buildings';
import { ModelInstances, type Placement } from '../models/model-instances';
import { type Chimney, Smoke } from '../settlement/smoke';
import type { GroundPoint } from './grid';
import { SUN_DIRECTION } from './lights';
import { PALETTE } from './palette';

const centerOf = ({ x, y, width, height }: MapBuilding): GroundPoint => ({
  x: x + (width - 1) / 2,
  z: y + (height - 1) / 2,
});

const BUILDINGS: readonly { id: MapBuilding['id']; placements: readonly Placement[] }[] =
  START_MAP.buildings.map((building) => ({
    id: building.id,
    placements: [centerOf(building)],
  }));

const CABINS = START_MAP.buildings.filter(({ id }) => id === 'playerCabin').map(centerOf);
const CHIMNEYS: readonly Chimney[] = CABINS.map(({ x, z }) => ({
  x: x + PLAYER_CABIN_CHIMNEY.x,
  y: PLAYER_CABIN_CHIMNEY.y,
  z: z + PLAYER_CABIN_CHIMNEY.z,
  size: 0.9,
}));

const stop = (event: ThreeEvent<MouseEvent>) => event.stopPropagation();

/** Zdarzenia nie dochodzą do ziemi za budynkiem; `onPointerOver` gasi też jej podświetlenie. */
const SHIELD = { onPointerOver: stop, onPointerDown: stop, onClick: stop };

/** Domek z dymem i światłem z okien oraz pickup. Tylko dekoracja: kliknięcie nic nie robi. */
export function MapBuildings({ animated }: { animated: boolean }) {
  return (
    <>
      <group {...SHIELD}>
        {BUILDINGS.map(({ id, placements }) => (
          <ModelInstances key={id} id={id} variant={0} placements={placements} />
        ))}
      </group>
      <Smoke chimneys={CHIMNEYS} sunDirection={SUN_DIRECTION} animated={animated} />
      {CABINS.map(({ x, z }) => (
        // Okna są od zachodu, więc ich blask pada na śnieg przed szczytem.
        <pointLight
          key={`${x},${z}`}
          color={PALETTE.windowGlow}
          position={[x - 2.25, 0.8, z - 0.2]}
          intensity={7}
          distance={5.5}
          decay={1.5}
        />
      ))}
    </>
  );
}
