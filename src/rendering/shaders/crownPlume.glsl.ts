/**
 * src/rendering/shaders/crownPlume.glsl.ts
 * Split Layer-6a / Layer-6b shader factories matched to src/geometry/spikePool.ts:
 *
 *  - 6a: Physically shaded PREMULTIPLIED / ALPHA-BLENDED lit translucent crown-plume shader
 *        (Fresnel + Mie forward-scatter rim + key/sky bounce — NEVER additive!)
 *        Uniforms synced per-slot by spikePool: uProgress, uStrength, uDeadCenter, uTime
 *  - 6b: Backlit Mie water droplet InstancedMesh shader (reads aLife, aSeed)
 *  - 6b: Hot clapper spark InstancedMesh shader (reads aLife, aSeed; linear HDR > 1.3 -> Bloom 1.30!)
 */

import * as THREE from 'three';

export interface PlumeUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uProgress: THREE.IUniform<number>;
  uStrength: THREE.IUniform<number>;
  uDeadCenter: THREE.IUniform<number>;
  uKeyDir: THREE.IUniform<THREE.Vector3>;
  uKeyColor: THREE.IUniform<THREE.Color>;
  uKeyIntensity: THREE.IUniform<number>;
  uSkyColor: THREE.IUniform<THREE.Color>;
  uGroundBounce: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uOverdrive: THREE.IUniform<number>;
}

const CROWN_PLUME_VERT = /* glsl */ `
uniform float uTime;
uniform float uProgress;
uniform float uStrength;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 pos = position;

  // Subtle outward liquid billow as crown rises and opens
  float flare = sin(uProgress * 3.14159265) * (0.06 + 0.08 * uStrength) * uv.y * uv.y;
  pos.x *= 1.0 + flare;
  pos.z *= 1.0 + flare;

  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vWorldPos = worldPos.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const CROWN_PLUME_FRAG = /* glsl */ `
uniform float uTime;
uniform float uProgress;
uniform float uStrength;
uniform float uDeadCenter;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform float uKeyIntensity;
uniform vec3 uSkyColor;
uniform vec3 uGroundBounce;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uOverdrive;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec3 N = normalize(gl_FrontFacing ? vNormalW : -vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float ndl = dot(N, uKeyDir);
  // Wrap diffuse models scattered sunlight inside aerated water sheets
  float wrap = clamp((ndl + 0.55) / 1.55, 0.0, 1.0);

  // Henyey-Greenstein Mie forward-scatter rim (g = 0.62)
  float cosTheta = clamp(dot(V, -uKeyDir), -1.0, 1.0);
  float g = 0.62;
  float mie = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * cosTheta, 0.05), 1.5);
  mie = clamp(mie * 0.24, 0.0, 1.35);

  // Fresnel rim glinting off thin water curtain
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 3.6);

  // Vertical breakup foam ribbons so sheet reads as physical splash water
  float ribbon = noise2(vec2(vUv.x * 16.0, vUv.y * 5.0 - uTime * 2.6)) * 0.65 +
                 noise2(vec2(vUv.x * 32.0 + 3.1, vUv.y * 11.0 - uTime * 4.2)) * 0.35;
  float heightFade = smoothstep(0.0, 0.14, vUv.y) *
                     (1.0 - smoothstep(0.66, 1.0, vUv.y) * (1.0 - ribbon * 0.65));

  // Temporal lifecycle fade: explosive crisp onset -> wispy misty collapse
  float lifeAlpha = smoothstep(0.0, 0.12, uProgress) * (1.0 - smoothstep(0.45, 1.0, uProgress));

  // Aerated cool water body -> sunlit silver-white foam tip
  vec3 waterBody = mix(
    vec3(0.11, 0.21, 0.26),
    vec3(0.76, 0.85, 0.90),
    smoothstep(0.30, 0.86, vUv.y * 0.72 + ribbon * 0.55)
  );
  vec3 litColor = waterBody * (
    uKeyColor * wrap * uKeyIntensity * 0.36 +
    uSkyColor * 0.44 +
    uGroundBounce * 0.18
  );

  // Translucent Mie forward-scatter & crisp Fresnel rim
  litColor += uKeyColor * (mie * (0.45 + 0.55 * vUv.y) + fresnel * 0.54) * min(uKeyIntensity * 0.34, 1.35);

  // Dead-center overdrive silver-white crest highlight (feeds Bloom 1.30 cleanly!)
  float crownTip = smoothstep(0.54, 0.94, vUv.y) * (0.45 + 0.55 * uDeadCenter) * (0.55 + 0.45 * uStrength);
  litColor += vec3(0.88, 0.94, 1.04) * crownTip * (0.38 + 0.42 * uOverdrive) * (1.0 - uProgress * 0.55);

  // Scene atmospheric fog
  float camDist = length(cameraPosition - vWorldPos);
  float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
  litColor = mix(litColor, uFogColor, clamp(fogFactor, 0.0, 0.95));

  // Strictly premultiplied alpha-blended lit translucent water — NEVER additive!
  float alpha = clamp(
    heightFade * (0.40 + 0.50 * ribbon) * (0.42 + 0.58 * fresnel) * lifeAlpha,
    0.0,
    0.92
  );
  if (alpha < 0.015) discard;

  gl_FragColor = vec4(litColor * alpha, alpha);
}
`;

/**
 * Layer 6a: Physically shaded premultiplied alpha-blended lit translucent crown-plume shader.
 * NEVER uses AdditiveBlending.
 */
export function createCrownPlumeMaterial(): THREE.ShaderMaterial {
  const uniforms: PlumeUniforms = {
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uStrength: { value: 1.0 },
    uDeadCenter: { value: 0.0 },
    uKeyDir: { value: new THREE.Vector3(0.32, 0.78, -0.54).normalize() },
    uKeyColor: { value: new THREE.Color(0xfff0d4) },
    uKeyIntensity: { value: 3.2 },
    uSkyColor: { value: new THREE.Color(0x6e8cb0) },
    uGroundBounce: { value: new THREE.Color(0x1b242c) },
    uFogColor: { value: new THREE.Color(0x1b2029) },
    uFogDensity: { value: 0.018 },
    uOverdrive: { value: 0 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CROWN_PLUME_VERT,
    fragmentShader: CROWN_PLUME_FRAG,
    transparent: true,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

const DROPLET_VERT = /* glsl */ `
attribute float aLife;
attribute float aSeed;

