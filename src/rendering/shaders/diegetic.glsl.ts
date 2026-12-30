/**
 * src/rendering/shaders/diegetic.glsl.ts
 * Optical-only diegetic world cues for ANTINODE (ZERO flat neon arcade decals!):
 *  1. LMB Plunge footprint: warm brass water-shadow penumbra + subtle concentric refraction ring
 *     + pulsing molten-bronze 50% / 100% collar flare (iOS visual haptic parity!)
 *  2. RMB Rankine vortex current ribbon: curved surface-foam guide streak along aim vector
 *  3. Triad I -> IV -> V sweeping golden dome-ring shockwave on completion
 */

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 1. LMB Optical Brass Water-Shadow Penumbra & Plunge Collar Flare
// ---------------------------------------------------------------------------
const PLUNGE_RETICLE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PLUNGE_RETICLE_FRAG = /* glsl */ `
uniform float uCharge;       // 0..1
uniform float uActive;       // 0..1 smooth visibility
uniform float uTime;
uniform float uFlare;        // 1 -> 0 molten-bronze 50%/100% detent flare

varying vec2 vUv;

void main() {
  if (uActive < 0.01) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  // Inner soft warm-dark water-shadow penumbra mimicking suspended brass stylus
  float penumbra = exp(-r * r * 5.2) * (0.28 + 0.34 * uCharge);

  // Subtle concentric refraction ring contracting gently as charge builds
  float ringRadius = mix(0.86, 0.42, uCharge);
  float ringDist = abs(r - ringRadius);
  float ring = exp(-ringDist * ringDist * 520.0);

  // Secondary delicate harmonic ripple ring
  float r2Dist = abs(r - fract(ringRadius + uTime * 0.25) * 0.92);
  float ring2 = exp(-r2Dist * r2Dist * 280.0) * 0.28 * uCharge;

  // Molten-bronze collar flare at 50% / 100% charge thresholds (iOS tactile parity!)
  float flareRing = exp(-(((r - 0.56) * 14.0) * ((r - 0.56) * 14.0))) * uFlare;

  vec3 bronze = vec3(0.84, 0.60, 0.28);
  vec3 hotBronze = vec3(1.55, 1.12, 0.56); // exceeds 1.30 cleanly on 100% peak flare

  // Alpha-blended subtle brass reflection + faint dark shadow interior
  vec3 col = mix(vec3(0.06, 0.05, 0.03), bronze, clamp(ring + ring2, 0.0, 1.0));
  col += hotBronze * flareRing * 0.85;
  float alpha = clamp((penumbra * 0.42 + ring * 0.52 + ring2 + flareRing * 0.68) * uActive, 0.0, 0.85);

  gl_FragColor = vec4(col, alpha);
}
`;

export function createPlungeReticleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCharge: { value: 0 },
      uActive: { value: 0 },
      uTime: { value: 0 },
      uFlare: { value: 0 },
    },
    vertexShader: PLUNGE_RETICLE_VERT,
    fragmentShader: PLUNGE_RETICLE_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

// ---------------------------------------------------------------------------
// 2. RMB Curved Surface-Foam Vortex Current Ribbon
// ---------------------------------------------------------------------------
const RIBBON_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RIBBON_FRAG = /* glsl */ `
uniform float uTime;
uniform float uStrength; // 0..1
uniform float uLocked;   // 0..1 white-crest snap flash

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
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
  if (uStrength < 0.01) discard;
  // vUv.x across ribbon width [-1..1], vUv.y along launch vector [0..1]
  float across = abs(vUv.x * 2.0 - 1.0);
  float widthFade = exp(-across * across * 7.5);
  float lengthFade = smoothstep(0.0, 0.10, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));

  // Streaming aerated foam filaments traveling along current vector
  float stream = noise2(vec2(vUv.x * 11.0, vUv.y * 8.0 - uTime * 3.8)) * 0.6 +
                 noise2(vec2(vUv.x * 22.0 + 1.3, vUv.y * 16.0 - uTime * 6.2)) * 0.4;
  float edgeFilaments = exp(-(((across - 0.52) * 9.0) * ((across - 0.52) * 9.0))) * 0.55;

  float foam = (widthFade * 0.52 + edgeFilaments) * lengthFade * (0.45 + 0.75 * stream);
  vec3 col = mix(vec3(0.68, 0.78, 0.85), vec3(1.38, 1.44, 1.50), uLocked * 0.65);
  float alpha = clamp(foam * uStrength * 0.68, 0.0, 0.78);
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(col, alpha);
}
`;

export function createVortexRibbonMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStrength: { value: 0 },
      uLocked: { value: 0 },
    },
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// 3. Triad I -> IV -> V Sweeping Golden Dome-Ring Shockwave
// ---------------------------------------------------------------------------
const SHOCKWAVE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHOCKWAVE_FRAG = /* glsl */ `
uniform float uProgress; // 0 -> 1
uniform float uOpacity;

varying vec2 vUv;

void main() {
  if (uOpacity < 0.01) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float ringR = mix(0.08, 0.94, uProgress);
  float w = mix(0.045, 0.095, uProgress);
  float ring = exp(-(((r - ringR) / w) * ((r - ringR) / w)));
  float trailing = smoothstep(ringR - 0.24, ringR, r) * step(r, ringR) * 0.22;

  // Warm molten gold crest transitioning smoothly above bloom threshold 1.30 on early flash
  vec3 gold = mix(vec3(1.18, 0.86, 0.42), vec3(1.85, 1.48, 0.88), (1.0 - uProgress) * 0.72);
  float alpha = clamp((ring + trailing) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(gold * alpha, alpha);
}
`;

export function createTriadShockwaveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: SHOCKWAVE_VERT,
    fragmentShader: SHOCKWAVE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
