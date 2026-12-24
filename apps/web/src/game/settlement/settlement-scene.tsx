'use client';

import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { NeutralToneMapping, type PerspectiveCamera } from 'three';
import { ModelInstances } from '../models/model-instances';
import { Lights, SUN_DIRECTION } from '../scene/lights';
import { PALETTE } from '../scene/palette';
import { Sky } from '../scene/sky';
import { Snowfall } from '../scene/snowfall';
import { TerrainMesh } from '../scene/terrain-mesh';
import { startFrameLoop } from './frame-loop';
import { CHIMNEYS, CLEARING, settlementGroups, VIEWPOINT, WINDOW_LIGHTS } from './layout';
import { Smoke } from './smoke';

const GROUPS = settlementGroups();

type SettlementSceneProps = {
  /** Pierwsza klatka jest już na płótnie. */
  onReady: () => void;
  /** Scena nie może działać dalej (utracony kontekst, za wolny komputer) i jest do usunięcia. */
  onStopped: () => void;
};

/** Osada na skraju puszczy: dekoracja bez sterowania, tło ekranów wejścia do gry. */
export default function SettlementScene({ onReady, onStopped }: SettlementSceneProps) {
  return (
    <Canvas
      aria-hidden="true"
      style={{ pointerEvents: 'none' }}
      gl={{ toneMapping: NeutralToneMapping, powerPreference: 'low-power' }}
      shadows="percentage"
      frameloop="never"
      dpr={1}
      camera={{ fov: VIEWPOINT.fov, near: 0.5, far: 400, position: VIEWPOINT.position }}
    >
      <fog attach="fog" args={[PALETTE.skyHorizon, 22, 150]} />
      <Sky sunDirection={SUN_DIRECTION} />
      <Lights bounds={CLEARING} />
      {WINDOW_LIGHTS.map(({ x, z }) => (
        <pointLight
          key={x}
          position={[x, 0.8, z]}
          color={PALETTE.windowGlow}
          intensity={4.2}
          distance={4.5}
          decay={1.6}
        />
      ))}
      <TerrainMesh bounds={CLEARING} />
      {GROUPS.map((group) => (
        <ModelInstances key={`${group.id}/${group.variant}`} {...group} />
      ))}
      <Smoke chimneys={CHIMNEYS} sunDirection={SUN_DIRECTION} />
      <Snowfall animated />
      <Framing />
      <Director onReady={onReady} onStopped={onStopped} />
    </Canvas>
  );
}

/** W węższym kadrze kąt widzenia rośnie, żeby chaty po bokach nie wypadły z ekranu. */
function Framing() {
  const camera = useThree((state) => state.camera as PerspectiveCamera);
  const { width, height } = useThree((state) => state.size);

  useEffect(() => {
    const half = Math.tan((VIEWPOINT.fov * Math.PI) / 360);
    const widening = Math.max(VIEWPOINT.aspect / (width / height), 1);
    camera.fov = (Math.atan(half * widening) * 360) / Math.PI;
    camera.lookAt(...VIEWPOINT.target);
    camera.updateProjectionMatrix();
  }, [camera, width, height]);

  return null;
}

/** Zaczyna, gdy wszystkie modele są wczytane: dopiero wtedy Suspense pokazuje rodzeństwo. */
function Director({ onReady, onStopped }: SettlementSceneProps) {
  const get = useThree((state) => state.get);
  const callbacks = useRef({ onReady, onStopped });
  callbacks.current = { onReady, onStopped };

  useEffect(() => {
    const { gl, scene, camera, setDpr } = get();
    const canvas = gl.domElement;
    const stopped = () => callbacks.current.onStopped();
    canvas.addEventListener('webglcontextlost', stopped);

    // Nic nie rzuca ruchomego cienia, więc mapa cieni powstaje raz.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;

    let stop: (() => void) | undefined;
    let left = false;
    // Shadery kompilują się w tle, a formularz w tym czasie działa.
    gl.compileAsync(scene, camera).then(() => {
      if (left) return;
      stop = startFrameLoop({
        draw: (time) => get().advance(time),
        setPixelRatio: setDpr,
        onFirstFrame: () => callbacks.current.onReady(),
        onTooSlow: stopped,
      });
    }, stopped);

    return () => {
      left = true;
      stop?.();
      canvas.removeEventListener('webglcontextlost', stopped);
    };
  }, [get]);

  return null;
}
