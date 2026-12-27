'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef } from 'react';
import {
  type BufferAttribute,
  type DirectionalLight,
  type Group,
  NeutralToneMapping,
  type Points,
  type ShaderMaterial,
  Vector3,
} from 'three';
import type { Appearance } from '../character/appearance';
import { type CharacterModel, createCharacter } from '../character/character-model';
import { ModelInstances } from '../models/model-instances';
import { createRandom } from '../models/random';
import { Lights, SUN_DIRECTION } from '../scene/lights';
import { PALETTE } from '../scene/palette';
import { Sky } from '../scene/sky';
import { Snowfall } from '../scene/snowfall';
import { terrainHeight } from '../scene/terrain';
import { TerrainMesh } from '../scene/terrain-mesh';
import { CHIMNEYS, CLEARING, settlementGroups, WINDOW_LIGHTS } from '../settlement/layout';
import { Smoke } from '../settlement/smoke';
import { Bursts } from './bursts';
import { actorAt, BURSTS, CAMERA, LIVE_PROPS } from './choreography';
import { Gust } from './gust';
import { LiveProps } from './live-props';
import { mix, progress, smooth } from './motion';
import type { StageClock } from './stage-clock';
import { type Cue, SHOTS, VIDEO } from './timeline';

const GROUPS = settlementGroups();
const HERO: Appearance = { gender: 'female', hairstyle: 'braids', hairColor: '#a4532a' };

/** Rysuje jedną chwilę i zwraca płótno z gotowym obrazem. */
export type DrawCue = (cue: Cue, options?: { stillOnly?: boolean }) => HTMLCanvasElement;

type StageProps = { pixelRatio: number; onReady: (draw: DrawCue) => void };

/** Osada z polaną pośrodku. Stoi w miejscu, dopóki ktoś nie poprosi o kolejną klatkę. */
export default function Stage({ pixelRatio, onReady }: StageProps) {
  const clock = useRef<StageClock>({ cue: { shot: 'flyover', time: 0 }, stillOnly: false }).current;

  return (
    <Canvas
      aria-hidden="true"
      style={{ width: VIDEO.width, height: VIDEO.height }}
      gl={{ toneMapping: NeutralToneMapping, powerPreference: 'high-performance' }}
      shadows="percentage"
      frameloop="never"
      dpr={pixelRatio}
      camera={{ fov: 40, near: 0.3, far: 400 }}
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
      <LiveProps props={LIVE_PROPS} clock={clock} />
      <Bursts bursts={BURSTS} clock={clock} />
      <Actor clock={clock} />
      <Smoke chimneys={CHIMNEYS} sunDirection={SUN_DIRECTION} />
      <Snow clock={clock} />
      {/* Kamera przed słońcem, bo światło od kamery bierze jej położenie z tej samej klatki. */}
      <CameraWork clock={clock} />
      <Sun clock={clock} />
      <Gust clock={clock} />
      <Ready clock={clock} onReady={onReady} />
    </Canvas>
  );
}

const STEP = 1 / VIDEO.fps;

/**
 * Model pamięta przejścia między animacjami, więc każde ujęcie dostaje świeżą postać, a skok
 * w środek ujęcia odtwarza je od początku. Ta sama klatka wygląda wtedy zawsze tak samo.
 */
function Actor({ clock }: { clock: StageClock }) {
  const holder = useRef<Group>(null);
  const live = useRef<{ model: CharacterModel; shot: string; step: number } | null>(null);

  const drop = useCallback(() => {
    live.current?.model.root.removeFromParent();
    live.current?.model.dispose();
    live.current = null;
  }, []);
  useEffect(() => drop, [drop]);

  useFrame(() => {
    const { shot, time } = clock.cue;
    const state = actorAt(clock.cue);
    if (!state || !holder.current) return drop();
    const step = Math.round(time / STEP);
    if (live.current && (live.current.shot !== shot || live.current.step > step)) drop();
    if (!live.current) {
      live.current = { model: createCharacter(HERO), shot, step: -1 };
      holder.current.add(live.current.model.root);
    }
    const { model } = live.current;
    while (live.current.step < step) {
      live.current.step++;
      const past = actorAt({ shot, time: live.current.step * STEP });
      if (!past) break;
      model.setAnimation(past.animation);
      model.setFacing(past.facing);
      model.update(live.current.step === 0 ? 0 : STEP);
    }
    holder.current.position.set(state.x, terrainHeight(state.x, state.z, CLEARING), state.z);
  });

  return <group ref={holder} />;
}

