/**
 * src/geometry/flames.ts
 * Camera-facing procedural flame: a quad with upward-scrolling noise and an HDR core that feeds bloom.
 * Mesh scale still drives flicker and size, so existing update code keeps working.
 */

import * as THREE from 'three';
import { ensureUv1 } from './helpers';

export function createFlameQuad(width: number, height: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height);
  geo.translate(0, height * 0.5, 0);
  return ensureUv1(geo);
}

export function createFlameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'antinode_flame',
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vUv = uv;
        vec4 origin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vPhase = origin.x * 1.7 + origin.z * 2.3;
        vec2 s = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        // Lean part-way to the camera so flames keep their height in the steep gameplay view
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), camUp * sign(camUp.y + 1e-4), 0.55));
        vec3 wp = origin.xyz + right * position.x * s.x + up * position.y * s.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vPhase;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float y = vUv.y;
        float t = uTime * 1.7 + vPhase;
        float n = vnoise(vec2(vUv.x * 4.0 + vPhase, y * 3.0 - t * 1.6)) * 0.6
                + vnoise(vec2(vUv.x * 9.0, y * 6.5 - t * 2.9)) * 0.4;
        float x = (vUv.x - 0.5) * 2.0 + (n - 0.5) * 0.95 * y;
        float width = 0.62 * sqrt(clamp(y * 5.0, 0.0, 1.0)) * pow(1.0 - y, 0.75);
        float body = 1.0 - smoothstep(width * 0.35, width + 0.05, abs(x));
        body *= smoothstep(0.02, 0.10, y) * smoothstep(0.0, 0.35, n + 0.55 - y * 0.75);
        if (body < 0.01) discard;
        float heat = body * (1.15 - y * 0.95) + (n - 0.5) * 0.35;
        vec3 col = mix(vec3(0.85, 0.09, 0.01), vec3(2.6, 0.72, 0.10), smoothstep(0.12, 0.55, heat));
        col = mix(col, vec3(4.6, 2.7, 1.05), smoothstep(0.55, 1.0, heat));
        gl_FragColor = vec4(col * body, body * 0.55); // premultiplied: glows, still covers a little
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
