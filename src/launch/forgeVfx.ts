/**
 * src/launch/forgeVfx.ts
 * Lightning between frozen floaters, a bell that glows and melts, molten metal, steam.
 */

import * as THREE from 'three';

interface P3 { x: number; y: number; z: number }

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const dir = new THREE.Vector3();
const mid = new THREE.Vector3();
const side = new THREE.Vector3();
const lift = new THREE.Vector3();
const q = new THREE.Quaternion();
const sc = new THREE.Vector3();
const mat4 = new THREE.Matrix4();
const col = new THREE.Color();

const SEGS = 420;

/** Jagged bolts rebuilt a few times a second: a hot thin core inside a wide soft glow. */
export class Lightning {
  readonly group = new THREE.Group();
  readonly light = new THREE.PointLight(0x7db4ff, 0, 11, 2);
  private readonly core: THREE.InstancedMesh;
  private readonly glow: THREE.InstancedMesh;
  private n = 0;
  private seed = 1;
  private frame = 0;
  private readonly bolts: Array<{ a: P3; b: P3; left: number; life: number; power: number }> = [];

  constructor() {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    const make = (opacity: number): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
        transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
      }), SEGS);
      im.frustumCulled = false;
      im.count = 0;
      return im;
    };
    this.core = make(1);
    this.glow = make(0.16);
    this.group.add(this.core, this.glow);
  }

  /** A bolt that flashes and fades by itself. */
  strike(from: P3, to: P3, power = 1, life = 0.22): void {
    if (this.bolts.length > 16) this.bolts.shift();
    this.bolts.push({ a: { ...from }, b: { ...to }, left: life, life, power });
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private seg(p: THREE.Vector3, r: THREE.Vector3, w: number, power: number): void {
    if (this.n >= SEGS) return;
    dir.subVectors(r, p);
    const len = dir.length();
    if (len < 1e-4) return;
    mid.addVectors(p, r).multiplyScalar(0.5);
    q.setFromUnitVectors(UP, dir.divideScalar(len));
    this.core.setMatrixAt(this.n, mat4.compose(mid, q, sc.set(w, len * 1.06, w)));
    this.core.setColorAt(this.n, col.setRGB(3.2 * power, 5.2 * power, 10 * power));
    this.glow.setMatrixAt(this.n, mat4.compose(mid, q, sc.set(w * 5.5, len * 1.1, w * 5.5)));
    this.glow.setColorAt(this.n, col.setRGB(0.5 * power, 1.5 * power, 5 * power));
    this.n++;
  }

  private bolt(from: P3, to: P3, w: number, power: number, branches: boolean): void {
    a.set(from.x, from.y, from.z);
    b.set(to.x, to.y, to.z);
    const len = a.distanceTo(b);
    const steps = Math.max(4, Math.min(14, Math.round(len * 4)));
    side.subVectors(b, a).cross(UP);
    if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
    side.normalize();
    lift.subVectors(b, a).cross(side).normalize();
    const start = a.clone();
    const end = b.clone();
    const s = side.clone();
    const l = lift.clone();
    const prev = start.clone();
    const next = new THREE.Vector3();
    const amp = Math.min(0.32, 0.08 + len * 0.07);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const env = Math.sin(Math.PI * t) * amp;
      next.lerpVectors(start, end, t).addScaledVector(s, (this.rnd() - 0.5) * 2 * env).addScaledVector(l, (this.rnd() - 0.5) * 2 * env);
      this.seg(prev, next, w * (0.75 + this.rnd() * 0.5), power);
      if (branches && i < steps && this.rnd() < 0.3) {
        const tip = next.clone();
        let from2 = next.clone();
        for (let k = 0; k < 3; k++) {
          tip.addScaledVector(s, (this.rnd() - 0.5) * 0.45).addScaledVector(l, (this.rnd() - 0.5) * 0.45);
          this.seg(from2, tip, w * 0.45, power * 0.6);
          from2 = tip.clone();
        }
      }
      prev.copy(next);
    }
  }

  /** `links` in tapped order; `live` 0..1 dims them as time to add another runs out. */
  update(dt: number, links: readonly P3[]): void {
    this.frame += dt;
    for (const s of this.bolts) s.left -= dt;
    while (this.bolts.length && this.bolts[0]!.left <= 0) this.bolts.shift();
    // New shape every 45 ms; the seed holds it still in between
    this.seed = 1 + Math.floor(this.frame / 0.045) * 7919;
    this.n = 0;
    for (let i = 1; i < links.length; i++) {
      this.bolt(links[i - 1]!, links[i]!, 0.024, 1, true);
      this.bolt(links[i - 1]!, links[i]!, 0.012, 0.7, false);
    }
    // Arcs crawling over everything that is frozen
    const p = new THREE.Vector3();
    const r = new THREE.Vector3();
    for (const o of links) {
      for (let k = 0; k < 4; k++) {
        let th = this.rnd() * Math.PI * 2;
        let ph = (this.rnd() - 0.5) * 2;
        const at = (v: THREE.Vector3): void => {
          const R = 0.44 + this.rnd() * 0.14;
          v.set(o.x + Math.cos(th) * Math.cos(ph) * R, o.y + Math.sin(ph) * R, o.z + Math.sin(th) * Math.cos(ph) * R);
        };
        at(p);
        for (let j = 0; j < 4; j++) {
          th += 0.35 + this.rnd() * 0.35;
          ph += (this.rnd() - 0.5) * 0.7;
          at(r);
          this.seg(p, r, 0.011, 0.75);
          p.copy(r);
        }
      }
    }
    let flash = 0;
    for (const s of this.bolts) {
      const k = Math.max(0, s.left / s.life);
      this.bolt(s.a, s.b, 0.03 * s.power, k * s.power, true);
      flash = Math.max(flash, k * s.power);
    }
    for (const im of [this.core, this.glow]) {
      im.count = this.n;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    const lead = links[links.length - 1] ?? this.bolts[this.bolts.length - 1]?.b;
    if (lead) this.light.position.set(lead.x, lead.y + 0.25, lead.z + 0.7);
    this.light.intensity = Math.max(links.length ? (16 + links.length * 7) * (0.7 + 0.5 * this.rnd()) : 0, flash * 40);
  }

  clear(): void {
    this.bolts.length = 0;
  }
}

