import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useMediaQuery } from '../../hooks/use-media-query';
import type { CharacterAnimation } from './animations';
import type { Appearance } from './appearance';
import { createCharacter } from './character-model';

type CharacterProps = {
  appearance: Appearance;
  animation?: CharacterAnimation;
  /** Kierunek w radianach: 0 to południe, π/2 wschód. Zmiana obraca postać płynnie. */
  facing?: number;
  /** Ile razy szybciej płynie czas postaci. */
  pace?: number;
};

/**
 * Postać w scenie. Położenie nadaje grupa rodzica; zmiana każdej właściwości działa na tym
 * samym modelu, bez montowania go od nowa.
 */
export function Character({
  appearance,
  animation = 'idle',
  facing = 0,
  pace = 1,
}: CharacterProps) {
  const [model] = useState(() => createCharacter(appearance));
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  useLayoutEffect(() => model.setAppearance(appearance), [model, appearance]);
  useLayoutEffect(() => model.setAnimation(animation), [model, animation]);
  useLayoutEffect(() => model.setFacing(facing), [model, facing]);
  useLayoutEffect(() => model.setStill(reducedMotion), [model, reducedMotion]);
  useEffect(() => () => model.dispose(), [model]);
  useFrame((_, delta) => model.update(delta * pace));

  // `dispose={null}`: three zwalnia zasoby przez `model.dispose`, a nie przez zgadywanie w r3f.
  return <primitive object={model.root} dispose={null} />;
}