uniform vec3 uKeyDir;

varying float vLife;
varying float vSeed;
varying float vMie;

void main() {
  vLife = aLife;
  vSeed = aSeed;
  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif

  vec4 worldPos = modelMatrix * localPos;
  vec3 V = normalize(cameraPosition - worldPos.xyz);
  float cosT = clamp(dot(V, -uKeyDir), 0.0, 1.0);
  vMie = pow(cosT, 3.0);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const DROPLET_FRAG = /* glsl */ `
uniform vec3 uKeyColor;
uniform float uKeyIntensity;

varying float vLife;
varying float vSeed;
varying float vMie;

void main() {
  if (vLife <= 0.01) discard;
  float alpha = clamp(smoothstep(0.0, 0.25, vLife) * (0.62 + 0.30 * vSeed), 0.0, 0.92);
  float rim = 0.55 + 1.25 * vMie;
  vec3 tint = mix(vec3(0.68, 0.80, 0.89), vec3(1.18, 1.22, 1.28), vSeed * 0.6 + vMie * 0.4);
  vec3 col = tint * mix(vec3(0.72, 0.82, 0.90), uKeyColor, 0.48) * rim * min(0.58 + uKeyIntensity * 0.16, 1.48);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * Layer 6a/6b: Backlit Mie water droplet material for pooled InstancedMesh pearls.
 * Premultiplied bright translucent so droplets stay crisp in daylight & glow delicately against twilight.
 */
export function createDropletMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uKeyDir: { value: new THREE.Vector3(0.32, 0.78, -0.54).normalize() },
      uKeyColor: { value: new THREE.Color(0xfff0d4) },
      uKeyIntensity: { value: 3.2 },
    },
    vertexShader: DROPLET_VERT,
    fragmentShader: DROPLET_FRAG,
    transparent: true,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthTest: true,
    depthWrite: false,
  });
}

const SPARK_VERT = /* glsl */ `
attribute float aLife;
attribute float aSeed;

varying float vLife;
varying float vSeed;

void main() {
  vLife = aLife;
  vSeed = aSeed;
  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif

  gl_Position = projectionMatrix * viewMatrix * modelMatrix * localPos;
}
`;

const SPARK_FRAG = /* glsl */ `
varying float vLife;
varying float vSeed;

void main() {
  if (vLife <= 0.01) discard;
  // Warm molten-bronze -> creamy white HDR core strictly > 1.3 triggering Bloom(1.30)!
  vec3 col = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.90, 0.64), clamp(vLife * 0.75 + vSeed * 0.25, 0.0, 1.0));
  float hdrGain = mix(1.45, 4.6, vLife);
  vec3 emissive = col * hdrGain * smoothstep(0.0, 0.18, vLife);
  gl_FragColor = vec4(emissive, vLife);
}
`;

/**
 * Layer 6b: Emissive / additive hot clapper sparks (HDR > 1.3 feeding Bloom 1.30).
 */
export function createSparkMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: SPARK_VERT,
    fragmentShader: SPARK_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
  });
}
