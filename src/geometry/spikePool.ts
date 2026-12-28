/**
 * Pure BufferGeometry + InstancedMesh VFX pool for ANTINODE.
 * STRICT RULE: Zero GLSL / shader imports!
 * Custom ShaderMaterials are injected at runtime by renderEngine.ts via injectMaterials(...).
 *
 * Pools:
 * - N = 8 sculpted fluted conical breaking crown-plume meshes
 * - 768 (desktop/laptop) / 384 (mobile) instanced Mie droplet teardrops
 * - 192 instanced clapper spark needles (gravity + water bounce)
 * - 160 instanced floating oculus dust motes (sinusoidal curl drift)
 */

import * as THREE from 'three';
import type { QualityTier, SpikePoolRig } from '../contracts';
import { WORLD_CONSTANTS, type SimState } from '../sim/types';
import { ensureUv1, seededRandom } from './helpers';

const CROWN_COUNT = 8;
const SPARK_COUNT = 192;
const DUST_COUNT = 160;
const GRAVITY = -9.81;

/**
 * Generates a sculpted fluted conical breaking crown-plume BufferGeometry
 * (flared suction skirt -> concave hydraulic column -> 12 vertical flutes -> curled breaking lip).
 */
function createCrownPlumeGeometry(radialSegs = 40, heightSegs = 18): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    const y = v * 2.85; // nominal peak height scaled by spike strength

    // Base skirt flares cleanly into water surface, narrows into jet, curls outward at crest crown.
    const skirt = Math.exp(-v * 6.5) * 0.62;
    const waist = 0.24 + (1.0 - v) * 0.16;
    const crownFlare = THREE.MathUtils.smoothstep(v, 0.72, 1.0) * 0.26;
    const crownCurlDrop = THREE.MathUtils.smoothstep(v, 0.88, 1.0) * 0.18;
    const baseR = waist + skirt + crownFlare;

    // 12 vertical fluted ribs strongest along column body and crest lip.
    const fluteMask = THREE.MathUtils.smoothstep(v, 0.08, 0.35);

    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const phi = u * Math.PI * 2;
      const rib =
        Math.sin(phi * 12) * 0.065 * fluteMask +
        Math.cos(phi * 6 + v * 3.0) * 0.025 * fluteMask;
      const tipJitter = Math.sin(phi * 8 + 0.5) * 0.09 * THREE.MathUtils.smoothstep(v, 0.75, 1.0);
      const r = Math.max(0.06, baseR + rib);

      positions.push(Math.cos(phi) * r, y - crownCurlDrop + tipJitter, Math.sin(phi) * r);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/** Generates a low-poly stretched Mie droplet teardrop aligned along +Y velocity axis. */
function createDropletGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.095), // trailing tail tip
    new THREE.Vector2(0.012, -0.045),
    new THREE.Vector2(0.026, -0.005),
    new THREE.Vector2(0.032, 0.022),  // rounded bulb nose
    new THREE.Vector2(0.022, 0.048),
    new THREE.Vector2(0.001, 0.058),
  ];
  const geo = new THREE.LatheGeometry(pts, 7);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/** Generates a slender diamond-tapered spark needle aligned along +Y velocity axis. */
function createSparkNeedleGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.14),
    new THREE.Vector2(0.013, -0.03),
    new THREE.Vector2(0.015, 0.03),
    new THREE.Vector2(0.001, 0.14),
  ];
  const geo = new THREE.LatheGeometry(pts, 4);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

interface CrownSlot {
  mesh: THREE.Mesh;
  active: boolean;
  x: number;
  z: number;
  age: number;
  duration: number;
  strength: number;
  deadCenter: boolean;
  twist: number;
  clonedMat: THREE.ShaderMaterial | null;
}

interface BallisticBuffers {
  count: number;
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  age: Float32Array;
  life: Float32Array;
  scale: Float32Array;
  seed: Float32Array;
  active: Uint8Array;
  cursor: number;
}

function createBallisticBuffers(count: number): BallisticBuffers {
  return {
    count,
    px: new Float32Array(count),
    py: new Float32Array(count),
    pz: new Float32Array(count),
    vx: new Float32Array(count),
    vy: new Float32Array(count),
    vz: new Float32Array(count),
    age: new Float32Array(count),
    life: new Float32Array(count),
    scale: new Float32Array(count),
    seed: new Float32Array(count),
    active: new Uint8Array(count),
    cursor: 0,
  };
}

