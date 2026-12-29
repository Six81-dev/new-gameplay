/**
 * src/rendering/shaders/water.glsl.ts
 * High-craft custom WebGL2 ShaderMaterial for ANTINODE's 128x128 hydraulic basin.
 *
 * Implements:
 *  - Bicubic (Catmull-Rom) / bilinear 4-tap reconstruction of RGBA16F wave field [h, dh/dx, dh/dz, kappa]
 *  - Circular / elliptical basin edge-masked vertical displacement (<= 1.25 m)
 *  - Analytical Beer-Lambert depth absorption over non-feedback opaqueCopyRT + stableDepthTexture
 *  - Safe clamped refraction UV offset (rejects above-water samples to eliminate buoy halos)
 *  - HDR Planar Reflection (Desktop) OR exact Three.js CubeUV PMREM sampling (Laptop / Mobile)
 *  - Dual-octave scrolling capillary normals blended via blendRNM() + subtle rain dimples (< 8% crest contrast)
 *  - Kaplanyan-Hill geometric specular AA (dFdx/dFdy variance folded into roughness)
 *  - Oculus-anchored chromatic caustics (< 25% crest luma, attenuated outside sun shaft)
 *  - Restrained SHIFT thin-film oil iridescence (0.25-0.42 Fresnel sheen, never rainbow candy)
 *  - Twilight brazier specular glint clamp (< 1.15 linear HDR so fire never triggers 1.30 Bloom)
 *  - Wave-soup readability hierarchy: muted slate ripples vs. > 1.35 incandescent antinode crests
 *  - Gentle swirling Rankine vortex foam mask + up to 4 bright convergence-node focus glints
 */

import * as THREE from 'three';

export interface WaterUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uWaveTex: THREE.IUniform<THREE.DataTexture>;
  uWavePrevTex: THREE.IUniform<THREE.DataTexture>;
  uWaveMix: THREE.IUniform<number>;
  uShadowMap: THREE.IUniform<THREE.Texture | null>;
  uShadowMatrix: THREE.IUniform<THREE.Matrix4>;
  uShadowTexel: THREE.IUniform<number>;
  uHasShadow: THREE.IUniform<number>;
  uOpaqueColor: THREE.IUniform<THREE.Texture>;
  uOpaqueDepth: THREE.IUniform<THREE.Texture>;
  uPlanarTex: THREE.IUniform<THREE.Texture>;
  uEnvMap: THREE.IUniform<THREE.Texture>;
  uHasPlanar: THREE.IUniform<number>;
  uUseBicubic: THREE.IUniform<number>;
  uCubeUvTexelSize: THREE.IUniform<THREE.Vector2>;
  uCubeUvMaxMip: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uResolution: THREE.IUniform<THREE.Vector2>;
  uWorldSpan: THREE.IUniform<number>;
  uBasinRadius: THREE.IUniform<number>;
  uElliptical: THREE.IUniform<number>;
  uCameraNear: THREE.IUniform<number>;
  uCameraFar: THREE.IUniform<number>;
  uKeyDir: THREE.IUniform<THREE.Vector3>;
  uKeyColor: THREE.IUniform<THREE.Color>;
  uKeyIntensity: THREE.IUniform<number>;
  uSkyTopColor: THREE.IUniform<THREE.Color>;
  uSkyHorizonColor: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uAbsorbSigma: THREE.IUniform<THREE.Vector3>;
  uScatterTint: THREE.IUniform<THREE.Color>;
  uCausticStrength: THREE.IUniform<number>;
  uRainIntensity: THREE.IUniform<number>;
  uOverdrive: THREE.IUniform<number>;
  uBrazierColor: THREE.IUniform<THREE.Color>;
  uBrazierIntensity: THREE.IUniform<number>;
  uBrazierPos: THREE.IUniform<THREE.Vector3>;
  uGlowCount: THREE.IUniform<number>;
  /** xyz and strength of small lights floating on or above the water. */
  uGlowPos: THREE.IUniform<THREE.Vector4[]>;
  uGlowColor: THREE.IUniform<THREE.Color[]>;
  uVortexInfo: THREE.IUniform<THREE.Vector4>; // x, z, gamma, coreRadius
  uVortexLockGlint: THREE.IUniform<number>;
  uConvergenceNodes: THREE.IUniform<THREE.Vector4[]>; // 4 x (x, z, intensity, 0)
  uEnvIntensity: THREE.IUniform<number>;
  uOculusRadius: THREE.IUniform<number>;
  uOculusCenter: THREE.IUniform<THREE.Vector2>;
}

