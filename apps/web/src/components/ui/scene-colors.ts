import type { CSSProperties } from 'react';
import { PALETTE } from '../../game/scene/palette';

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** Paleta sceny jako zmienne CSS (`skyGlow` → `--scene-sky-glow`), z których korzysta motyw. */
export const sceneColors = Object.fromEntries(
  Object.entries(PALETTE).map(([name, color]) => [`--scene-${kebab(name)}`, color]),
) as CSSProperties;
