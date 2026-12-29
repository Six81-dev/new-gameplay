/**
 * src/rendering/shaders/optics.glsl.ts
 * Volumetric oculus sun-shaft cone shader, backlit Mie dust mote shader,
 * and custom pmndrs/postprocessing Effect classes:
 *  - AgXPunchyCDLEffect (display-linear pow(c, 1.35) + Rec. 709 saturation 1.22)
 *  - LuminanceFilmGrainEffect (monochromatic, luminance-weighted, preserves deep blacks)
 *  - GrayscaleAuditEffect (toggleable Rec. 709 luminance pass for QA verification)
 */

import * as THREE from 'three';
import { BlendFunction, Effect } from 'postprocessing';

// ---------------------------------------------------------------------------
// Volumetric Oculus Sun-Shaft Cone Shader (Layer 6b — soft Fresnel + height fade)
// ---------------------------------------------------------------------------
const SHAFT_VERT = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SHAFT_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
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
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  // Soft cylindrical Fresnel edge falloff — zero hard cone silhouette
  float edge = pow(abs(dot(N, V)), 2.4);
  // Fade gracefully near top oculus rim and down onto water plane
  float vert = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
  // Subtle drifting atmospheric dust streaks
  float drift = 0.72 + 0.28 * noise2(vec2(cos(vUv.x * 6.28318), sin(vUv.x * 6.28318)) * 2.2 + vec2(uTime * 0.04, vUv.y * 2.5 - uTime * 0.06));
  float alpha = edge * vert * drift * uOpacity;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(uColor * alpha, alpha);
}
`;

export function createOculusShaftMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffe9c2) },
      uOpacity: { value: 0.14 },
      uTime: { value: 0 },
    },
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// Backlit Mie Dust Mote Shader (pow(..., 4.0) forward scatter, Guide §5.4)
// ---------------------------------------------------------------------------
const DUST_VERT = /* glsl */ `
attribute float aSeed;

uniform float uTime;
uniform vec3 uKeyDir;

varying float vMie;
varying float vFade;
varying float vSeed;

void main() {
  vSeed = aSeed;
  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif
  vec4 wp = modelMatrix * localPos;

  vec3 V = normalize(cameraPosition - wp.xyz);
  float cosTheta = clamp(dot(V, -uKeyDir), 0.0, 1.0);
  // Strong Mie forward scatter inside sunlit oculus cone (Guide §5.4)
  vMie = 0.24 + 0.76 * pow(cosTheta, 4.0);
  float pulse = 0.72 + 0.28 * sin(uTime * 1.45 + aSeed * 19.3);
  vFade = smoothstep(0.15, 1.15, wp.y) * (1.0 - smoothstep(4.8, 6.8, wp.y)) * pulse;

  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const DUST_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;

varying float vMie;
varying float vFade;
varying float vSeed;

void main() {
  float a = clamp(vMie * vFade * uOpacity * (0.65 + 0.35 * vSeed), 0.0, 0.85);
  if (a < 0.005) discard;
  gl_FragColor = vec4(uColor * a, a);
}
`;

export function createDustMoteMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uKeyDir: { value: new THREE.Vector3(0.32, 0.78, -0.54).normalize() },
      uColor: { value: new THREE.Color(0xfff1d4) },
      uOpacity: { value: 0.28 },
    },
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// Custom Post-Processing Effect: Display-Linear AgX "Punchy" CDL Look (Guide §3.6)
// Applied immediately AFTER ToneMappingEffect(AGX) and BEFORE final sRGB encode!
// ---------------------------------------------------------------------------
const AGX_CDL_FRAG = /* glsl */ `
uniform float power;
uniform float saturation;
uniform float slope;
uniform float offset;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
  vec3 c = max(inputColor.rgb * slope + offset, vec3(0.0));
  c = pow(c, vec3(power));
  float luma = dot(c, LW);
  c = max(mix(vec3(luma), c, saturation), vec3(0.0));
  outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
}
`;

export class AgXPunchyCDLEffect extends Effect {
  constructor(power = 1.35, saturation = 1.22, slope = 1.0, offset = 0.0) {
    super('AgXPunchyCDLEffect', AGX_CDL_FRAG, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['power', new THREE.Uniform(power)],
        ['saturation', new THREE.Uniform(saturation)],
        ['slope', new THREE.Uniform(slope)],
        ['offset', new THREE.Uniform(offset)],
      ]),
    });
  }

  setLook(power: number, saturation: number): void {
    const p = this.uniforms.get('power');
    const s = this.uniforms.get('saturation');
    if (p) p.value = power;
    if (s) s.value = saturation;
  }
}

// ---------------------------------------------------------------------------
// Custom Post-Processing Effect: Luminance-Weighted Monochromatic Film Grain
// Dissolves 8-bit gradient banding in fog & water without lifting deep black shadows!
// ---------------------------------------------------------------------------
const FILM_GRAIN_FRAG = /* glsl */ `
uniform float intensity;
uniform float time;

float grainHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
  vec3 c = inputColor.rgb;
  float luma = dot(c, LW);

  // Bell-curve weighting: near 0 in deep blacks (< 0.04) and pure white highlights (> 0.92)
  float shadowGuard = smoothstep(0.015, 0.16, luma);
  float highlightGuard = 1.0 - smoothstep(0.75, 1.0, luma);
  float weight = shadowGuard * (0.35 + 0.65 * highlightGuard);

  float frameSeed = fract(time * 24.0) * 131.7;
  float n = grainHash(gl_FragCoord.xy + vec2(frameSeed, frameSeed * 1.37)) - 0.5;
  // Slightly finer temporal blend
  c += vec3(n * intensity * weight);

  outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
}
`;

export class LuminanceFilmGrainEffect extends Effect {
  private elapsed = 0;

  constructor(intensity = 0.022) {
    super('LuminanceFilmGrainEffect', FILM_GRAIN_FRAG, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['intensity', new THREE.Uniform(intensity)],
        ['time', new THREE.Uniform(0)],
      ]),
    });
  }

  update(_renderer: THREE.WebGLRenderer, _inputBuffer: THREE.WebGLRenderTarget, deltaTime = 0): void {
    this.elapsed += deltaTime;
    const t = this.uniforms.get('time');
    if (t) t.value = this.elapsed;
  }

  setIntensity(val: number): void {
    const u = this.uniforms.get('intensity');
    if (u) u.value = val;
  }
}

// ---------------------------------------------------------------------------
// Custom Post-Processing Effect: Toggleable Rec. 709 Grayscale QA Audit Pass
// ---------------------------------------------------------------------------
const GRAYSCALE_FRAG = /* glsl */ `
uniform float amount;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
  float luma = dot(inputColor.rgb, LW);
  vec3 c = mix(inputColor.rgb, vec3(luma), amount);
  outputColor = vec4(c, inputColor.a);
}
`;

export class GrayscaleAuditEffect extends Effect {
  constructor(enabled = false) {
    super('GrayscaleAuditEffect', GRAYSCALE_FRAG, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['amount', new THREE.Uniform(enabled ? 1.0 : 0.0)],
      ]),
    });
  }

  setEnabled(enabled: boolean): void {
    const u = this.uniforms.get('amount');
    if (u) u.value = enabled ? 1.0 : 0.0;
  }
}
