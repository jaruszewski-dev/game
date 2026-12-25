import { useFrame } from '@react-three/fiber';
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import type { Group } from 'three';
import { useMediaQuery } from '../../hooks/use-media-query';
import { type CharacterAnimation, WALK_SPEED } from '../character/animations';
import type { Appearance } from '../character/appearance';
import { Character } from '../character/character';
import { facingTowards } from '../character/character-model';
import { useFarm, useFarmStore } from '../farm-store';
import type { WorkSound } from '../sound/sound-ids';
import { createWorkBeat } from '../sound/work-beat';
import { initialPosition, standPoint, walkPace, walkStep, workOf } from '../worker';
import { DEFAULT_VIEW } from './camera-limits';
import { type GroundBounds, type GroundPoint, tileToWorld } from './grid';
import { terrainHeight } from './terrain';

/** Podgląd postaci dla testów e2e. */
export type CharacterStatus = GroundPoint & { animation: CharacterAnimation };

type Motion = {
  animation: CharacterAnimation;
  facing: number;
  pace: number;
  /** Tylko przy pracy, nigdy w drodze. */
  sound?: WorkSound;
};

type WorkerCharacterProps = {
  appearance: Appearance;
  bounds: GroundBounds;
  statusRef: RefObject<CharacterStatus | null>;
  /** Raz na każde uderzenie albo zamach. */
  onWorkBeat: (sound: WorkSound) => void;
};

/**
 * Postać idzie prosto do pola z pierwszą czynnością w kolejce i przy nim pracuje. To tylko
 * wygląd: czynność biegnie od dodania, także wtedy, gdy postać jeszcze idzie.
 */
export function WorkerCharacter({
  appearance,
  bounds,
  statusRef,
  onWorkBeat,
}: WorkerCharacterProps) {
  const store = useFarmStore();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  // Samo id: praca zmienia się rzadko, a farma przy każdym odświeżeniu.
  const workId = useFarm(({ farm }) => (farm && workOf(farm)?.id) ?? null);
  const group = useRef<Group>(null);
  const position = useRef<GroundPoint | null>(null);
  const [workBeat] = useState(createWorkBeat);
  const walk = useRef<{ target: GroundPoint; speed: number; arrived: Motion } | null>(null);
  // Bez pracy stoi twarzą do kamery z początku gry.
  const [motion, setMotion] = useState<Motion>({
    animation: 'idle',
    facing: DEFAULT_VIEW.azimuth,
    pace: 1,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: `workId` zastępuje pracę z farmy
  useLayoutEffect(() => {
    const { farm } = store.getState();
    if (!farm) return;
    position.current ??= initialPosition(farm);
    const work = workOf(farm);
    walk.current = null;
    if (!work) {
      setMotion(({ facing }) => ({ animation: 'idle', facing, pace: 1 }));
      return;
    }

    const from = position.current;
    const target = standPoint(work.tile, from);
    const distance = Math.hypot(target.x - from.x, target.z - from.z);
    const arrived: Motion = {
      animation: work.animation,
      sound: work.sound,
      facing: facingTowards(target, tileToWorld(work.tile)),
      pace: 1,
    };
    if (reducedMotion || distance < 0.01) {
      position.current = target;
      setMotion(arrived);
      return;
    }
    const pace = walkPace(distance, work.durationMs);
    walk.current = { target, speed: WALK_SPEED * pace, arrived };
    setMotion({ animation: 'walk', facing: facingTowards(from, target), pace });
  }, [store, workId, reducedMotion]);

  useLayoutEffect(() => {
    const place = position.current;
    if (!place) return;
    group.current?.position.set(place.x, terrainHeight(place.x, place.z, bounds), place.z);
    statusRef.current = { ...place, animation: motion.animation };
  }, [motion, bounds, statusRef]);

  useFrame((_, delta) => {
    if (workBeat(motion.animation, delta) && motion.sound) onWorkBeat(motion.sound);
    if (!walk.current || !position.current) return;
    const { target, speed, arrived } = walk.current;
    const place = walkStep(position.current, target, speed * delta);
    position.current = place;
    group.current?.position.set(place.x, terrainHeight(place.x, place.z, bounds), place.z);
    if (statusRef.current) Object.assign(statusRef.current, place);
    if (place === target) {
      walk.current = null;
      setMotion(arrived);
    }
  });

  return (
    <group ref={group}>
      <Character
        appearance={appearance}
        animation={motion.animation}
        facing={motion.facing}
        pace={motion.pace}
      />
    </group>
  );
}