const WATER_VERTEX_SHADER = /* glsl */ `
precision highp float;

uniform sampler2D uWaveTex;
uniform sampler2D uWavePrevTex;
uniform float uWaveMix;
uniform float uWorldSpan;
uniform float uBasinRadius;
uniform float uElliptical;
uniform float uUseBicubic;

out vec3 vWorldPos;
out vec4 vClipPos;
out vec2 vWaveUv;
out float vEdgeMask;

vec4 sampleWaveBilinear(vec2 uv) {
  vec2 c = clamp(uv, 0.004, 0.996);
  return mix(texture(uWavePrevTex, c), texture(uWaveTex, c), uWaveMix);
}

// Fast 4-tap smooth cubic B-spline reconstruction (zero ringing, zero overshoot)
vec4 sampleWaveSmooth(vec2 uv) {
  if (uUseBicubic < 0.5) {
    return sampleWaveBilinear(uv);
  }
  vec2 texSize = vec2(128.0);
  vec2 invSize = 1.0 / texSize;
  vec2 tc = uv * texSize - 0.5;
  vec2 f = fract(tc);
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;

  // Cubic B-spline weights: all positive, so four bilinear taps reproduce them exactly
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;

  vec2 s0 = w0 + w1;
  vec2 s1 = w2 + w3;
  vec2 f0 = w1 / max(s0, vec2(1e-5));
  vec2 f1 = w3 / max(s1, vec2(1e-5));

  vec2 t0 = (tc - f - 0.5 + f0) * invSize;
  vec2 t1 = (tc - f + 1.5 + f1) * invSize;

  return (sampleWaveBilinear(vec2(t0.x, t0.y)) * s0.x +
          sampleWaveBilinear(vec2(t1.x, t0.y)) * s1.x) * s0.y +
         (sampleWaveBilinear(vec2(t0.x, t1.y)) * s0.x +
          sampleWaveBilinear(vec2(t1.x, t1.y)) * s1.x) * s1.y;
}

void main() {
  vec4 baseWorld = modelMatrix * vec4(position, 1.0);
  vec2 p = baseWorld.xz;

  // Elliptical basin matching alcove preset (slight X/Z eccentricity when active)
  float rx = uBasinRadius;
  float rz = mix(uBasinRadius, uBasinRadius * 0.87, uElliptical);
  float ellR = length(vec2(p.x / rx, p.y / rz));
  float edgeMask = 1.0 - smoothstep(0.90, 1.005, ellR);

  vec2 waveUv = p / uWorldSpan + 0.5;
  vec4 w = sampleWaveSmooth(waveUv);
  float h = clamp(w.x, -1.25, 1.25) * edgeMask;

  vec3 displaced = vec3(baseWorld.x, h, baseWorld.z);
  vWorldPos = displaced;
  vWaveUv = waveUv;
  vEdgeMask = edgeMask;

  vec4 clip = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
  vClipPos = clip;
  gl_Position = clip;
}
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform sampler2D uWaveTex;
uniform sampler2D uWavePrevTex;
uniform float uWaveMix;
uniform sampler2D uOpaqueColor;
uniform sampler2D uOpaqueDepth;
uniform sampler2D uPlanarTex;
uniform sampler2D uEnvMap;

uniform float uHasPlanar;
uniform float uUseBicubic;
uniform vec2 uCubeUvTexelSize;
uniform float uCubeUvMaxMip;
uniform float uTime;
uniform vec2 uResolution;
uniform float uWorldSpan;
uniform float uBasinRadius;
uniform float uElliptical;
uniform float uCameraNear;
uniform float uCameraFar;

uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform float uKeyIntensity;
uniform vec3 uSkyTopColor;
uniform vec3 uSkyHorizonColor;
uniform vec3 uFogColor;
uniform float uFogDensity;

uniform vec3 uAbsorbSigma;
uniform vec3 uScatterTint;
uniform float uCausticStrength;
uniform float uRainIntensity;
uniform float uOverdrive;

uniform int uGlowCount;
uniform vec4 uGlowPos[6];
uniform vec3 uGlowColor[6];
uniform vec3 uBrazierColor;
uniform float uBrazierIntensity;
uniform vec3 uBrazierPos;

uniform vec4 uVortexInfo;
uniform float uVortexLockGlint;
uniform vec4 uConvergenceNodes[4];
uniform float uEnvIntensity;
uniform float uOculusRadius;
uniform vec2 uOculusCenter;

uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel;
uniform float uHasShadow;

in vec3 vWorldPos;
in vec4 vClipPos;
in vec2 vWaveUv;
in float vEdgeMask;

out vec4 fragColor;

const float PI = 3.14159265359;
const vec3 LUMA_709 = vec3(0.2126, 0.7152, 0.0722);

// ---------------------------------------------------------------------------
// Wave Field Bicubic / 4-Tap Reconstruction
// ---------------------------------------------------------------------------
vec4 sampleWaveBilinear(vec2 uv) {
  vec2 c = clamp(uv, 0.004, 0.996);
  return mix(texture(uWavePrevTex, c), texture(uWaveTex, c), uWaveMix);
}

vec4 sampleWaveField(vec2 uv) {
  if (uUseBicubic < 0.5) {
    return sampleWaveBilinear(uv);
  }
  vec2 texSize = vec2(128.0);
  vec2 invSize = 1.0 / texSize;
  vec2 tc = uv * texSize - 0.5;
  vec2 f = fract(tc);
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;

  // Cubic B-spline weights: all positive, so four bilinear taps reproduce them exactly
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;

  vec2 s0 = w0 + w1;
  vec2 s1 = w2 + w3;
  vec2 f0 = w1 / max(s0, vec2(1e-5));
  vec2 f1 = w3 / max(s1, vec2(1e-5));

  vec2 t0 = (tc - f - 0.5 + f0) * invSize;
  vec2 t1 = (tc - f + 1.5 + f1) * invSize;

  return (sampleWaveBilinear(vec2(t0.x, t0.y)) * s0.x +
          sampleWaveBilinear(vec2(t1.x, t0.y)) * s1.x) * s0.y +
         (sampleWaveBilinear(vec2(t0.x, t1.y)) * s0.x +
          sampleWaveBilinear(vec2(t1.x, t1.y)) * s1.x) * s1.y;
}

// ---------------------------------------------------------------------------
// Reoriented Normal Mapping (RNM) — Guide §4.5 (Never linearly average normals!)
// ---------------------------------------------------------------------------
vec3 blendRNM(vec3 n1, vec3 n2) {
  vec3 t = n1 + vec3(0.0, 0.0, 1.0);
  vec3 u = n2 * vec3(-1.0, -1.0, 1.0);
  return normalize(t * dot(t, u) / max(t.z, 1e-4) - u);
}

// ---------------------------------------------------------------------------
// Fast seamless procedural value noise for capillary ripples & foam breakup
// ---------------------------------------------------------------------------
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + vec2(1.7, 9.2);
    a *= 0.48;
  }
  return v;
}

vec3 capillaryNormal(vec2 xz, float time) {
  float eps = 0.06;
  // Octave 1 — slow cross-wind swells
  vec2 p1 = xz * 1.15 + vec2(time * 0.22, -time * 0.16);
  float h10 = fbm2(p1);
  float h1x = fbm2(p1 + vec2(eps, 0.0));
  float h1z = fbm2(p1 + vec2(0.0, eps));
  vec3 n1 = normalize(vec3((h10 - h1x) * 0.48, (h10 - h1z) * 0.48, 1.0));

  // Octave 2 — finer opposing capillary drift
  vec2 p2 = xz * 2.85 + vec2(-time * 0.31, time * 0.27);
  float h20 = fbm2(p2);
  float h2x = fbm2(p2 + vec2(eps, 0.0));
  float h2z = fbm2(p2 + vec2(0.0, eps));
  vec3 n2 = normalize(vec3((h20 - h2x) * 0.28, (h20 - h2z) * 0.28, 1.0));

  return blendRNM(n1, n2);
}

// Restrained Mood 3 rain dimples (< 8% crest contrast)
vec2 rainRippleGrad(vec2 xz, float t) {
  vec2 cell = floor(xz * 0.95);
  vec2 local = fract(xz * 0.95) - 0.5;
  float seed = hash21(cell);
  float phase = fract(t * (0.65 + seed * 0.35) + seed * 7.13);
  vec2 jitter = (vec2(hash21(cell + 13.7), hash21(cell + 41.3)) - 0.5) * 0.42;
  vec2 d = local - jitter;
  float dist = length(d) + 1e-4;
  float ring = sin((dist - phase * 0.46) * 42.0);
  float env = exp(-(((dist - phase * 0.46) * 14.0) * ((dist - phase * 0.46) * 14.0))) * (1.0 - phase) * smoothstep(0.02, 0.14, phase);
  return (d / dist) * ring * env * 0.055;
}

// ---------------------------------------------------------------------------
// Exact Three.js r174 CubeUV PMREM Lookup (Laptop / Mobile reflection path)
// ---------------------------------------------------------------------------
float getCubeFace(vec3 dir) {
  vec3 ad = abs(dir);
  if (ad.x > ad.z) {
    return ad.x > ad.y ? (dir.x > 0.0 ? 0.0 : 3.0) : (dir.y > 0.0 ? 1.0 : 4.0);
  }
  return ad.z > ad.y ? (dir.z > 0.0 ? 2.0 : 5.0) : (dir.y > 0.0 ? 1.0 : 4.0);
}

vec2 getCubeFaceUV(vec3 dir, float face) {
  vec2 uv;
  if (face == 0.0) uv = vec2(dir.z, dir.y) / abs(dir.x);
  else if (face == 1.0) uv = vec2(-dir.x, -dir.z) / abs(dir.y);
  else if (face == 2.0) uv = vec2(-dir.x, dir.y) / abs(dir.z);
  else if (face == 3.0) uv = vec2(-dir.z, dir.y) / abs(dir.x);
  else if (face == 4.0) uv = vec2(-dir.x, dir.z) / abs(dir.y);
  else uv = vec2(dir.x, dir.y) / abs(dir.z);
  return 0.5 * (uv + 1.0);
}

vec3 bilinearCubeUVSample(vec3 dir, float mipInt) {
  float face = getCubeFace(dir);
  float filterInt = max(4.0 - mipInt, 0.0);
  mipInt = max(mipInt, 4.0);
  float faceSize = exp2(mipInt);
  vec2 uv = getCubeFaceUV(dir, face) * (faceSize - 2.0) + 1.0;
  if (face > 2.0) {
    uv.y += faceSize;
    face -= 3.0;
  }
  uv.x += face * faceSize;
  uv.x += filterInt * 3.0 * 16.0;
  uv.y += 4.0 * (exp2(uCubeUvMaxMip) - faceSize);
  uv *= uCubeUvTexelSize;
  return texture(uEnvMap, uv).rgb;
}

float roughnessToCubeMip(float r) {
  if (r >= 0.8) return (1.0 - r) * (-1.0 - (-2.0)) / (1.0 - 0.8) - 2.0;
  if (r >= 0.4) return (0.8 - r) * (2.0 - (-1.0)) / (0.8 - 0.4) - 1.0;
  if (r >= 0.305) return (0.4 - r) * (3.0 - 2.0) / (0.4 - 0.305) + 2.0;
  if (r >= 0.21) return (0.305 - r) * (4.0 - 3.0) / (0.305 - 0.21) + 3.0;
  return -2.0 * log2(1.16 * max(r, 0.001));
}

vec3 samplePmrem(vec3 dir, float roughness) {
  float mip = clamp(roughnessToCubeMip(roughness), -2.0, uCubeUvMaxMip);
  float mipF = fract(mip);
  float mipInt = floor(mip);
  vec3 c0 = bilinearCubeUVSample(dir, mipInt);
  if (mipF < 0.001) return c0;
  vec3 c1 = bilinearCubeUVSample(dir, mipInt + 1.0);
  return mix(c0, c1, mipF);
}

// ---------------------------------------------------------------------------
// Linearize Perspective Depth
// ---------------------------------------------------------------------------
float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uCameraNear * uCameraFar) /
         max(uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear), 1e-4);
}

// ---------------------------------------------------------------------------
// Restrained Aged-Petrol / Bronze Thin-Film Oil Iridescence (0.25 - 0.42 sheen)
// ---------------------------------------------------------------------------
vec3 oilThinFilmTint(float ndv, float thicknessPhase) {
  // Subtle physical spectral interference around bronze/petrol/teal (never neon rainbow)
  float opd = 2.0 * 1.38 * (0.42 + 0.58 * ndv) + thicknessPhase * 0.45;
  vec3 phase = cos(vec3(0.0, 1.35, 2.55) + opd * 4.4) * 0.5 + 0.5;
  vec3 petrol = mix(vec3(0.14, 0.26, 0.30), vec3(0.56, 0.42, 0.22), phase.r * 0.65 + phase.g * 0.35);
  return mix(petrol, vec3(0.24, 0.40, 0.36), phase.b * 0.42);
}

// ---------------------------------------------------------------------------
// Oculus-Anchored Chromatic Caustics (< 25% crest luma)
// ---------------------------------------------------------------------------
float causticPattern(vec2 p, float t) {
  vec2 q = p * 1.25 + vec2(t * 0.14, -t * 0.11);
  float a = sin(q.x * 2.3 + sin(q.y * 2.9 + t * 0.55));
  float b = cos(q.y * 2.5 - cos(q.x * 2.1 - t * 0.48));
  float c = sin((q.x + q.y) * 1.9 + sin((q.x - q.y) * 2.2 + t * 0.36));
  float net = abs(a * b * 0.65 + c * 0.35);
  return pow(1.0 - clamp(net, 0.0, 1.0), 4.0);
}

#include <packing>

// Key-light shadow falling on the water surface itself (bells, hammers, enemies, columns)
float surfaceShadow(vec3 p, vec3 n) {
  if (uHasShadow < 0.5) return 1.0;
  vec4 sc = uShadowMatrix * vec4(p + n * 0.03, 1.0);
  vec3 c = sc.xyz / sc.w;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float lit = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float d = unpackRGBAToDepth(texture(uShadowMap, c.xy + vec2(float(x), float(y)) * uShadowTexel * 1.6));
      lit += step(c.z - 0.0012, d);
    }
  }
  return lit / 9.0;
}

// Two-octave cellular web (F2 - F1): bright cell walls, open centres
float foamWeb(vec2 p) {
  p += 0.35 * vec2(fbm2(p * 1.7), fbm2(p * 1.7 + 5.2));
  float web = 0.0;
  float amp = 0.62;
  for (int o = 0; o < 2; o++) {
    vec2 ip = floor(p);
    vec2 ff = fract(p);
    float d1 = 8.0;
    float d2 = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 r = g + vec2(hash21(ip + g), hash21(ip + g + 17.3)) - ff;
        float dd = dot(r, r);
        if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) { d2 = dd; }
      }
    }
    web += amp * (1.0 - smoothstep(0.02, 0.36, sqrt(d2) - sqrt(d1)));
    p = p * 2.3 + 9.1;
    amp = 0.38;
  }
  return web;
}

void main() {
  // Elliptical soft clip inside beveled masonry rim
  float rx = uBasinRadius;
  float rz = mix(uBasinRadius, uBasinRadius * 0.87, uElliptical);
  float ellR = length(vec2(vWorldPos.x / rx, vWorldPos.z / rz));
  if (ellR > 1.012) discard;

  vec2 screenUv = gl_FragCoord.xy / uResolution;
  vec3 V = normalize(cameraPosition - vWorldPos);

  // Sample wave field: [h, dh/dx, dh/dz, kappa_norm]
  vec4 wave = sampleWaveField(vWaveUv);
  float h = clamp(wave.x, -1.25, 1.25) * vEdgeMask;
  float dhdx = wave.y * vEdgeMask;
  float dhdz = wave.z * vEdgeMask;
  float kappa = max(0.0, wave.w) * vEdgeMask;

  // Dual-octave scrolling capillary normals (tangent-space) + Mood 3 rain dimples
  vec3 capN = capillaryNormal(vWorldPos.xz, uTime);
  if (uRainIntensity > 0.01) {
    vec2 rGrad = rainRippleGrad(vWorldPos.xz, uTime) * uRainIntensity;
    capN = normalize(vec3(capN.x - rGrad.x, capN.y - rGrad.y, capN.z));
  }
  // Slightly calm capillaries when Overdrive oil film slicks the surface
  capN = normalize(mix(capN, vec3(0.0, 0.0, 1.0), uOverdrive * 0.45));

  // Blend wave-solver macro normal with capillary micro-normal via RNM
  vec3 macroT = normalize(vec3(-dhdx * 1.15, -dhdz * 1.15, 1.0));
  vec3 combinedT = blendRNM(macroT, capN);
  // World normal (Y-up)
  vec3 N = normalize(vec3(combinedT.x, max(combinedT.z, 0.08), combinedT.y));

  float ndv = clamp(dot(N, V), 0.001, 1.0);
  float shadow = surfaceShadow(vWorldPos, N);
  float ndl = clamp(dot(N, uKeyDir), 0.0, 1.0) * mix(0.12, 1.0, shadow);

  // -------------------------------------------------------------------------
  // Kaplanyan-Hill Geometric Specular Anti-Aliasing (Guide §4.6)
  // -------------------------------------------------------------------------
  vec3 dndu = dFdx(N);
  vec3 dndv = dFdy(N);
  float nVariance = 0.25 * (dot(dndu, dndu) + dot(dndv, dndv));
  float kernelRough2 = min(2.0 * nVariance, 0.18);
  float baseRough = mix(0.045, 0.032, uOverdrive);
  float roughness = sqrt(clamp(baseRough * baseRough + kernelRough2, 0.0016, 1.0));

  // -------------------------------------------------------------------------
  // Depth-Aware Refraction & Analytical Beer-Lambert Absorption (Zero feedback!)
  // -------------------------------------------------------------------------
  float fragDepthLin = linearizeDepth(gl_FragCoord.z);
  float rawOpaqueDepth = texture(uOpaqueDepth, screenUv).r;
  float opaqueDepthLin = linearizeDepth(rawOpaqueDepth);
  float baseWaterDepth = max(opaqueDepthLin - fragDepthLin, 0.0);

  // Scale refraction offset smoothly by wave slope and local depth (zero offset at rim/buoys)
  float refractScale = clamp(baseWaterDepth * 0.045, 0.0, 0.028);
  vec2 refractOffset = N.xz * refractScale;
  vec2 refractUv = clamp(screenUv + refractOffset, 0.002, 0.998);

  // Reject refraction rays that hit foreground objects above the water plane
  float refOpaqueLin = linearizeDepth(texture(uOpaqueDepth, refractUv).r);
  if (refOpaqueLin < fragDepthLin + 0.01) {
    refractUv = screenUv;
    refOpaqueLin = opaqueDepthLin;
  }
  float waterDepth = max(refOpaqueLin - fragDepthLin, 0.0);
  vec3 underColor = texture(uOpaqueColor, refractUv).rgb;

  // Beer-Lambert volumetric attenuation over submerged dark slate
  vec3 transmittance = exp(-uAbsorbSigma * waterDepth * 1.15);
  vec3 deepScatter = uScatterTint * (0.09 + 0.22 * ndl * uKeyIntensity * 0.35);
  vec3 refracted = underColor * transmittance + deepScatter * (1.0 - transmittance);

  // -------------------------------------------------------------------------
  // Oculus-Anchored Chromatic Caustics (< 25% crest luma)
  // -------------------------------------------------------------------------
  float oculusDist = length(vWorldPos.xz - uOculusCenter);
  float oculusMask = 1.0 - smoothstep(uOculusRadius * 0.55, uOculusRadius * 1.35, oculusDist);
  float depthFade = smoothstep(0.05, 0.35, waterDepth) * exp(-waterDepth * 0.52);
  vec2 cPos = vWorldPos.xz + N.xz * waterDepth * 0.42;
  float cR = causticPattern(cPos + vec2(0.022, 0.0), uTime);
  float cG = causticPattern(cPos, uTime);
  float cB = causticPattern(cPos - vec2(0.020, 0.010), uTime);
  // Light has crossed water by the time it reaches the floor, so red is already partly absorbed
  vec3 caustics = vec3(cR, cG, cB) * uKeyColor * vec3(0.74, 0.94, 1.06) * uCausticStrength * 0.85 * oculusMask * depthFade * mix(0.15, 1.0, shadow);
  // Strictly clamp caustics below 0.24 linear so they never compete with constructive crests
  float cLuma = dot(caustics, LUMA_709);
  if (cLuma > 0.24) {
    caustics *= 0.24 / cLuma;
  }
  refracted += caustics * transmittance;

  // -------------------------------------------------------------------------
  // HDR Planar Reflection (Desktop) OR Exact PMREM CubeUV (Laptop / Mobile)
  // -------------------------------------------------------------------------
  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.02);

  vec3 envRefl;
  if (uHasPlanar > 0.5) {
    // Mirrored camera across y = 0 renders mirrored vertically -> flip Y in screenUv
    vec2 reflUv = vec2(screenUv.x, 1.0 - screenUv.y);
    // Clamped wave-slope distortion prevents UV tearing at steep crest walls
    vec2 slopeShift = clamp(N.xz * vec2(0.055, 0.042), vec2(-0.045), vec2(0.045));
    vec2 pUv = clamp(reflUv + slopeShift, 0.004, 0.996);
    envRefl = texture(uPlanarTex, pUv).rgb;
  } else {
    envRefl = samplePmrem(R, roughness) * uEnvIntensity;
  }

  // Clamp reflection spikes from background fire braziers in Twilight so they never mask crests
  float reflLuma = dot(envRefl, LUMA_709);
  if (reflLuma > 1.15 && uBrazierIntensity > 0.01) {
    envRefl *= mix(1.0, 1.15 / reflLuma, 0.85);
  }

  // Fresnel F0: 0.02 clean water -> 0.04 oil-film overdrive
  float f0 = mix(0.02, 0.04, uOverdrive);
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - ndv, 5.0);

  // Subtle SHIFT thin-film oil iridescence (0.25-0.42 Fresnel sheen, never rainbow candy)
  vec3 filmColor = vec3(1.0);
  if (uOverdrive > 0.001) {
    float filmNoise = fbm2(vWorldPos.xz * 0.65 + vec2(uTime * 0.06, -uTime * 0.04));
    vec3 irid = oilThinFilmTint(ndv, filmNoise);
    float sheenAmt = uOverdrive * mix(0.25, 0.42, clamp(1.0 - ndv, 0.0, 1.0));
    filmColor = mix(vec3(1.0), irid * 1.65, sheenAmt);
  }

  // -------------------------------------------------------------------------
  // GGX Direct Key Specular Lobe (with AA roughness)
  // -------------------------------------------------------------------------
  vec3 H = normalize(uKeyDir + V);
  float ndh = clamp(dot(N, H), 0.0, 1.0);
  float a2 = roughness * roughness * roughness * roughness;
  float denom = (ndh * ndh * (a2 - 1.0) + 1.0);
  float D = a2 / max(PI * denom * denom, 1e-5);
  float kSpec = clamp(D * fresnel * ndl * 0.14, 0.0, 3.6);
  vec3 keySpec = uKeyColor * uKeyIntensity * kSpec;

  // -------------------------------------------------------------------------
  // Twilight Perimeter Brazier Specular Reflection (CLAMPED < 1.15 linear HDR!)
  // -------------------------------------------------------------------------
  vec3 brazierSpec = vec3(0.0);
  if (uBrazierIntensity > 0.01) {
    vec3 toBrazier = uBrazierPos - vWorldPos;
    float bDist = length(toBrazier);
    vec3 Lb = toBrazier / max(bDist, 1e-4);
    vec3 Hb = normalize(Lb + V);
    float ndhb = clamp(dot(N, Hb), 0.0, 1.0);
    float brRough = max(roughness, 0.085);
    float ba2 = brRough * brRough * brRough * brRough;
    float bDen = (ndhb * ndhb * (ba2 - 1.0) + 1.0);
    float bD = ba2 / max(PI * bDen * bDen, 1e-5);
    float atten = 1.0 / max(1.0 + bDist * bDist * 0.18, 1.0);
    brazierSpec = uBrazierColor * (bD * uBrazierIntensity * atten * 0.045);
    float bLuma = dot(brazierSpec, LUMA_709);
    if (bLuma > 1.12) {
      brazierSpec *= 1.12 / bLuma;
    }
  }

  keySpec *= shadow;

  // Combine refracted underwater slate + Fresnel HDR reflection + direct glints
  vec3 color = mix(refracted, envRefl * filmColor, clamp(fresnel * 0.94, 0.0, 0.92));
  color += keySpec + brazierSpec;

  // Glowing things: a pool of colour in the water under each, and a rippling streak towards the eye
  vec3 glowR = reflect(-V, N);
  for (int i = 0; i < 6; i++) {
    if (i >= uGlowCount) break;
    vec3 toG = uGlowPos[i].xyz - vWorldPos;
    float g2 = dot(toG, toG);
    float gd = sqrt(max(g2, 1e-4));
    float aim = dot(glowR, toG) / gd;
    float streak = exp((aim - 1.0) * 26.0) / (1.0 + g2 * 0.10);
    float under = exp(-g2 * 0.85) * 0.55 + 0.16 / (1.0 + g2 * 1.6);
    color += uGlowColor[i] * uGlowPos[i].w * (streak * 1.25 + under * (0.55 + 0.45 * N.y));
  }

  // -------------------------------------------------------------------------
  // WAVE-SOUP READABILITY HIERARCHY:
  //  - Calm & medium ripples stay crystal-clear dark obsidian-slate
  //  - Constructive high-curvature antinode crests brighten crisply (> 1.35 HDR)
  // -------------------------------------------------------------------------
  float crestAmp = smoothstep(0.26, 0.72, h);
  float crestKappa = smoothstep(0.12, 0.55, kappa);
  float antinodeMask = clamp(crestAmp * (0.42 + 0.75 * crestKappa) + crestKappa * 0.16, 0.0, 1.0);

  // Subsurface edge translucency on lifted thin wave sheets
  float backScatter = pow(clamp(dot(V, -uKeyDir + N * 0.35), 0.0, 1.0), 3.0);
  vec3 sssTint = mix(uScatterTint * 1.45, vec3(0.45, 0.72, 0.78), 0.45);
  color += sssTint * (crestAmp * backScatter * 0.24 * uKeyIntensity * 0.35);

  // Crisp aerated crest highlight -> strictly narrow ribbons on breaking peaks feeding Bloom(1.30)
  float web = 0.0;
  if (antinodeMask > 0.12) {
    web = foamWeb(vWorldPos.xz * 3.4 + N.xz * 0.5 + vec2(uTime * 0.10, -uTime * 0.07));
    // Coverage grows from loose threads to a torn sheet, but always keeps holes
    float cover = smoothstep(0.12, 0.72, antinodeMask);
    float crestFoam = smoothstep(1.02 - cover * 0.92, 1.16 - cover * 0.55, web + cover * 0.28) *
                      smoothstep(0.02, 0.2, cover);
    vec3 foamLit = mix(vec3(0.42, 0.52, 0.58), vec3(1.22, 1.26, 1.30), web) *
                   (0.38 + 0.62 * ndl) * mix(vec3(1.0), uKeyColor, 0.35);
    color = mix(color, foamLit, crestFoam * 0.88);
  }

  // Peak hot core strictly on extreme constructive spikes (blooms cleanly!)
  float peakCore = smoothstep(0.84, 1.18, abs(h) + kappa * 0.52);
  color += vec3(0.98, 1.00, 1.08) * peakCore * web * (0.55 + 0.35 * uOverdrive);

  // -------------------------------------------------------------------------
  // Convergence-Node Caustic Focus Glints (up to 4 active nodes)
  // -------------------------------------------------------------------------
  for (int i = 0; i < 4; i++) {
    vec4 node = uConvergenceNodes[i];
    if (node.z > 0.01) {
      float nd = length(vWorldPos.xz - node.xy);
      float grow = fract(uTime * 1.6 + float(i) * 0.37);
      float target = exp(-(((nd - 0.30) * 22.0) * ((nd - 0.30) * 22.0)));
      float closing = exp(-(((nd - mix(0.95, 0.30, grow)) * 16.0) * ((nd - mix(0.95, 0.30, grow)) * 16.0))) * grow;
      float core = exp(-nd * nd * 190.0);
      vec3 nodeGlow = vec3(1.55, 1.18, 0.62);
      color += nodeGlow * (target * 0.55 + closing * 0.42 + core * 1.3) * node.z;
    }
  }

  // -------------------------------------------------------------------------
  // Gentle Optical Swirling Vortex Foam Mask
  // -------------------------------------------------------------------------
  if (abs(uVortexInfo.z) > 0.02) {
    vec2 dv = vWorldPos.xz - uVortexInfo.xy;
    float vd = length(dv);
    float rCore = max(uVortexInfo.w, 0.35);
    float ang = atan(dv.y, dv.x);
    float swirlDir = sign(uVortexInfo.z);
    float strength = clamp(abs(uVortexInfo.z) / 3.5, 0.0, 1.0);
    float spiral = sin(ang * 3.0 + swirlDir * log(max(vd, 0.08)) * 5.2 - uTime * 4.8 * swirlDir);
    float spiralMask = smoothstep(0.25, 0.95, spiral) *
                       exp(-vd * 0.95) *
                       smoothstep(0.06, rCore * 0.65, vd);
    float eyeRing = exp(-(((vd - rCore * 0.38) * 8.5) * ((vd - rCore * 0.38) * 8.5)));
    float lockFlash = uVortexLockGlint * exp(-vd * vd * 6.0);
    vec3 vortexFoam = vec3(0.68, 0.78, 0.86) * spiralMask * 0.38 * strength;
    vortexFoam += vec3(0.95, 1.02, 1.12) * eyeRing * 0.32 * strength;
    vortexFoam += vec3(1.58, 1.56, 1.48) * lockFlash * 1.15;
    color += vortexFoam;
  }

  // Soft shoreline meniscus brightening where water meets beveled wet travertine
  float shore = smoothstep(0.90, 0.992, ellR) * (1.0 - smoothstep(0.992, 1.012, ellR));
  color += vec3(0.16, 0.19, 0.22) * shore * (0.35 + 0.65 * ndl);

  // Match scene exponential atmospheric fog so water blends into background colonnade
  float camDist = length(cameraPosition - vWorldPos);
  float fogFactor = 1.0 - exp(-((camDist * uFogDensity) * (camDist * uFogDensity)));
  color = mix(color, uFogColor, clamp(fogFactor, 0.0, 0.95));

  // Smooth alpha fade only on outermost 1.5% edge to eliminate hard pixel stair-step
  float alpha = 1.0 - smoothstep(0.985, 1.012, ellR);
  // One bad pixel would be smeared over the whole screen by bloom
  if (any(isnan(color)) || any(isinf(color))) color = uFogColor;
  fragColor = vec4(clamp(color, vec3(0.0), vec3(60.0)), alpha);
}
`;

