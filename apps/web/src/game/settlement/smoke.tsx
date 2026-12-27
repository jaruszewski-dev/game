import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  Color,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
} from 'three';
import { PALETTE } from '../scene/palette';

const PUFFS_PER_CHIMNEY = 13;

export type Chimney = { x: number; y: number; z: number /** Rozmiar kłębów. */; size: number };

// Kłąb rodzi się i znika z zerowym rozmiarem, więc powtórki jego drogi nie widać.
const vertexShader = /* glsl */ `
uniform float time;
attribute vec4 chimney;
attribute vec2 seed;
varying vec3 vNormal;
varying float vFade;
varying float vDepth;
void main() {
  float age = fract(time / 11.0 + seed.x);
  float rise = 1.0 - pow(1.0 - age, 1.35);
  float grow = smoothstep(0.0, 0.5, age) * 0.8 + 0.2 * smoothstep(0.0, 0.08, age);
  float size = chimney.w * (0.1 + 0.2 * grow) * smoothstep(0.0, 0.06, age)
    * (1.0 - smoothstep(0.55, 1.0, age));
  float turn = time * 0.15 * (seed.y - 0.5) + seed.y * 6.283;
  mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec3 shape = position;
  shape.xz = spin * shape.xz;
  vNormal = normal;
  vNormal.xz = spin * vNormal.xz;
  vec3 path = vec3(0.0, 2.5 * rise, 0.0);
  path.x += 1.7 * age * age + 0.16 * age * sin(time * 0.5 + seed.y * 6.283);
  path.z += 0.22 * age * cos(time * 0.37 + seed.y * 12.0);
  vec4 viewPosition = viewMatrix * vec4(chimney.xyz + chimney.w * path + shape * size, 1.0);
  vFade = age;
  vDepth = -viewPosition.z;
  gl_Position = projectionMatrix * viewPosition;
}`;

const fragmentShader = /* glsl */ `
uniform vec3 light;
uniform vec3 shade;
uniform vec3 air;
uniform vec3 sunDirection;
varying vec3 vNormal;
varying float vFade;
varying float vDepth;
void main() {
  float lit = dot(normalize(vNormal), sunDirection) * 0.5 + 0.5;
  vec3 color = mix(shade, light, smoothstep(0.25, 0.8, lit));
  color = mix(color, air, 0.35 * vFade + smoothstep(30.0, 200.0, vDepth));
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;

/** Dym ze wszystkich kominów w jednym wywołaniu rysowania; ruch liczy karta graficzna. */
export function Smoke({
  chimneys,
  sunDirection,
  animated = true,
}: {
  chimneys: readonly Chimney[];
  sunDirection: { x: number; y: number; z: number };
  /** Bez animacji stoi nieruchomy słup dymu. */
  animated?: boolean;
}) {
  const geometry = useMemo(() => {
    const puff = new IcosahedronGeometry(1, 1);
    const instanced = new InstancedBufferGeometry();
    instanced.setAttribute('position', puff.getAttribute('position'));
    instanced.setAttribute('normal', puff.getAttribute('normal'));
    const places: number[] = [];
    const seeds: number[] = [];
    chimneys.forEach(({ x, y, z, size }, c) => {
      for (let i = 0; i < PUFFS_PER_CHIMNEY; i++) {
        places.push(x, y, z, size);
        seeds.push((i + c * 0.37) / PUFFS_PER_CHIMNEY, (i * 0.618 + c * 0.29) % 1);
      }
    });
    instanced.setAttribute('chimney', new InstancedBufferAttribute(new Float32Array(places), 4));
    instanced.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(seeds), 2));
    instanced.instanceCount = chimneys.length * PUFFS_PER_CHIMNEY;
    return instanced;
  }, [chimneys]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(
    () => ({
      time: { value: 0 },
      light: { value: new Color(PALETTE.smoke) },
      shade: { value: new Color(PALETTE.smokeShade) },
      air: { value: new Color(PALETTE.skyHorizon) },
      sunDirection: { value: sunDirection },
    }),
    [sunDirection],
  );
  useFrame((_, delta) => {
    if (animated) uniforms.time.value += delta;
  });

  return (
    <mesh geometry={geometry} frustumCulled={false}>
      <shaderMaterial args={[{ uniforms, vertexShader, fragmentShader }]} />
    </mesh>
  );
}
