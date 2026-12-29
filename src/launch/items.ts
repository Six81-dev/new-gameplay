/**
 * src/launch/items.ts
 * The things in the pool: familiar bath-time shapes, one bright colour each, lit from inside while wet.
 */

import * as THREE from 'three';
import type { EnemyState } from '../sim/types';

export const ITEM_COLORS = ['#ffcf1a', '#ff2f2f', '#25c8ff', '#ff4fb8', '#35e070', '#9a4dff'] as const;

interface Item {
  group: THREE.Group;
  mats: Array<{ m: THREE.MeshPhysicalMaterial; base: THREE.Color }>;
  color: THREE.Color;
  glow: number;
  born: number;
  /** 0..1, how gilded it looks. */
  gold: number;
}

export const TOYS: ReadonlyArray<{ name: string; power: string }> = [
  { name: 'Duck', power: 'Never dries out' },
  { name: 'Apple', power: 'Splits and hits twice' },
  { name: 'Beach ball', power: 'Bounces on for a second hit' },
  { name: 'Star', power: 'More time to link' },
  { name: 'Sailboat', power: 'Brings its neighbours along' },
  { name: 'Fish', power: 'Leaps up with every swell' },
];
const BRONZE = new THREE.Color('#ffb43a');

const V = THREE.Vector3;

export class Items {
  readonly group = new THREE.Group();
  private readonly half: THREE.Object3D;
  private halfAt = { x: 0, y: 0, z: 0, t: 1, life: 0.42 };
  private readonly items: Item[] = [];
  /** Fed to the water shader so each one lights and reflects on the surface. */
  readonly lights: Array<{ x: number; y: number; z: number; color: THREE.Color; power: number }> = [];

  constructor() {
    this.group.name = 'LaunchItems';
    [duck, apple, ball, star, boat, fish].forEach((build, i) => {
      const color = new THREE.Color(ITEM_COLORS[i]!);
      const mats: Item['mats'] = [];
      const mat = (hex: string, rough = 0.28): THREE.MeshPhysicalMaterial => {
        const m = new THREE.MeshPhysicalMaterial({ color: hex, roughness: rough, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.7 });
        mats.push({ m, base: new THREE.Color(hex) });
        return m;
      };
      const group = new THREE.Group();
      const inner = build(mat, ITEM_COLORS[i]!);
      group.add(inner);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; }
      });
      group.visible = false;
      this.group.add(group);
      this.items.push({ group, mats, color, glow: 0, born: 0, gold: 0 });
    });
    // The other half of a split apple
    this.half = this.items[1]!.group.clone();
    this.half.scale.setScalar(0.7);
    this.group.add(this.half);
  }

  /** Sends the apple's other half out from the bell and back into it. */
  split(x: number, y: number, z: number): void {
    this.halfAt = { x, y, z, t: 0, life: 0.42 };
  }

  update(enemies: readonly EnemyState[], isGold: (id: number) => boolean, isDry: (id: number) => boolean, isHeld: (id: number) => boolean, dt: number, time: number): void {
    this.lights.length = 0;
    const h = this.halfAt;
    h.t = Math.min(1, h.t + dt / h.life);
    this.half.visible = h.t < 1;
    const out = Math.sin(h.t * Math.PI);
    this.half.position.set(h.x + out * 0.9, h.y + out * 0.55, h.z + 0.4 + out * 1.1);
    this.half.rotation.set(h.t * 7, h.t * 5, 0);
    const seen = new Set<number>();
    for (const e of enemies) {
      const it = this.items[e.id - 1];
      if (!it) continue;
      seen.add(e.id - 1);
      it.born = Math.min(1, it.born + dt * 3.2);
      const dry = isDry(e.id);
      const held = isHeld(e.id);
      const want = dry ? 0.02 : held ? 2.2 : 0.8 + 0.08 * Math.sin(time * 2.2 + e.id);
      it.glow += (want + e.hitFlash * 0.5 - it.glow) * (1 - Math.exp(-dt * (dry ? 6 : 10)));
      it.gold += ((isGold(e.id) ? 1 : 0) - it.gold) * (1 - Math.exp(-dt * 6));
      it.group.visible = true;
      it.group.position.set(e.x, e.y, e.z);
      it.group.rotation.set(e.tiltX, e.rotY, e.tiltZ);
      const b = it.born;
      it.group.scale.setScalar(b < 1 ? b * (1 + 0.5 * Math.sin(b * Math.PI)) : 1);
      for (const { m, base } of it.mats) {
        // Bronze takes over the surface; the toy's own colour still burns underneath. Eyes stay dark.
        const g = base.r + base.g + base.b < 0.05 ? 0 : it.gold;
        m.metalness = 0.85 * g;
        m.roughness = 0.28 - 0.1 * g;
        m.envMapIntensity = 0.7 + 0.9 * g;
        m.emissive.copy(base).multiplyScalar(it.glow * (0.42 - 0.2 * g));
        // Bone dry: chalky and dull
        m.color.copy(base).lerp(BRONZE, g * 0.72).multiplyScalar(0.45 + 0.55 * Math.min(1, it.glow * 1.3));
        m.clearcoat = 0.7 * Math.min(1, it.glow * 1.5);
      }
      this.lights.push({ x: e.x, y: e.y + 0.15, z: e.z, color: it.color, power: it.glow });
    }
    this.items.forEach((it, i) => {
      if (seen.has(i)) return;
      it.group.visible = false;
      it.born = 0;
      it.glow = 0;
    });
  }
}