/** One bell's metal: cold bronze, red hot, orange, then sagging and running off. */
export class HotBell {
  private readonly mats: THREE.MeshPhysicalMaterial[] = [];
  private readonly body: THREE.Object3D;
  private readonly uMelt = { value: 0 };

  constructor(pivot: THREE.Object3D) {
    this.body = pivot.children[pivot.children.length - 1]!;
    this.body.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshPhysicalMaterial)) return;
      const m = o.material.clone();
      m.emissiveIntensity = 1;
      m.emissive.setRGB(0, 0, 0);
      m.onBeforeCompile = (sh) => {
        sh.uniforms['uMelt'] = this.uMelt;
        sh.vertexShader = `uniform float uMelt;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
          float an = atan(transformed.z, transformed.x);
          float drip = 0.5 + 0.28 * sin(an * 5.0) + 0.22 * sin(an * 9.0 + 1.7);
          float low = 1.0 - smoothstep(-0.8, 0.05, transformed.y);
          transformed.y -= uMelt * low * (0.15 + drip * drip * 1.15);
          transformed.xz *= 1.0 - uMelt * (0.35 + 0.3 * low);`);
      };
      m.customProgramCacheKey = () => 'hot-bell';
      o.material = m;
      this.mats.push(m);
    });
  }

  update(heat: number, melt: number, time: number, flash: number): void {
    // Nothing shows at first; then dull red, bright red, orange, yellow-white as it goes
    const h = Math.max(0, (heat - 0.12) / 0.88);
    const shimmer = 0.92 + 0.08 * Math.sin(time * 9 + h * 4);
    const k = (h * 0.5 + h * h * 0.75 + melt * 2.4) * shimmer + flash * h * 0.5;
    for (const m of this.mats) {
      m.emissive.setRGB(k, k * (0.012 + 0.05 * h * h + 0.13 * melt), k * (0.002 + 0.02 * melt));
      // Hot metal stops looking like polished bronze: its own light takes over
      m.color.setScalar(1 - 0.88 * Math.min(1, h * 1.3));
      m.envMapIntensity = 1.2 * (1 - 0.8 * h);
    }
    this.uMelt.value = Math.min(1, melt * 1.25);
    const left = 1 - THREE.MathUtils.smoothstep(melt, 0.45, 0.97);
    this.body.visible = melt < 0.97;
    this.body.scale.set(0.35 + 0.65 * left, 0.25 + 0.75 * left, 0.35 + 0.65 * left);
  }
}

const DROPS = 90;

