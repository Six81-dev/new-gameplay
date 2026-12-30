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
  uOpaqueColor: THREE.IUniform<THREE.Texture | null>;
  uResolution: THREE.IUniform<THREE.Vector2>;
  uSkyTint: THREE.IUniform<THREE.Color>;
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

  // Wobble both shells so the silhouette never looks lathe-turned
  float a = uv.x * 6.28318;
  float wob = sin(a * 2.0 + uv.y * 9.0 - uTime * 11.0) * 0.6 + sin(a * 3.0 - uv.y * 15.0 - uTime * 17.0) * 0.4;
  pos.xz *= 1.0 + wob * 0.11 * uv.y;
  pos.xz += vec2(sin(uTime * 7.0 + uv.y * 4.0), cos(uTime * 6.0 + uv.y * 5.0)) * 0.045 * uv.y * uv.y;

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
uniform sampler2D uOpaqueColor;
uniform vec2 uResolution;
uniform vec3 uSkyTint;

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

  float jet = step(1.5, vUv.x);
  float u = fract(vUv.x);
  float h = vUv.y;

  // Streaks carried up the sheet (periodic in u, so there is no seam)
  vec2 ring = vec2(cos(u * 6.28318), sin(u * 6.28318));
  float streak = noise2(ring * 6.0 + vec2(h * 2.2 - uTime * 2.6, 3.1)) * 0.6 +
                 noise2(ring * 15.0 + vec2(h * 5.0 - uTime * 4.2, 7.7)) * 0.4;

  // Up close the thin crown must read as spray, so break it with much finer noise
  float fine = noise2(ring * 34.0 + vec2(h * 16.0 - uTime * 5.0, 1.7)) * 0.6 +
               noise2(ring * 80.0 + vec2(h * 38.0 - uTime * 8.0, 4.9)) * 0.4;
  streak = mix(streak * 0.45 + fine * 0.55, streak, jet);

  // The crown tears from the lip down; the jet stays solid and only breaks up late
  float tear = mix(h * 0.72 + uProgress * 0.55, h * 0.30 + uProgress * 0.62 - 0.12, jet);
  float solid = smoothstep(tear - 0.10, tear + 0.06, streak + 0.24);
  float lifeAlpha = smoothstep(0.0, 0.06, uProgress) * (1.0 - smoothstep(0.72, 1.0, uProgress));

  // Real water: refract what is behind, reflect sky at the edges, aerate towards tips and tears
  vec2 screenUv = gl_FragCoord.xy / uResolution;
  vec3 viewN = normalize((viewMatrix * vec4(N, 0.0)).xyz + vec3(streak - 0.5, 0.0, 0.0) * 0.5);
  vec3 behind = texture2D(uOpaqueColor, clamp(screenUv - viewN.xy * mix(0.012, 0.020, jet), 0.002, 0.998)).rgb;
  vec3 absorb = mix(vec3(0.80, 0.92, 0.95), vec3(0.52, 0.78, 0.84), jet);
  vec3 litColor = behind * absorb;
  litColor = mix(litColor, uSkyTint * 1.1, clamp(fresnel, 0.0, mix(0.16, 0.55, jet)));

  vec3 H = normalize(uKeyDir + V);
  float spec = pow(clamp(dot(normalize(N + vec3(streak - 0.5) * 0.35), H), 0.0, 1.0), 90.0);
  litColor += uKeyColor * uKeyIntensity * spec * 0.9;
  litColor += uKeyColor * mie * 0.22 * min(uKeyIntensity * 0.34, 1.35);

  float edge = 1.0 - smoothstep(tear + 0.02, tear + 0.26, streak + 0.24);
  float foam = clamp(edge * 0.85 + smoothstep(0.40, 0.72, streak) * (0.50 + 0.45 * h), 0.0, 1.0);
  vec3 foamLit = vec3(0.86, 0.92, 0.96) * (uKeyColor * wrap * uKeyIntensity * 0.26 + uSkyColor * 0.50 + uGroundBounce * 0.18);
  litColor = mix(litColor, foamLit, foam * 0.82);
  litColor += vec3(1.05, 0.98, 0.82) * smoothstep(0.55, 1.0, h) * uDeadCenter * (0.30 + 0.45 * uOverdrive) * foam;

  // Scene atmospheric fog
  float camDist = length(cameraPosition - vWorldPos);
  float fogFactor = 1.0 - exp(-((camDist * uFogDensity) * (camDist * uFogDensity)));
  litColor = mix(litColor, uFogColor, clamp(fogFactor, 0.0, 0.95));

  // Refraction already contains the background, so the body can be nearly opaque
  float alpha = clamp(solid * lifeAlpha * mix(0.22 + 0.62 * foam, 0.94, jet) * smoothstep(0.0, 0.05, h), 0.0, 0.96);
  if (alpha < 0.015) discard;

  if (any(isnan(litColor)) || any(isinf(litColor))) discard;
  gl_FragColor = vec4(min(litColor, vec3(60.0)) * alpha, alpha);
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
    uOpaqueColor: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSkyTint: { value: new THREE.Color(0x8fb0d8) },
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
varying vec3 vNw;
varying vec3 vVw;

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
  vVw = V;
  vNw = normal;
  #ifdef USE_INSTANCING
    vNw = mat3(instanceMatrix) * normal;
  #endif

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const DROPLET_FRAG = /* glsl */ `
uniform vec3 uKeyDir;
varying vec3 vNw;
varying vec3 vVw;
uniform vec3 uKeyColor;
uniform float uKeyIntensity;

varying float vLife;
varying float vSeed;
varying float vMie;

void main() {
  if (vLife <= 0.01) discard;
  vec3 N = normalize(vNw);
  float ndv = clamp(dot(N, normalize(vVw)), 0.0, 1.0);
  float rimF = pow(1.0 - ndv, 2.5);
  float spec = pow(clamp(dot(N, normalize(uKeyDir + normalize(vVw))), 0.0, 1.0), 48.0);
  float alpha = clamp(smoothstep(0.0, 0.25, vLife) * (0.34 + 0.55 * rimF + spec), 0.0, 0.95);
  vec3 col = mix(vec3(0.42, 0.55, 0.62), vec3(0.95, 1.02, 1.08), rimF) * mix(vec3(0.8, 0.9, 1.0), uKeyColor, 0.5) *
             min(0.45 + uKeyIntensity * 0.12, 1.2) * (0.8 + 0.5 * vMie);
  col += uKeyColor * uKeyIntensity * spec * 0.8;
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
