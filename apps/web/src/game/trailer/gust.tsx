import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, type Mesh } from 'three';
import { PALETTE } from '../scene/palette';
import type { StageClock } from './stage-clock';
import { gustPhase } from './timeline';

const vertexShader = /* glsl */ `
varying vec2 vPoint;
void main() {
  vPoint = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// Kłęby śniegu nadlatują z lewej, przy fazie 0 zakrywają wszystko i odlatują w prawo.
const fragmentShader = /* glsl */ `
uniform float phase;
uniform vec3 light;
uniform vec3 shade;
varying vec2 vPoint;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), t.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), t.x), t.y);
}
float clouds(vec2 p) {
  return 0.55 * noise(p) + 0.3 * noise(p * 2.1 + 7.0) + 0.15 * noise(p * 4.3 + 3.0);
}
/** Rozmyte smugi pojedynczych płatków. */
float streaks(vec2 p, float scale, float speed) {
  p = p * vec2(scale, scale * 5.0) - vec2(speed * phase, 0.0);
  vec2 cell = floor(p);
  vec2 center = vec2(0.5, 0.25 + 0.5 * hash(cell + 11.0));
  vec2 offset = (fract(p) - center) * vec2(1.0, 2.2);
  return step(0.45, hash(cell)) * (1.0 - smoothstep(0.1, 0.42, length(offset)));
}
void main() {
  vec2 p = vec2(vPoint.x * 1.78, vPoint.y);
  // Wiatr wieje lekko w dół.
  p.y += 0.22 * p.x;
  float travel = phase * 1.9;
  float puffs = clouds(vec2(p.x * 1.5 - travel * 1.6, p.y * 2.6));
  float place = vPoint.x + 0.25 * (vPoint.y - 0.5) + 0.9 * (puffs - 0.5);
  float front = mix(2.0, -0.65, -min(phase, 0.0));
  float back = mix(-1.0, 1.65, max(phase, 0.0));
  float cover = phase < 0.0
    ? smoothstep(0.0, 0.5, front - place)
    : smoothstep(0.0, 0.5, place - back);
  float strength = 1.0 - smoothstep(0.35, 1.0, abs(phase));
  float flying = max(streaks(p, 3.2, 9.0), max(0.8 * streaks(p + 5.0, 5.0, 12.0),
    0.6 * streaks(p + 9.0, 8.0, 15.0)));
  float alpha = max(cover, 0.85 * flying * strength);
  gl_FragColor = vec4(mix(light, shade, 0.75 * smoothstep(0.35, 0.8, puffs)), alpha);
  #include <colorspace_fragment>
}`;

/** Podmuch śniegu, który zasłania cięcia między ujęciami. */
export function Gust({ clock }: { clock: StageClock }) {
  const mesh = useRef<Mesh>(null);
  const uniforms = useMemo(
    () => ({
      phase: { value: 0 },
      light: { value: new Color(PALETTE.snow) },
      shade: { value: new Color(PALETTE.snowShade) },
    }),
    [],
  );
  useFrame(() => {
    if (!mesh.current) return;
    const phase = clock.stillOnly ? null : gustPhase(clock.cue);
    mesh.current.visible = phase !== null;
    uniforms.phase.value = phase ?? 0;
  });

  return (
    <mesh ref={mesh} frustumCulled={false} renderOrder={1000}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        args={[{ uniforms, vertexShader, fragmentShader }]}
        transparent
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  );
}
