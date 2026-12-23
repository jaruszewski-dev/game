import { useMemo } from 'react';
import { BackSide, Color, Vector3 } from 'three';
import { PALETTE } from './palette';

const vertexShader = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  // Tylko obrót kamery: niebo jest zawsze tak samo daleko, na końcu bufora głębi.
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
}`;

const fragmentShader = /* glsl */ `
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 glow;
uniform vec3 sunDirection;
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  vec3 color = mix(horizon, zenith, smoothstep(0.02, 0.45, direction.y));
  float towardsSun = max(dot(direction, sunDirection), 0.0);
  color = mix(color, glow, 0.75 * pow(towardsSun, 7.0) + 0.25 * smoothstep(0.995, 0.998, towardsSun));
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;

export function Sky({ sunDirection }: { sunDirection: Vector3 }) {
  const uniforms = useMemo(
    () => ({
      zenith: { value: new Color(PALETTE.skyZenith) },
      horizon: { value: new Color(PALETTE.skyHorizon) },
      glow: { value: new Color(PALETTE.skyGlow) },
      sunDirection: { value: new Vector3().copy(sunDirection).normalize() },
    }),
    [sunDirection],
  );

  return (
    <mesh frustumCulled={false} renderOrder={1}>
      <sphereGeometry args={[1, 32, 16]} />
      <shaderMaterial
        args={[{ uniforms, vertexShader, fragmentShader }]}
        side={BackSide}
        depthWrite={false}
      />
    </mesh>
  );
}
