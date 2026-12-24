import type { TilePosition } from '@osada/game-data';
import { type GroundBounds, tileToWorld } from './grid';
import { terrainHeight } from './terrain';

const GROUND_CLEARANCE = 0.03;
/** Nad słupkami grządki, żeby ramka leżała na jej skrzyni. */
const BED_FRAME_HEIGHT = 0.35;

type TileHighlightProps = {
  tile: TilePosition;
  bounds: GroundBounds;
  onBed: boolean;
  color: string;
  /** Szerokość paska ramki. */
  width: number;
};

/** Najwyższy punkt pola, bo ramka jest płaska, a śnieg nie. */
function tileTop(tile: TilePosition, bounds: GroundBounds): number {
  const { x, z } = tileToWorld(tile);
  const offsets = [-0.5, 0, 0.5];
  return Math.max(
    ...offsets.flatMap((dx) => offsets.map((dz) => terrainHeight(x + dx, z + dz, bounds))),
  );
}

/** Kwadratowa ramka wokół pola. Zasłonięta przez drzewa blado przez nie prześwituje. */
export function TileHighlight({ tile, bounds, onBed, color, width }: TileHighlightProps) {
  const { x, z } = tileToWorld(tile);
  const y = onBed ? BED_FRAME_HEIGHT : tileTop(tile, bounds) + GROUND_CLEARANCE;
  // Pierścień o czterech bokach: promień narożnika to połowa boku razy pierwiastek z dwóch.
  const outer = 0.5 * Math.SQRT2;
  const inner = (0.5 - width) * Math.SQRT2;

  return (
    <group position={[x, y, z]} rotation-x={-Math.PI / 2}>
      {[true, false].map((depthTest) => (
        <mesh key={String(depthTest)}>
          <ringGeometry args={[inner, outer, 4, 1, Math.PI / 4]} />
          <meshBasicMaterial
            color={color}
            toneMapped={false}
            fog={false}
            depthTest={depthTest}
            transparent={!depthTest}
            opacity={depthTest ? 1 : 0.65}
          />
        </mesh>
      ))}
    </group>
  );
}