type Mat = (hex: string, rough?: number) => THREE.MeshPhysicalMaterial;

function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  parent.add(o);
  return o;
}

const ball3 = new THREE.SphereGeometry(1, 28, 20);

function eyes(g: THREE.Object3D, mat: Mat, x: number, y: number, z: number, r: number): void {
  const black = mat('#14100c', 0.12);
  const white = mat('#ffffff', 0.2);
  for (const s of [-1, 1]) {
    put(g, ball3, black, x, y, z * s, r);
    put(g, ball3, white, x + r * 0.62, y + r * 0.45, z * s + s * r * 0.3, r * 0.34);
  }
}

function duck(mat: Mat, c: string): THREE.Object3D {
  const g = new THREE.Group();
  const y = mat(c);
  const o = mat('#ff7a14');
  // A lathe body with a proper flat-ish bottom and a tail flicked up
  const body = new THREE.SphereGeometry(1, 32, 24);
  const p = body.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    let yy = p.getY(i);
    if (yy < -0.45) yy = -0.45 + (yy + 0.45) * 0.35;
    if (x < -0.35) yy += (-(x + 0.35)) ** 1.5 * 1.35;
    p.setY(i, yy);
  }
  body.computeVertexNormals();
  put(g, body, y, 0, 0.06, 0, 0.47, 0.34, 0.36);
  put(g, ball3, y, 0.23, 0.47, 0, 0.255);
  const bill = put(g, ball3, o, 0.48, 0.43, 0, 0.14, 0.042, 0.12);
  bill.rotation.z = 0.12;
  put(g, ball3, o, 0.455, 0.385, 0, 0.1, 0.03, 0.09);
  for (const s of [-1, 1]) {
    const w = put(g, ball3, y, -0.08, 0.15, 0.32 * s, 0.24, 0.15, 0.075);
    w.rotation.set(0.15 * s, 0, 0.3);
  }
  eyes(g, mat, 0.4, 0.55, 0.125, 0.042);
  return g;
}

function apple(mat: Mat, c: string): THREE.Object3D {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 26; i++) {
    const t = (i / 26) * Math.PI;
    // A heart-ish section: dimple on top, narrower base
    const r = Math.sin(t) * (0.45 - 0.05 * Math.cos(t + Math.PI));
    const h = -Math.cos(t) * 0.4 + (t > 2.2 ? -((t - 2.2) ** 2) * 0.24 : 0) + (t < 0.5 ? (0.5 - t) ** 2 * 0.3 : 0);
    pts.push(new THREE.Vector2(Math.max(0, r), h));
  }
  put(g, new THREE.LatheGeometry(pts, 32), mat(c, 0.2), 0, 0.12, 0);
  const stem = put(g, new THREE.CylinderGeometry(0.022, 0.032, 0.26, 8), mat('#6b3a16', 0.8), 0.02, 0.42, 0);
  stem.rotation.z = -0.25;
  const leaf = put(g, ball3, mat('#45d234'), 0.19, 0.5, 0, 0.17, 0.022, 0.08);
  leaf.rotation.z = 0.35;
  return g;
}