/** W przyspieszonym ujęciu śnieg i dym też pędzą. */
const weatherTime = ({ shot, time }: Cue) => 20 + time * (shot === 'growth' ? 4 : 1);

/** Śnieg z gry, ale z płatkami z ziarna i czasem ustawianym z klatki. */
function Snow({ clock }: { clock: StageClock }) {
  const holder = useRef<Group>(null);

  useEffect(() => {
    const flakes = holder.current?.children[0] as Points | undefined;
    if (!flakes) return;
    const random = createRandom(3);
    for (const name of ['position', 'seed']) {
      const attribute = flakes.geometry.getAttribute(name) as BufferAttribute;
      for (let i = 0; i < attribute.array.length; i++) attribute.array[i] = random.between(0, 1);
      attribute.needsUpdate = true;
    }
  }, []);
  useFrame(() => {
    const flakes = holder.current?.children[0] as Points | undefined;
    const time = (flakes?.material as ShaderMaterial | undefined)?.uniforms.time;
    if (time) time.value = weatherTime(clock.cue);
  });

  return (
    <group ref={holder}>
      <Snowfall animated={false} />
    </group>
  );
}

const UP = new Vector3(0, 1, 0);

/** Przy szybkim wzroście upraw cienie wędrują po polu. Reszta ujęć ma słońce z gry. */
function Sun({ clock }: { clock: StageClock }) {
  const scene = useThree((state) => state.scene);
  const fill = useRef<DirectionalLight>(null);

  useFrame(({ camera }) => {
    const { shot, time } = clock.cue;
    const day = shot === 'growth' ? mix(-0.75, 0.55, smooth(progress(time, 0, SHOTS.growth))) : 0;
    const sun = scene.children.find((child) => (child as DirectionalLight).castShadow) as
      | DirectionalLight
      | undefined;
    if (sun?.isDirectionalLight) {
      sun.position
        .copy(SUN_DIRECTION)
        .applyAxisAngle(UP, day)
        .multiplyScalar(50)
        .add(sun.target.position);
    }
    // Słońce świeci zza postaci, więc z bliska twarz doświetla światło od kamery, jak w kreatorze.
    if (fill.current) {
      fill.current.position.copy(camera.position);
      fill.current.intensity = shot === 'flyover' ? 0.3 : 1;
    }
  });

  return <directionalLight ref={fill} color={PALETTE.snow} />;
}

function CameraWork({ clock }: { clock: StageClock }) {
  useFrame(({ camera }) => {
    const { position, target } = CAMERA[clock.cue.shot](clock.cue.time);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  });
  return null;
}

/** Zgłasza gotowość, gdy wszystkie modele są wczytane, a shadery skompilowane. */
function Ready({ clock, onReady }: { clock: StageClock; onReady: StageProps['onReady'] }) {
  const get = useThree((state) => state.get);
  const callback = useRef(onReady);
  callback.current = onReady;

  useEffect(() => {
    let left = false;
    const { gl, scene, camera } = get();
    gl.compileAsync(scene, camera).then(() => {
      if (left) return;
      callback.current((cue, { stillOnly = false } = {}) => {
        clock.cue = cue;
        clock.stillOnly = stillOnly;
        // Zegar sceny napędza tylko dym.
        get().advance(weatherTime(cue));
        return gl.domElement;
      });
    });
    return () => {
      left = true;
    };
  }, [get, clock]);

  return null;
}