interface DustBuffers {
  baseX: Float32Array;
  baseY: Float32Array;
  baseZ: Float32Array;
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  phase: Float32Array;
  scale: Float32Array;
}

export function createSpikePool(tier: QualityTier): SpikePoolRig {
  const group = new THREE.Group();
  group.name = 'SpikePoolRig';

  const dropletCount = tier === 'mobile' ? 384 : 768;
  const rng = seededRandom(0x5350494b); // 'SPIK'

  // Temporary invisible placeholder materials replaced by injectMaterials().
  const placeholderMats: THREE.Material[] = [];
  const clonedCrownMats: THREE.ShaderMaterial[] = [];
  const makePlaceholder = (): THREE.Material => {
    const m = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    placeholderMats.push(m);
    return m;
  };

  // --- 1. Sculpted Fluted Crown Plume Pool (N = 8) ---
  const crownGeo = createCrownPlumeGeometry(40, 18);
  const crowns: CrownSlot[] = [];
  for (let i = 0; i < CROWN_COUNT; i++) {
    const mesh = new THREE.Mesh(crownGeo, makePlaceholder());
    mesh.name = `CrownPlume_${i}`;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.userData = {
      active: false,
      progress: 0,
      age: 0,
      duration: 0.72,
      strength: 1.0,
      deadCenter: false,
      twist: 0,
      x: 0,
      z: 0,
    };
    group.add(mesh);
    crowns.push({
      mesh,
      active: false,
      x: 0,
      z: 0,
      age: 0,
      duration: 0.72,
      strength: 1.0,
      deadCenter: false,
      twist: 0,
      clonedMat: null,
    });
  }

  // --- 2. Backlit Mie Droplet InstancedMesh (768 desktop/laptop, 384 mobile) ---
  const dropletGeo = createDropletGeometry();
  const dropletLifeAttr = new THREE.InstancedBufferAttribute(new Float32Array(dropletCount), 1);
  const dropletSeedAttr = new THREE.InstancedBufferAttribute(new Float32Array(dropletCount), 1);
  dropletGeo.setAttribute('aLife', dropletLifeAttr);
  dropletGeo.setAttribute('aSeed', dropletSeedAttr);

  const dropletMesh = new THREE.InstancedMesh(dropletGeo, makePlaceholder(), dropletCount);
  dropletMesh.name = 'MieDropletPool';
  dropletMesh.frustumCulled = false;
  dropletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(dropletMesh);
  const droplets = createBallisticBuffers(dropletCount);

  // --- 3. Clapper Spark Needle InstancedMesh (192) ---
  const sparkGeo = createSparkNeedleGeometry();
  const sparkLifeAttr = new THREE.InstancedBufferAttribute(new Float32Array(SPARK_COUNT), 1);
  const sparkSeedAttr = new THREE.InstancedBufferAttribute(new Float32Array(SPARK_COUNT), 1);
  sparkGeo.setAttribute('aLife', sparkLifeAttr);
  sparkGeo.setAttribute('aSeed', sparkSeedAttr);

  const sparkMesh = new THREE.InstancedMesh(sparkGeo, makePlaceholder(), SPARK_COUNT);
  sparkMesh.name = 'ClapperSparkPool';
  sparkMesh.frustumCulled = false;
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(sparkMesh);
  const sparks = createBallisticBuffers(SPARK_COUNT);

  // --- 4. Floating Oculus Dust Motes InstancedMesh (160) ---
  const dustGeo = new THREE.OctahedronGeometry(0.022, 0);
  ensureUv1(dustGeo);
  const dustSeedAttr = new THREE.InstancedBufferAttribute(new Float32Array(DUST_COUNT), 1);
  dustGeo.setAttribute('aSeed', dustSeedAttr);

  const dustMesh = new THREE.InstancedMesh(dustGeo, makePlaceholder(), DUST_COUNT);
  dustMesh.name = 'OculusDustMotes';
  dustMesh.frustumCulled = false;
  dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(dustMesh);

  const dust: DustBuffers = {
    baseX: new Float32Array(DUST_COUNT),
    baseY: new Float32Array(DUST_COUNT),
    baseZ: new Float32Array(DUST_COUNT),
    px: new Float32Array(DUST_COUNT),
    py: new Float32Array(DUST_COUNT),
    pz: new Float32Array(DUST_COUNT),
    vx: new Float32Array(DUST_COUNT),
    vy: new Float32Array(DUST_COUNT),
    vz: new Float32Array(DUST_COUNT),
    phase: new Float32Array(DUST_COUNT),
    scale: new Float32Array(DUST_COUNT),
  };

  for (let i = 0; i < DUST_COUNT; i++) {
    const r = Math.sqrt(rng()) * (WORLD_CONSTANTS.BASIN_RADIUS - 0.35);
    const a = rng() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = 0.45 + rng() * 6.5;
    const z = Math.sin(a) * r;
    dust.baseX[i] = x;
    dust.baseY[i] = y;
    dust.baseZ[i] = z;
    dust.px[i] = x;
    dust.py[i] = y;
    dust.pz[i] = z;
    dust.phase[i] = rng() * Math.PI * 2;
    dust.scale[i] = 0.55 + rng() * 1.15;
    dustSeedAttr.setX(i, rng());
  }
  dustSeedAttr.needsUpdate = true;

  // Scratch math objects (zero per-frame heap allocations).
  const scratchPos = new THREE.Vector3();
  const scratchVel = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchScale = new THREE.Vector3();
  const scratchMat = new THREE.Matrix4();
  const upAxis = new THREE.Vector3(0, 1, 0);

  // Initialize hidden matrices cleanly so frame 0 renders zero origin artifacts.
  scratchScale.set(0, 0, 0);
  scratchPos.set(0, -100, 0);
  scratchQuat.identity();
  scratchMat.compose(scratchPos, scratchQuat, scratchScale);
  for (let i = 0; i < dropletCount; i++) {
    dropletMesh.setMatrixAt(i, scratchMat);
  }
  for (let i = 0; i < SPARK_COUNT; i++) {
    sparkMesh.setMatrixAt(i, scratchMat);
  }
  dropletMesh.instanceMatrix.needsUpdate = true;
  sparkMesh.instanceMatrix.needsUpdate = true;

  let crownCursor = 0;
  let materialsInjected = false;

  const setOptionalUniform = (
    mat: THREE.ShaderMaterial | null,
    name: string,
    value: number,
  ): void => {
    if (!mat) return;
    const uniform = mat.uniforms[name];
    if (uniform) {
      uniform.value = value;
    }
  };

  return {
    group,

    injectMaterials(mats): void {
      // Dispose old internal placeholder mats cleanly on first injection.
      for (const m of placeholderMats) {
        m.dispose();
      }
      placeholderMats.length = 0;

      // Clear any previously cloned crown mats before replacing.
      for (const cm of clonedCrownMats) {
        cm.dispose();
      }
      clonedCrownMats.length = 0;

      // Clone crownPlumeMaterial per slot so each concurrent spike animates independently.
      for (let i = 0; i < crowns.length; i++) {
        const slot = crowns[i];
        if (!slot) continue;
        const cloned = mats.crownPlumeMaterial.clone();
        clonedCrownMats.push(cloned);
        slot.clonedMat = cloned;
        slot.mesh.material = cloned;
      }

      dropletMesh.material = mats.dropletMaterial;
      sparkMesh.material = mats.sparkMaterial;
      dustMesh.material = mats.dustMaterial;
      materialsInjected = true;
    },

    spawnSpike(x: number, z: number, strength: number, deadCenter: boolean): void {
      // Pick inactive slot or overwrite oldest ring-buffer slot.
      let slot = crowns.find((c) => !c.active);
      if (!slot) {
        slot = crowns[crownCursor % crowns.length];
        crownCursor++;
      }
      if (slot) {
        slot.active = true;
        slot.x = x;
        slot.z = z;
        slot.age = 0;
        slot.duration = 0.58 + strength * 0.24;
        slot.strength = strength;
        slot.deadCenter = deadCenter;
        slot.twist = (rng() - 0.5) * 1.4;
        slot.mesh.visible = materialsInjected || true;
        slot.mesh.position.set(x, -0.06, z);
        slot.mesh.rotation.y = rng() * Math.PI * 2;
      }

      // Emit ballistic backlit Mie droplet burst into ring buffer.
      const burstCount = tier === 'mobile' ? 48 : 88;
      for (let k = 0; k < burstCount; k++) {
        const idx = droplets.cursor;
        droplets.cursor = (droplets.cursor + 1) % droplets.count;

        const angle = rng() * Math.PI * 2;
        const spreadR = 0.08 + rng() * 0.34;
        const speedH = (0.85 + rng() * 2.65) * (0.75 + strength * 0.45);
        const speedY = (3.4 + rng() * 4.8) * (0.75 + strength * 0.42);

        droplets.px[idx] = x + Math.cos(angle) * spreadR;
        droplets.py[idx] = 0.08 + rng() * 0.42;
        droplets.pz[idx] = z + Math.sin(angle) * spreadR;
        droplets.vx[idx] = Math.cos(angle) * speedH;
        droplets.vy[idx] = speedY;
        droplets.vz[idx] = Math.sin(angle) * speedH;
        droplets.age[idx] = 0;
        droplets.life[idx] = 0.58 + rng() * 0.72;
        droplets.scale[idx] = (0.7 + rng() * 1.25) * (deadCenter ? 1.25 : 1.0);
        droplets.seed[idx] = rng();
        droplets.active[idx] = 1;
        dropletSeedAttr.setX(idx, droplets.seed[idx] ?? 0);
      }
      dropletSeedAttr.needsUpdate = true;
    },

    spawnSparkBurst(
      x: number,
      y: number,
      z: number,
      dirX: number,
      dirY: number,
      dirZ: number,
      intensity: number,
    ): void {
      const burstCount = Math.min(48, Math.max(16, Math.round(28 * Math.max(0.5, intensity))));
      const baseLen = Math.hypot(dirX, dirY, dirZ) || 1;
      const nx = dirX / baseLen;
      const ny = dirY / baseLen;
      const nz = dirZ / baseLen;

      for (let k = 0; k < burstCount; k++) {
        const idx = sparks.cursor;
        sparks.cursor = (sparks.cursor + 1) % sparks.count;

        const spread = 0.95 + rng() * 0.65;
        const speed = (2.8 + rng() * 4.6) * Math.max(0.6, intensity);

        sparks.px[idx] = x + (rng() - 0.5) * 0.08;
        sparks.py[idx] = y + (rng() - 0.5) * 0.08;
        sparks.pz[idx] = z + (rng() - 0.5) * 0.08;
        sparks.vx[idx] = (nx + (rng() - 0.5) * 1.45 * spread) * speed;
        sparks.vy[idx] = (ny + (0.25 + rng() * 1.15) * spread) * speed;
        sparks.vz[idx] = (nz + (rng() - 0.5) * 1.45 * spread) * speed;
        sparks.age[idx] = 0;
        sparks.life[idx] = 0.36 + rng() * 0.44;
        sparks.scale[idx] = 0.65 + rng() * 0.95;
        sparks.seed[idx] = rng();
        sparks.active[idx] = 1;
        sparkSeedAttr.setX(idx, sparks.seed[idx] ?? 0);
      }
      sparkSeedAttr.needsUpdate = true;
    },

    update(dt: number, time: number, state: SimState): void {
      const safeDt = Math.min(dt, 0.05);

      // 1. Animate fluted crown-plume meshes.
      for (let i = 0; i < crowns.length; i++) {
        const slot = crowns[i];
        if (!slot || !slot.active) continue;

        slot.age += safeDt;
        const p = Math.min(1.0, slot.age / slot.duration);
        if (p >= 1.0) {
          slot.active = false;
          slot.mesh.visible = false;
          slot.mesh.userData['active'] = false;
          continue;
        }

        // Fast explosive rise -> graceful wider collapse back into basin.
        const rise = Math.sin(Math.pow(p, 0.55) * Math.PI);
        const radiusGrow = 0.52 + Math.pow(p, 0.72) * (0.95 + slot.strength * 0.35);
        const heightScale = Math.max(0.05, rise * (0.65 + slot.strength * 0.65));

        slot.mesh.position.set(slot.x, -0.05 - p * 0.14, slot.z);
        slot.mesh.scale.set(radiusGrow, heightScale, radiusGrow);
        slot.mesh.rotation.y += slot.twist * safeDt;

        slot.mesh.userData['active'] = true;
        slot.mesh.userData['progress'] = p;
        slot.mesh.userData['age'] = slot.age;
        slot.mesh.userData['strength'] = slot.strength;
        slot.mesh.userData['deadCenter'] = slot.deadCenter;

        setOptionalUniform(slot.clonedMat, 'uProgress', p);
        setOptionalUniform(slot.clonedMat, 'uStrength', slot.strength);
        setOptionalUniform(slot.clonedMat, 'uDeadCenter', slot.deadCenter ? 1.0 : 0.0);
        setOptionalUniform(slot.clonedMat, 'uTime', time);
      }

      // 2. Step ballistic Mie droplet particles.
      let dropletsDirty = false;
      for (let i = 0; i < droplets.count; i++) {
        if (droplets.active[i] === 0) continue;
        dropletsDirty = true;

        const nextAge = (droplets.age[i] ?? 0) + safeDt;
        const life = droplets.life[i] ?? 1;
        const py = (droplets.py[i] ?? 0) + (droplets.vy[i] ?? 0) * safeDt;

        if (nextAge >= life || (py < -0.15 && (droplets.vy[i] ?? 0) < 0)) {
          droplets.active[i] = 0;
          dropletLifeAttr.setX(i, 0);
          scratchPos.set(0, -100, 0);
          scratchScale.set(0, 0, 0);
          scratchQuat.identity();
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          dropletMesh.setMatrixAt(i, scratchMat);
          continue;
        }

        const drag = Math.exp(-0.65 * safeDt);
        const vx = (droplets.vx[i] ?? 0) * drag;
        const vy = (droplets.vy[i] ?? 0) * drag + GRAVITY * safeDt;
        const vz = (droplets.vz[i] ?? 0) * drag;
        const px = (droplets.px[i] ?? 0) + vx * safeDt;
        const pz = (droplets.pz[i] ?? 0) + vz * safeDt;

        droplets.age[i] = nextAge;
        droplets.vx[i] = vx;
        droplets.vy[i] = vy;
        droplets.vz[i] = vz;
        droplets.px[i] = px;
        droplets.py[i] = py;
        droplets.pz[i] = pz;

        const normLife = 1.0 - nextAge / life;
        dropletLifeAttr.setX(i, normLife);

        scratchPos.set(px, py, pz);
        scratchVel.set(vx, vy, vz);
        const speed = scratchVel.length();
        if (speed > 1e-4) {
          scratchVel.divideScalar(speed);
          scratchQuat.setFromUnitVectors(upAxis, scratchVel);
        } else {
          scratchQuat.identity();
        }
        const s = (droplets.scale[i] ?? 1) * (0.45 + normLife * 0.65);
        const stretch = Math.min(2.4, 0.85 + speed * 0.16);
        scratchScale.set(s, s * stretch, s);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        dropletMesh.setMatrixAt(i, scratchMat);
      }
      if (dropletsDirty) {
        dropletMesh.instanceMatrix.needsUpdate = true;
        dropletLifeAttr.needsUpdate = true;
      }

      // 3. Step clapper spark needles (gravity + water surface bounce!).
      let sparksDirty = false;
      for (let i = 0; i < sparks.count; i++) {
        if (sparks.active[i] === 0) continue;
        sparksDirty = true;

        const nextAge = (sparks.age[i] ?? 0) + safeDt;
        const life = sparks.life[i] ?? 1;
        if (nextAge >= life) {
          sparks.active[i] = 0;
          sparkLifeAttr.setX(i, 0);
          scratchPos.set(0, -100, 0);
          scratchScale.set(0, 0, 0);
          scratchQuat.identity();
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          sparkMesh.setMatrixAt(i, scratchMat);
          continue;
        }

        const drag = Math.exp(-1.1 * safeDt);
        let vx = (sparks.vx[i] ?? 0) * drag;
        let vy = (sparks.vy[i] ?? 0) * drag + GRAVITY * 1.08 * safeDt;
        let vz = (sparks.vz[i] ?? 0) * drag;
        const px = (sparks.px[i] ?? 0) + vx * safeDt;
        let py = (sparks.py[i] ?? 0) + vy * safeDt;
        const pz = (sparks.pz[i] ?? 0) + vz * safeDt;

        // Bounce realistically off basin water plane!
        if (py < 0.04 && vy < 0) {
          py = 0.04;
          vy = -vy * 0.34;
          vx *= 0.62;
          vz *= 0.62;
        }

        sparks.age[i] = nextAge;
        sparks.vx[i] = vx;
        sparks.vy[i] = vy;
        sparks.vz[i] = vz;
        sparks.px[i] = px;
        sparks.py[i] = py;
        sparks.pz[i] = pz;

        const normLife = 1.0 - nextAge / life;
        sparkLifeAttr.setX(i, normLife);

        scratchPos.set(px, py, pz);
        scratchVel.set(vx, vy, vz);
        const speed = scratchVel.length();
        if (speed > 1e-4) {
          scratchVel.divideScalar(speed);
          scratchQuat.setFromUnitVectors(upAxis, scratchVel);
        } else {
          scratchQuat.identity();
        }
        const s = (sparks.scale[i] ?? 1) * (0.35 + normLife * 0.8);
        scratchScale.set(s, s * Math.min(2.6, 0.7 + speed * 0.22), s);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        sparkMesh.setMatrixAt(i, scratchMat);
      }
      if (sparksDirty) {
        sparkMesh.instanceMatrix.needsUpdate = true;
        sparkLifeAttr.needsUpdate = true;
      }

      // 4. Drift 160 floating oculus dust motes gently inside sunlight column.
      const shockActive = state.triadShockwaveTimer > 0;
      for (let i = 0; i < DUST_COUNT; i++) {
        const phase = dust.phase[i] ?? 0;
        const bx = dust.baseX[i] ?? 0;
        const by = dust.baseY[i] ?? 2;
        const bz = dust.baseZ[i] ?? 0;

        let dvx = (dust.vx[i] ?? 0) * Math.exp(-1.5 * safeDt);
        let dvy = (dust.vy[i] ?? 0) * Math.exp(-1.5 * safeDt);
        let dvz = (dust.vz[i] ?? 0) * Math.exp(-1.5 * safeDt);

        if (shockActive) {
          const dist = Math.hypot(bx, bz) + 0.2;
          dvx += (bx / dist) * 0.35 * safeDt;
          dvz += (bz / dist) * 0.35 * safeDt;
          dvy += 0.25 * safeDt;
        }

        dust.vx[i] = dvx;
        dust.vy[i] = dvy;
        dust.vz[i] = dvz;

        const driftX = bx + Math.sin(time * 0.27 + phase) * 0.42 + dvx;
        const driftY =
          by + Math.sin(time * 0.19 + phase * 1.7) * 0.35 + dvy;
        const driftZ = bz + Math.cos(time * 0.23 + phase * 1.3) * 0.42 + dvz;

        scratchPos.set(driftX, driftY, driftZ);
        scratchQuat.setFromAxisAngle(upAxis, time * 0.4 + phase);
        const s = (dust.scale[i] ?? 1) * (0.85 + 0.15 * Math.sin(time * 1.4 + phase));
        scratchScale.set(s, s, s);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        dustMesh.setMatrixAt(i, scratchMat);
      }
      dustMesh.instanceMatrix.needsUpdate = true;
    },

    clear(): void {
      for (let i = 0; i < crowns.length; i++) {
        const slot = crowns[i];
        if (!slot) continue;
        slot.active = false;
        slot.age = 0;
        slot.mesh.visible = false;
        slot.mesh.userData['active'] = false;
      }
      scratchPos.set(0, -100, 0);
      scratchScale.set(0, 0, 0);
      scratchQuat.identity();
      scratchMat.compose(scratchPos, scratchQuat, scratchScale);
      for (let i = 0; i < droplets.count; i++) {
        droplets.active[i] = 0;
        dropletLifeAttr.setX(i, 0);
        dropletMesh.setMatrixAt(i, scratchMat);
      }
      dropletMesh.instanceMatrix.needsUpdate = true;
      dropletLifeAttr.needsUpdate = true;
      for (let i = 0; i < sparks.count; i++) {
        sparks.active[i] = 0;
        sparkLifeAttr.setX(i, 0);
        sparkMesh.setMatrixAt(i, scratchMat);
      }
      sparkMesh.instanceMatrix.needsUpdate = true;
      sparkLifeAttr.needsUpdate = true;
    },

    dispose(): void {
      crownGeo.dispose();
      dropletGeo.dispose();
      sparkGeo.dispose();
      dustGeo.dispose();
      for (const m of placeholderMats) {
        m.dispose();
      }
      placeholderMats.length = 0;
      for (const cm of clonedCrownMats) {
        cm.dispose();
      }
      clonedCrownMats.length = 0;
    },
  };
}