function ball(mat: Mat): THREE.Object3D {
  const g = new THREE.Group();
  const cols = ['#ffffff', '#18b8ff', '#ffffff', '#ffd21c', '#ffffff', '#ff3b4a'];
  cols.forEach((h, i) => {
    const w = (Math.PI * 2) / cols.length;
    put(g, new THREE.SphereGeometry(0.46, 10, 28, i * w, w), mat(h, 0.22), 0, 0.16, 0);
  });
  put(g, new THREE.CylinderGeometry(0.09, 0.09, 0.02, 20), mat('#18b8ff'), 0, 0.615, 0);
  g.rotation.set(0.5, 0, 0.35);
  g.position.set(0.05, 0.02, -0.06);
  return g;
}

function star(mat: Mat, c: string): THREE.Object3D {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? 0.46 : 0.235;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.085, bevelSegments: 5, curveSegments: 4 });
  geo.center();
  const m = put(g, geo, mat(c, 0.18), 0, 0.3, 0);
  m.rotation.x = -0.3;
  return g;
}

function boat(mat: Mat, c: string): THREE.Object3D {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(1, 30, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const p = geo.getAttribute('position');
  // Pinch the bow
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    if (x > 0) p.setZ(i, p.getZ(i) * (1 - 0.5 * x * x));
  }
  geo.computeVertexNormals();
  put(g, geo, mat(c), 0, 0.2, 0, 0.56, 0.34, 0.29);
  const deck = new THREE.CircleGeometry(1, 30);
  const d = deck.getAttribute('position');
  for (let i = 0; i < d.count; i++) if (d.getX(i) > 0) d.setY(i, d.getY(i) * (1 - 0.5 * d.getX(i) ** 2));
  const dk = put(g, deck, mat('#ffe2ad', 0.6), 0, 0.205, 0, 0.55, 0.28, 1);
  dk.rotation.x = -Math.PI / 2;
  put(g, new THREE.CylinderGeometry(0.022, 0.026, 0.86, 10), mat('#a8642c', 0.6), 0, 0.62, 0);
  const sail = (pts: Array<[number, number]>, hex: string): void => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const m = mat(hex, 0.5);
    m.side = THREE.DoubleSide;
    put(g, new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false }), m, 0, 0, -0.01);
  };
  sail([[-0.04, 0.33], [-0.46, 0.36], [-0.04, 1.02]], '#ffffff');
  sail([[0.04, 0.33], [0.36, 0.36], [0.04, 0.88]], c);
  return g;
}

function fish(mat: Mat, c: string): THREE.Object3D {
  const g = new THREE.Group();
  const o = mat(c);
  const w = mat('#ffc53a');
  put(g, ball3, o, 0, 0.18, 0, 0.42, 0.3, 0.22);
  put(g, ball3, mat('#d9c2ff'), 0.03, 0.09, 0, 0.36, 0.215, 0.205);
  const fin = (pts: Array<[number, number]>, z: number, ry: number, rx: number, at: THREE.Vector3): void => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0]![0], pts[0]![1]);
    sh.splineThru(pts.slice(1).map(([a, b]) => new THREE.Vector2(a, b)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
    const m = put(g, geo, w, at.x, at.y, at.z + z);
    m.rotation.set(rx, ry, 0);
  };
  fin([[0, 0], [-0.24, 0.26], [-0.33, 0.2], [-0.24, 0], [-0.33, -0.2], [-0.24, -0.26], [0, 0]], -0.015, 0, 0, new V(-0.36, 0.18, 0));
  fin([[0.16, 0], [0.02, 0.2], [-0.18, 0.17], [-0.2, 0], [0.16, 0]], -0.015, 0, 0, new V(0, 0.44, 0));
  for (const s of [-1, 1]) fin([[0, 0], [-0.12, 0.09], [-0.23, 0.02], [-0.12, -0.08], [0, 0]], 0, 0.5 * s, 0, new V(0.08, 0.13, 0.2 * s));
  eyes(g, mat, 0.31, 0.25, 0.135, 0.048);
  return g;
}
