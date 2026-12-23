import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import { Color, Vector2 } from 'three';
import { PALETTE } from './palette';

const FLAKE_COUNT = 1800;

// Ruch liczy karta graficzna. Płatki zawijają się w pudełku wokół kamery, więc wystarcza
// ich niewiele, a przy przesuwaniu kamery zostają na swoich miejscach w świecie.
const vertexShader = /* glsl */ `
uniform float time;
uniform vec2 resolution;
attribute vec4 seed;
varying float vAlpha;
const vec3 BOX = vec3(44.0, 26.0, 44.0);
void main() {
  vec3 flake = position * BOX;
  float speed = mix(0.7, 1.5, seed.x);
  flake.y -= time * speed;
  flake.x += time * 0.35 + 0.5 * sin(time * mix(0.4, 0.9, seed.y) + seed.z * 6.283);
  flake.z += 0.5 * cos(time * mix(0.3, 0.8, seed.z) + seed.y * 6.283);

  vec3 forward = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 corner = cameraPosition + forward * 18.0 - 0.5 * BOX;
  flake = corner + mod(flake - corner, BOX);

  vec4 viewPosition = viewMatrix * vec4(flake, 1.0);
  gl_Position = projectionMatrix * viewPosition;
  float distance = max(-viewPosition.z, 0.001);
  float size = mix(0.06, 0.16, seed.w * seed.w);
  gl_PointSize = clamp(size * projectionMatrix[1][1] * 0.5 * resolution.y / distance,
    1.5, 0.016 * resolution.y);
  vec3 edge = abs(flake - corner - 0.5 * BOX) / (0.5 * BOX);
  float fade = 1.0 - smoothstep(0.8, 1.0, max(edge.x, max(edge.y, edge.z)));
  vAlpha = 0.9 * fade * smoothstep(1.5, 4.0, distance) * step(0.0, flake.y);
}`;

const fragmentShader = /* glsl */ `
uniform vec3 color;
varying float vAlpha;
void main() {
  float radius = length(gl_PointCoord - 0.5);
  float alpha = vAlpha * (1.0 - smoothstep(0.3, 0.5, radius));
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}`;

/** Przy `animated = false` płatki wiszą nieruchomo. */
export function Snowfall({ animated }: { animated: boolean }) {
  const { positions, seeds } = useMemo(
    () => ({
      positions: Float32Array.from({ length: FLAKE_COUNT * 3 }, Math.random),
      seeds: Float32Array.from({ length: FLAKE_COUNT * 4 }, Math.random),
    }),
    [],
  );
  const uniforms = useMemo(
    () => ({
      time: { value: 0 },
      resolution: { value: new Vector2() },
      color: { value: new Color(PALETTE.snowflake) },
    }),
    [],
  );

  useFrame(({ gl }, delta) => {
    gl.getDrawingBufferSize(uniforms.resolution.value);
    // Po powrocie do karty przeglądarki delta bywa ogromna.
    if (animated) uniforms.time.value += Math.min(delta, 0.1);
  });

  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-seed" args={[seeds, 4]} />
      </bufferGeometry>
      <shaderMaterial
        args={[{ uniforms, vertexShader, fragmentShader }]}
        transparent
        depthWrite={false}
      />
    </points>
  );
}