/** Glowing gobs that run off the bell, arc into the pool and go out. */
export class Molten {
  readonly mesh: THREE.InstancedMesh;
  readonly light = new THREE.PointLight(0xff5a1e, 0, 13, 2);
  /** Where metal met water this frame. */
  readonly hits: Array<{ x: number; z: number; size: number }> = [];
  private readonly drops: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; cool: number; up?: number }> = [];

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), new THREE.MeshBasicMaterial(), DROPS);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Throws a gob from `from` so that it lands around `to`. */
  pour(from: P3, to: P3, r: number): void {
    if (this.drops.length >= DROPS) return;
    const vy = 0.9;
    const t = (vy + Math.sqrt(vy * vy + 2 * 9.8 * Math.max(0.1, from.y - to.y))) / 9.8;
    this.drops.push({ ...from, vx: (to.x - from.x) / t, vy, vz: (to.z - from.z) / t, r, cool: 0 });
  }

  /** Sends a gob up out of the pool so that it is taken in at `to`. */
  rise(from: P3, to: P3, r: number, t: number): void {
    if (this.drops.length >= DROPS) return;
    this.drops.push({ ...from, vx: (to.x - from.x) / t, vy: (to.y - from.y) / t + 4.9 * t, vz: (to.z - from.z) / t, r, cool: 0, up: t });
  }

  update(dt: number, level: number): void {
    this.hits.length = 0;
    let n = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      if (d.up !== undefined && (d.up -= dt) <= 0) {
        this.drops.splice(i, 1);
        continue;
      }
      const wet = d.up === undefined && d.y < level;
      if (wet) {
        d.cool += dt * 1.1;
        d.vx *= 0.93;
        d.vz *= 0.93;
        d.vy = Math.max(d.vy * 0.9, -0.5);
        if (d.y < -0.6) d.vy = 0;
      } else d.vy -= 9.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (!wet && d.up === undefined && d.y < level) this.hits.push({ x: d.x, z: d.z, size: d.r });
      if (d.cool >= 1) {
        this.drops.splice(i, 1);
        continue;
      }
      // Stretch along the fall so a string of gobs reads as a pour
      const sp = Math.hypot(d.vx, d.vy, d.vz);
      dir.set(d.vx, d.vy, d.vz).divideScalar(sp || 1);
      if (sp < 0.01) dir.copy(UP);
      q.setFromUnitVectors(UP, dir);
      const st = wet ? 0.7 : 1 + Math.min(1.6, sp * 0.24);
      this.mesh.setMatrixAt(n, mat4.compose(mid.set(d.x, d.y, d.z), q, sc.set(d.r, d.r * st, d.r)));
      const k = 1 - d.cool;
      this.mesh.setColorAt(n++, col.setRGB(0.05 + 2.9 * k, 0.03 + 0.62 * k * k, 0.03 + 0.05 * k * k * k));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.drops.length = 0;
  }
}

const PUFFS = 96;

/** Soft billowing sprites. */
export class Steam {
  readonly mesh: THREE.Mesh;
  private readonly pos = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2);
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly puffs: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; spin: number; dense: number }> = [];

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('iPos', this.pos);
    this.geo.setAttribute('iLook', this.look);
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTint: { value: new THREE.Color(1, 1, 1) }, uHot: { value: 0 } },
      vertexShader: `
        attribute vec4 iPos; attribute vec2 iLook;
        varying vec2 vUv; varying float vA; varying float vY; varying float vSeed;
        void main() {
          vUv = position.xy; vA = iLook.x; vSeed = iLook.y; vY = iPos.y;
          float c = cos(iLook.y), s = sin(iLook.y);
          vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
          mv.xy += mat2(c, s, -s, c) * position.xy * iPos.w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uTint; uniform float uHot;
        varying vec2 vUv; varying float vA; varying float vY; varying float vSeed;
        float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float r = length(vUv) * 2.0;
          vec2 p = vUv * 3.4 + floor(vSeed * 7.0);
          float cloud = n(p) * 0.6 + n(p * 2.3) * 0.4;
          float al = clamp((1.0 - smoothstep(0.15, 1.0, r + (cloud - 0.5) * 0.7)) * vA, 0.0, 1.0);
          if (!(al > 0.004)) discard;
          vec3 c = uTint * (0.72 + 0.4 * cloud) + vec3(1.5, 0.42, 0.1) * uHot * exp(-max(vY, 0.0) * 1.1);
          gl_FragColor = vec4(c, al);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }

  puff(x: number, y: number, z: number, size: number, rise: number, dense: number, life = 2.4): void {
    if (this.puffs.length >= PUFFS) this.puffs.shift();
    const r = Math.random;
    this.puffs.push({
      x: x + (r() - 0.5) * size * 0.5, y, z: z + (r() - 0.5) * size * 0.5,
      vx: (r() - 0.5) * 0.7, vy: rise * (0.7 + r() * 0.6), vz: (r() - 0.5) * 0.7,
      age: 0, life: life * (0.75 + r() * 0.5), size: size * (0.7 + r() * 0.6), spin: r() * 6.28, dense,
    });
  }

  update(dt: number, camera: THREE.Camera, tint: THREE.Color, hot: number): void {
    (this.mat.uniforms['uTint']!.value as THREE.Color).copy(tint);
    this.mat.uniforms['uHot']!.value = hot;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!;
      p.age += dt;
      if (p.age >= p.life) { this.puffs.splice(i, 1); continue; }
      const drag = Math.exp(-dt * 0.7);
      p.vx *= drag;
      p.vy = 0.35 + (p.vy - 0.35) * drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.spin += dt * 0.25;
    }
    // Far ones first
    const c = camera.position;
    const far = (p: P3): number => (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2;
    this.puffs.sort((m, n) => far(n) - far(m));
    this.puffs.forEach((p, i) => {
      const t = p.age / p.life;
      this.pos.setXYZW(i, p.x, p.y, p.z, p.size * (0.5 + 1.9 * Math.sqrt(t)));
      this.look.setXY(i, p.dense * Math.min(1, t * 7) * (1 - t) * (1 - t * 0.4), p.spin);
    });
    this.geo.instanceCount = this.puffs.length;
    this.pos.needsUpdate = true;
    this.look.needsUpdate = true;
  }

  clear(): void {
    this.puffs.length = 0;
  }
}