export function createWaterMaterial(
  waveTex: THREE.DataTexture,
  wavePrevTex: THREE.DataTexture,
  opaqueColor: THREE.Texture,
  opaqueDepth: THREE.Texture,
  planarTex: THREE.Texture,
  envMap: THREE.Texture,
): THREE.ShaderMaterial {
  const uniforms: WaterUniforms = {
    uGlowCount: { value: 0 },
    uGlowPos: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
    uGlowColor: { value: Array.from({ length: 6 }, () => new THREE.Color()) },
    uWaveTex: { value: waveTex },
    uWavePrevTex: { value: wavePrevTex },
    uWaveMix: { value: 1 },
    uShadowMap: { value: null },
    uShadowMatrix: { value: new THREE.Matrix4() },
    uShadowTexel: { value: 1 / 2048 },
    uHasShadow: { value: 0 },
    uOpaqueColor: { value: opaqueColor },
    uOpaqueDepth: { value: opaqueDepth },
    uPlanarTex: { value: planarTex },
    uEnvMap: { value: envMap },
    uHasPlanar: { value: 0 },
    uUseBicubic: { value: 1 },
    uCubeUvTexelSize: { value: new THREE.Vector2(1 / 768, 1 / 1024) },
    uCubeUvMaxMip: { value: 8 },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uWorldSpan: { value: 12.0 },
    uBasinRadius: { value: 5.75 },
    uElliptical: { value: 0 },
    uCameraNear: { value: 0.1 },
    uCameraFar: { value: 120.0 },
    uKeyDir: { value: new THREE.Vector3(0.32, 0.78, -0.54).normalize() },
    uKeyColor: { value: new THREE.Color(0xfff0d4) },
    uKeyIntensity: { value: 3.2 },
    uSkyTopColor: { value: new THREE.Color(0x3a5275) },
    uSkyHorizonColor: { value: new THREE.Color(0x8a7d6b) },
    uFogColor: { value: new THREE.Color(0x1b2029) },
    uFogDensity: { value: 0.018 },
    uAbsorbSigma: { value: new THREE.Vector3(0.78, 0.42, 0.28) },
    uScatterTint: { value: new THREE.Color(0x0d2830) },
    uCausticStrength: { value: 0.34 },
    uRainIntensity: { value: 0 },
    uOverdrive: { value: 0 },
    uBrazierColor: { value: new THREE.Color(0xff9238) },
    uBrazierIntensity: { value: 0 },
    uBrazierPos: { value: new THREE.Vector3(0, 0.75, 5.35) },
    uVortexInfo: { value: new THREE.Vector4(0, 0, 0, 0.6) },
    uVortexLockGlint: { value: 0 },
    uConvergenceNodes: {
      value: [
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
      ],
    },
    uEnvIntensity: { value: 1.0 },
    uOculusRadius: { value: 3.6 },
    uOculusCenter: { value: new THREE.Vector2(0, -0.4) },
  };

  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

export function syncCubeUvUniforms(mat: THREE.ShaderMaterial, envMap: THREE.Texture): void {
  const uniforms = mat.uniforms as WaterUniforms;
  uniforms.uEnvMap.value = envMap;
  const img = envMap.image as { width?: number; height?: number } | undefined;
  const w = img?.width ?? 768;
  const h = img?.height ?? 1024;
  if (w > 0 && h > 0) {
    uniforms.uCubeUvTexelSize.value.set(1 / w, 1 / h);
    uniforms.uCubeUvMaxMip.value = Math.max(4, Math.round(Math.log2(w / 3)));
  }
}
