/**
 * src/rendering/shaders/sky.glsl.ts
 * Linear HDR sky dome per mood: gradient, drifting cloud cover and an unclamped sun disc.
 * Lives in the opaque scene, so the planar reflection and the baked PMREM both pick it up.
 */

import * as THREE from 'three';

export function createSkyDome(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const material = new THREE.ShaderMaterial({
    name: 'antinode_sky',
    uniforms: {
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uCloud: { value: 0.4 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww; // pinned to the far plane
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uTop, uHorizon, uSunDir, uSunColor;
      uniform float uCloud, uTime;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float a = 0.5, v = 0.0;
        for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03 + 7.1; a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uTop, pow(smoothstep(0.0, 0.75, up), 0.6));
        vec2 q = d.xz / (up + 0.22) * 1.3 + uTime * vec2(0.006, 0.003);
        float dens = fbm(q + 3.0);
        float cover = smoothstep(0.62 - 0.30 * uCloud, 0.90 - 0.20 * uCloud, dens) * smoothstep(0.0, 0.14, up);
        float sunAmt = max(dot(d, uSunDir), 0.0);
        // Cheap self-shadow: compare density a little way towards the sun
        float lit = clamp(0.55 + 2.2 * (dens - fbm(q + 3.0 + uSunDir.xz * 0.22)), 0.0, 1.0);
        vec3 cloud = mix(mix(uHorizon, uTop, 0.55) * 0.62, uHorizon * 1.15 + uSunColor * 0.35, lit);
        col = mix(col, cloud, cover * 0.85);
        float clear = 1.0 - cover * 0.8;
        col += uSunColor * (pow(sunAmt, 1400.0) * 18.0 * clear + pow(sunAmt, 60.0) * 0.55 * clear + pow(sunAmt, 8.0) * 0.16);
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), material);
  mesh.name = 'SkyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, material };
}
