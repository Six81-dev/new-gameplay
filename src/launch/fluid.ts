/**
 * src/launch/fluid.ts
 * Splashes as liquid. Particles fly ballistically; they are splatted into a small buffer where they
 * melt into one surface, which is then shaded as water: it bends what is behind it, mirrors the sky,
 * and carries the light of anything glowing nearby.
 */

import { Pass } from 'postprocessing';
import * as THREE from 'three';

const MAX = 1200;
export const LIGHTS = 9;
const G = 9.8;

export interface FluidLight { x: number; y: number; z: number; color: THREE.Color; power: number }

const SPLAT_VERT = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iVel;
varying vec2 vQ;
varying float vZ;
varying float vR;
varying float vFoam;
void main() {
  vec4 c = viewMatrix * vec4(iPos.xyz, 1.0);
  vec2 v = (viewMatrix * vec4(iVel.xyz, 0.0)).xy;
  float sp = length(v);
  vec2 d = sp > 0.001 ? v / sp : vec2(0.0, 1.0);
  // Drawn out along its flight, so a run of drops reads as a rope
  float st = 1.0 + min(1.5, sp * 0.16);
  vec2 p = position.xy;
  vQ = p;
  vR = iPos.w;
  vZ = -c.z;
  vFoam = iVel.w;
  float size = iPos.w * 1.75;
  c.xy += (d * p.y * st + vec2(d.y, -d.x) * p.x / sqrt(st)) * size;
  gl_Position = projectionMatrix * c;
}`;

const SPLAT_FRAG = /* glsl */ `
varying vec2 vQ;
varying float vZ;
varying float vR;
varying float vFoam;
void main() {
  float d2 = dot(vQ, vQ);
  if (d2 >= 1.0) discard;
  float k = (1.0 - d2) * (1.0 - d2);
  gl_FragColor = vec4(k, k * vZ, k * vR, k * vFoam);
}`;

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const SHADE_FRAG = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uField;
uniform sampler2D uDepth;
uniform vec2 uTexel;
uniform float uTime;
uniform vec2 uNearFar;
uniform mat4 uCamWorld;
uniform mat4 uInvProj;
uniform float uPxWorld;
uniform vec3 uCam;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
uniform int uCount;
uniform vec4 uLight[${LIGHTS}];
uniform vec3 uLightCol[${LIGHTS}];
varying vec2 vUv;

const float EDGE = 0.30;

/** Rounded height of the liquid, 0 at its edge and flattening where a lot of it piles up. */
float body(vec4 f) {
  float t = max(f.r - EDGE, 0.0);
  // Round at the edge, still rising slowly in the middle so a sheet keeps its folds
  return sqrt(t / (t + 0.55)) * 0.8 + min(t, 4.0) * 0.12;
}

vec3 sky(vec3 d) {
  float up = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uSkyLow, uSkyTop, smoothstep(0.0, 0.7, up));
  return mix(c, vec3(0.05, 0.07, 0.12), clamp(-d.y * 2.5, 0.0, 0.85));
}

void main() {
  vec4 base = texture2D(uScene, vUv);
  gl_FragColor = base;
  vec4 f = texture2D(uField, vUv);
  if (f.r < EDGE) return;

  float w = 1.0 / max(f.r, 1e-4);
  float dist = f.g * w;
  float rad = f.b * w;
  float foam = clamp(f.a * w, 0.0, 1.0);

  float zn = texture2D(uDepth, vUv).r * 2.0 - 1.0;
  float solid = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - zn * (uNearFar.y - uNearFar.x));
  if (solid < dist - 0.12) return;

  vec2 e = uTexel * 1.25;
  float hx = body(texture2D(uField, vUv + vec2(e.x, 0.0))) - body(texture2D(uField, vUv - vec2(e.x, 0.0)));
  float hy = body(texture2D(uField, vUv + vec2(0.0, e.y))) - body(texture2D(uField, vUv - vec2(0.0, e.y)));
  float h = body(f);
  // How far apart those samples are out in the world
  float span = 2.5 * uPxWorld * dist;
  vec3 nv = normalize(vec3(-vec2(hx, hy) * rad * 1.7 / max(span, 1e-4), 1.0));
  vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, 0.5, 1.0);
  vec3 ray = vp.xyz / vp.w;
  vec3 P = (uCamWorld * vec4(ray * (dist / max(-ray.z, 1e-4)), 1.0)).xyz;
  vec3 V = normalize(uCam - P);
  // Fine ripples running over the skin, so big pieces never look moulded
  vec3 q = P * 7.5 + vec3(0.0, -uTime * 5.0, 0.0);
  vec2 rip = vec2(
    sin(q.x * 1.7 + q.y * 1.1 + sin(q.z * 1.3)) + 0.7 * sin(q.y * 2.9 - q.x * 1.9 + q.z),
    sin(q.y * 1.9 + q.z * 1.2 + sin(q.x * 1.5)) + 0.7 * sin(q.z * 2.3 + q.y * 3.1 - q.x));
  nv = normalize(nv + vec3(rip * 0.11 * smoothstep(0.1, 0.8, h), 0.0));
  vec3 N = normalize(mat3(uCamWorld) * nv);
  float thick = rad * (0.35 + 2.2 * h) * clamp(f.r, 0.5, 2.6);

  // Glass-like bend of everything behind it, water and toys included, split slightly by colour
  vec2 bend = -nv.xy * (0.16 + thick * 0.7) / dist;
  bend.x *= uTexel.x / uTexel.y;
  vec3 behind;
  behind.r = texture2D(uScene, clamp(vUv + bend * 0.92, 0.002, 0.998)).r;
  behind.g = texture2D(uScene, clamp(vUv + bend, 0.002, 0.998)).g;
  behind.b = texture2D(uScene, clamp(vUv + bend * 1.09, 0.002, 0.998)).b;
  behind = clamp(behind, vec3(0.0), vec3(12.0));
  vec3 through = exp(-vec3(1.9, 0.62, 0.36) * thick * 1.6);
  vec3 col = behind * through * 1.04 + vec3(0.01, 0.055, 0.085) * (1.0 - through);

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = 0.03 + 0.97 * pow(1.0 - ndv, 4.0);
  vec3 R = reflect(-V, N);
  col = mix(col, sky(R), clamp(fres, 0.0, 0.85));

  // Low sun: a hard glint on the near side, and light carried through thin edges
  float sun = clamp(dot(R, uKeyDir), 0.0, 1.0);
  col += uKeyColor * (pow(sun, 160.0) * 6.0 + pow(sun, 18.0) * 0.16);
  float back = clamp(dot(V, -uKeyDir) * 0.5 + 0.5, 0.0, 1.0);
  col += uKeyColor * back * back * back * (1.0 - ndv) * (1.0 - ndv) * 0.12;

  // Everything that glows lights the liquid from inside and sparkles on its skin
  for (int i = 0; i < ${LIGHTS}; i++) {
    if (i >= uCount) break;
    vec3 L = uLight[i].xyz - P;
    float d2 = dot(L, L);
    vec3 l = L / sqrt(max(d2, 1e-4));
    float wrap = clamp(dot(N, l) * 0.5 + 0.5, 0.0, 1.0);
    float inside = (0.25 + 0.75 * wrap * wrap) * (0.25 + 1.6 * min(thick, 0.5)) * mix(0.45, 1.3, 1.0 - ndv * ndv) / (0.40 + d2 * 0.7 + d2 * d2 * 0.30);
    float skin = pow(clamp(dot(R, l), 0.0, 1.0), 38.0) * 2.6 / (1.0 + d2 * 0.10);
    vec3 c = uLightCol[i] * uLight[i].w;
    // Deeper colour inside than on the skin
    col += c * uLightCol[i] * inside * 1.0 + c * skin * 1.7;
  }

  // Torn, airy edges catch whatever light there is
  float airy = foam * (1.0 - 0.6 * h);
  col = mix(col, (uSkyLow * 0.5 + uKeyColor * 0.13 + vec3(0.12)) * (0.7 + 0.3 * wrapSafe(N.y)), airy * 0.07);

  float a = smoothstep(EDGE, EDGE + 0.10, f.r);
  if (!(col.r >= 0.0 && col.g >= 0.0 && col.b >= 0.0)) return;
  gl_FragColor = vec4(mix(base.rgb, min(col, vec3(40.0)), a), base.a);
}`.replace('wrapSafe(N.y)', '(N.y * 0.5 + 0.5)');

interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; foam: number; delay: number; age: number }

export class Fluid extends Pass {
  private readonly drops: Drop[] = [];
  private readonly posAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly velAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly splatScene = new THREE.Scene();
  private readonly shadeScene = new THREE.Scene();
  private readonly shadeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly shade: THREE.ShaderMaterial;
  private readonly field: THREE.WebGLRenderTarget;
  private readonly clear0 = new THREE.Color(0, 0, 0);
  private readonly was = new THREE.Color();
  /** Where drops land, for little rings on the pool. Cleared each update. */
  readonly landings: Array<{ x: number; z: number; r: number }> = [];

  constructor(private readonly view: THREE.PerspectiveCamera) {
    super('FluidPass');
    this.needsSwap = true;
    this.needsDepthTexture = true;
    this.enabled = false;
    // Half size: the blobs are soft, and the shading runs at full size anyway
    this.field = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.velAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', this.posAttr);
    this.geo.setAttribute('iVel', this.velAttr);
    this.geo.instanceCount = 0;
    const splat = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      vertexShader: SPLAT_VERT, fragmentShader: SPLAT_FRAG, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide,
    }));
    splat.frustumCulled = false;
    this.splatScene.add(splat);
    this.shade = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT, fragmentShader: SHADE_FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      uniforms: {
        uScene: { value: null }, uField: { value: this.field.texture }, uDepth: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uNearFar: { value: new THREE.Vector2(0.1, 100) },
        uCamWorld: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uPxWorld: { value: 0.001 },
        uCam: { value: new THREE.Vector3() }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyColor: { value: new THREE.Color() },
        uSkyTop: { value: new THREE.Color() }, uSkyLow: { value: new THREE.Color() }, uCount: { value: 0 },
        uLight: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4()) },
        uLightCol: { value: Array.from({ length: LIGHTS }, () => new THREE.Color()) },
      },
    });
    const full = new THREE.Mesh(quad, this.shade);
    full.frustumCulled = false;
    this.shadeScene.add(full);
  }

  get count(): number {
    return this.drops.length;
  }

  setSky(dir: THREE.Vector3, key: THREE.Color, top: THREE.Color, low: THREE.Color): void {
    const u = this.shade.uniforms;
    (u['uKeyDir']!.value as THREE.Vector3).copy(dir);
    (u['uKeyColor']!.value as THREE.Color).copy(key);
    (u['uSkyTop']!.value as THREE.Color).copy(top);
    (u['uSkyLow']!.value as THREE.Color).copy(low);
  }

  setLights(lights: readonly FluidLight[]): void {
    const u = this.shade.uniforms;
    const pos = u['uLight']!.value as THREE.Vector4[];
    const col = u['uLightCol']!.value as THREE.Color[];
    const n = Math.min(LIGHTS, lights.length);
    for (let i = 0; i < n; i++) {
      const l = lights[i]!;
      pos[i]!.set(l.x, l.y, l.z, l.power);
      col[i]!.copy(l.color);
    }
    u['uCount']!.value = n;
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, foam = 0, delay = 0): void {
    if (this.drops.length >= MAX) return;
    this.drops.push({ x, y, z, vx, vy, vz, r, foam, delay, age: 0 });
  }

  /** The water a swell or a landing throws up: a sheaf of jets in a crown of torn sheet. */
  splash(x: number, z: number, level: number, power: number): void {
    const p = Math.max(0.12, Math.min(1.5, power));
    const rnd = Math.random;
    // Never let one splash starve the next
    const room = Math.max(0.25, 1 - this.drops.length / MAX);
    if (p > 0.45) {
      // Jets: each a rope whose tip left first and fastest, so it stretches, necks and beads
      const jets = 4 + Math.round(p * 4);
      for (let j = 0; j < jets; j++) {
        const main = j === 0;
        const a = rnd() * Math.PI * 2;
        const lean = main ? 0.06 : 0.25 + rnd() * 0.75;
        const top = (main ? 9.2 : 4.6 + rnd() * 3.4) * (0.52 + 0.46 * p);
        const fat = (main ? 0.105 : 0.055 + rnd() * 0.035) * (0.8 + 0.25 * p);
        const n = Math.round((main ? 74 : 28) * room * (0.7 + 0.3 * p));
        for (let i = 0; i < n; i++) {
          const t = i / n;
          const v = top * (1 - 0.78 * t);
          const bead = 0.8 + 0.35 * Math.sin(t * 19 + j * 2);
          const jit = 0.03 + 0.09 * (1 - t);
          this.add(
            x + (rnd() - 0.5) * 0.16 + Math.cos(a) * 0.1, level + 0.04, z + (rnd() - 0.5) * 0.16 + Math.sin(a) * 0.1,
            Math.cos(a) * lean * (0.6 + 0.6 * (1 - t)) + (rnd() - 0.5) * jit * 4, v * (0.97 + rnd() * 0.06), Math.sin(a) * lean * (0.6 + 0.6 * (1 - t)) + (rnd() - 0.5) * jit * 4,
            fat * bead * (0.62 + 0.62 * t), 0.15 * (1 - t), t * 0.10,
          );
        }
      }
    }
    // Crown: rows leave one after another from a widening ring, fingers reaching ahead of the web between them
    const fingers = 7 + Math.floor(rnd() * 5);
    const turn = rnd() * 6.28;
    const around = Math.round((46 + 46 * p) * room);
    const rows = p > 0.45 ? 5 : 2;
    for (let k = 0; k < rows; k++) {
      const late = k / rows;
      for (let i = 0; i < around; i++) {
        const a = turn + ((i + (rnd() - 0.5) * 0.7) / around) * Math.PI * 2;
        const finger = 0.5 + 0.5 * Math.cos((a - turn) * fingers + Math.sin((a - turn) * 3) * 1.1);
        const lead = finger * finger * (1 - late);
        const up = (1.7 + 1.7 * p) * (0.80 + 0.55 * lead) * (1 - 0.42 * late) * (0.95 + rnd() * 0.1);
        const out = (0.95 + 0.9 * p) * (0.92 + 0.26 * lead) * (1 - 0.12 * late);
        const r0 = 0.22 + 0.36 * p + 0.05 * k;
        this.add(x + Math.cos(a) * r0, level + 0.03, z + Math.sin(a) * r0, Math.cos(a) * out, up, Math.sin(a) * out,
          (0.032 + 0.026 * p) * (0.8 + 0.55 * finger) * (1 + 0.5 * late), 0.35 + 0.5 * lead, late * 0.11);
      }
    }
    // Fine spray ahead of it all
    for (let i = 0; i < 60 * p * room; i++) {
      const a = rnd() * Math.PI * 2;
      const o = 0.6 + rnd() * 2.6;
      this.add(x + Math.cos(a) * 0.25, level + 0.05, z + Math.sin(a) * 0.25, Math.cos(a) * o, (2.6 + rnd() * 4.2) * (0.55 + 0.45 * p), Math.sin(a) * o, 0.026 + rnd() * rnd() * 0.045, 0.7);
    }
  }

  step(dt: number, surface: (x: number, z: number) => number): void {
    this.shade.uniforms['uTime']!.value += dt;
    this.landings.length = 0;
    const drag = Math.exp(-0.25 * dt);
    let n = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      if (d.delay > 0) {
        d.delay -= dt;
        continue;
      }
      d.age += dt;
      d.vy -= G * dt;
      d.vx *= drag;
      d.vz *= drag;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      const rim = d.x * d.x + d.z * d.z;
      const floor = rim > 28 ? 0.45 : d.vy < 0 && d.y < 1.2 ? surface(d.x, d.z) - d.r * 0.4 : -9;
      if ((d.vy < 0 && d.y < floor) || d.age > 3) {
        if (rim < 26) this.landings.push({ x: d.x, z: d.z, r: d.r });
        this.drops.splice(i, 1);
      }
    }
    for (const d of this.drops) {
      if (d.delay > 0) continue;
      // Swells in as it leaves the surface; small ones thin out late in flight
      const r = d.r * Math.min(1, 0.55 + d.age * 9);
      this.posAttr.setXYZW(n, d.x, d.y, d.z, r);
      this.velAttr.setXYZW(n++, d.vx, d.vy, d.vz, d.foam);
    }
    this.geo.instanceCount = n;
    this.posAttr.needsUpdate = true;
    this.velAttr.needsUpdate = true;
    this.enabled = n > 0;
  }

  clearAll(): void {
    this.drops.length = 0;
    this.geo.instanceCount = 0;
    this.enabled = false;
  }

  override setDepthTexture(depth: THREE.Texture): void {
    this.shade.uniforms['uDepth']!.value = depth;
  }

  override setSize(width: number, height: number): void {
    this.field.setSize(Math.max(2, Math.round(width / 2)), Math.max(2, Math.round(height / 2)));
  }

  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget | null, output: THREE.WebGLRenderTarget | null): void {
    if (!input) return;
    const u = this.shade.uniforms;
    const cam = this.view;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.getClearColor(this.was);
    const wasAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.field);
    renderer.setClearColor(this.clear0, 0);
    renderer.clear(true, false, false);
    renderer.render(this.splatScene, cam);
    renderer.setClearColor(this.was, wasAlpha);

    u['uScene']!.value = input.texture;
    (u['uTexel']!.value as THREE.Vector2).set(1 / this.field.width, 1 / this.field.height);
    (u['uNearFar']!.value as THREE.Vector2).set(cam.near, cam.far);
    (u['uCamWorld']!.value as THREE.Matrix4).copy(cam.matrixWorld);
    (u['uInvProj']!.value as THREE.Matrix4).copy(cam.projectionMatrixInverse);
    u['uPxWorld']!.value = (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / this.field.height;
    (u['uCam']!.value as THREE.Vector3).setFromMatrixPosition(cam.matrixWorld);
    renderer.setRenderTarget(this.renderToScreen ? null : output);
    renderer.render(this.shadeScene, this.shadeCam);
    renderer.autoClear = auto;
  }

  override dispose(): void {
    this.field.dispose();
    this.geo.dispose();
    this.shade.dispose();
  }
}
