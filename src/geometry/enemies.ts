/**
 * Pooled beveled 3D enemy archetype rigs & Precision Study glass ampoules.
 * - Armored Rammer: bold 20–35 mm stepped chamfers + 0.30 m matte vermilion collar band
 * - Counter-Pinger: tripod bronze/iron bell buoy + spinning escapement crown gear + pulse telegraph ring
 * - Chain-Mine Cluster: 3 spiked iron mines tethered by dynamic brass link rods (tightens into bola!)
 * - Tidal Boss Automaton: clockwork lighthouse turret w/ 3 independently rotating/breakable bronze shutters
 * - Glass Ampoule: ribbed clearcoated glass flask w/ warm inner amber liquid
 *
 * Strictly zero per-frame allocations inside updateFromSim().
 */

import * as THREE from 'three';
import type { EnemyMeshPool, PbrMaterialLibrary } from '../contracts';
import type { EnemyState, EnemyType, SimState } from '../sim/types';
import {
  createBeveledArcWall,
  createBeveledCylinder,
  createBeveledRing,
  createChamferedBox,
  disposeHierarchy,
  ensureUv1,
} from './helpers';

/** Builds the Armored Rammer cast-iron torpedo hull with bold 25–32 mm stepped chamfer shoulders. */
function createRammerHullGeometry(): THREE.BufferGeometry {
  // Axis along +Y in Lathe, rotated to +Z forward bow.
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.62), // stern center
    new THREE.Vector2(0.14, -0.60),
    new THREE.Vector2(0.20, -0.52),
    new THREE.Vector2(0.26, -0.40), // stepped chamfer shoulder 1
    new THREE.Vector2(0.295, -0.37),
    new THREE.Vector2(0.305, -0.18),
    new THREE.Vector2(0.335, -0.15), // bold 30 mm stepped armor shoulder
    new THREE.Vector2(0.335, 0.17),
    new THREE.Vector2(0.305, 0.20),  // stepped shoulder before bow collar
    new THREE.Vector2(0.295, 0.32),
    new THREE.Vector2(0.26, 0.36),   // stepped chamfer shoulder 2
    new THREE.Vector2(0.20, 0.44),
    new THREE.Vector2(0.001, 0.46),
  ];
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.rotateX(Math.PI * 0.5);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/** Builds a wide chamfered 0.30 m matte vermilion collar band hugging the Rammer hull. */
function createRammerCollarGeometry(): THREE.BufferGeometry {
  // Exact width = 0.30 m (>= 0.25 m requirement for Portrait 33.5 m readability!).
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.320, -0.150),
    new THREE.Vector2(0.354, -0.128), // 22 mm bold bevel
    new THREE.Vector2(0.354, 0.128),
    new THREE.Vector2(0.320, 0.150),
  ];
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.rotateX(Math.PI * 0.5);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/** Builds an extruded beveled 8-tooth escapement crown gear for Counter-Pingers. */
function createEscapementGearGeometry(
  innerR: number,
  outerR: number,
  thickness: number,
  teeth = 8,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const steps = teeth * 4;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * Math.PI * 2;
    const phase = i % 4;
    const r = phase === 1 || phase === 2 ? outerR : innerR;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR * 0.36, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, thickness - 0.012),
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, -thickness * 0.5 + 0.006, 0);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/** Builds a ribbed blown-glass ampoule flask for Precision Studies. */
function createAmpouleFlaskGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.26),
    new THREE.Vector2(0.14, -0.25),
    new THREE.Vector2(0.22, -0.18),
    new THREE.Vector2(0.24, -0.12),
    new THREE.Vector2(0.225, -0.08), // gentle rib 1
    new THREE.Vector2(0.245, -0.03),
    new THREE.Vector2(0.225, 0.02),  // gentle rib 2
    new THREE.Vector2(0.235, 0.07),
    new THREE.Vector2(0.19, 0.14),
    new THREE.Vector2(0.11, 0.21),
    new THREE.Vector2(0.082, 0.27),
    new THREE.Vector2(0.095, 0.33),
    new THREE.Vector2(0.078, 0.36),
    new THREE.Vector2(0.068, 0.36),
    new THREE.Vector2(0.068, 0.26),
    new THREE.Vector2(0.16, 0.12),
    new THREE.Vector2(0.20, -0.10),
    new THREE.Vector2(0.12, -0.22),
    new THREE.Vector2(0.001, -0.22),
  ];
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

interface RammerRig {
  root: THREE.Group;
}

interface PingerRig {
  root: THREE.Group;
  gear: THREE.Mesh;
  pulseRing: THREE.Mesh;
  pulseMat: THREE.MeshBasicMaterial;
}

interface ChainMineRig {
  root: THREE.Group;
  mines: [THREE.Group, THREE.Group, THREE.Group];
  tethers: [THREE.Mesh, THREE.Mesh, THREE.Mesh];
}

interface BossRig {
  root: THREE.Group;
  shutterRing: THREE.Group;
  shutters: [THREE.Group, THREE.Group, THREE.Group];
  coreMesh: THREE.Mesh;
  coreHaloMat: THREE.MeshBasicMaterial;
}

interface AmpouleRig {
  root: THREE.Group;
  liquid: THREE.Mesh;
  liquidMat: THREE.MeshStandardMaterial;
}

const POOL_SIZES: Record<EnemyType, number> & { ampoule: number } = {
  rammer: 24,
  pinger: 12,
  chain_mine: 12,
  boss: 2,
  ampoule: 8,
};

export function createEnemyMeshPool(mats: PbrMaterialLibrary): EnemyMeshPool {
  const group = new THREE.Group();
  group.name = 'EnemyMeshPool';
  const ownedMaterials = new Set<THREE.Material>();

  // --- Shared Geometries ---
  const rammerHullGeo = createRammerHullGeometry();
  const rammerCollarGeo = createRammerCollarGeometry();
  const rammerNoseGeo = createBeveledCylinder(0.025, 0.21, 0.34, 56, 0.022, 2);
  rammerNoseGeo.rotateX(Math.PI * 0.5);
  const rammerFinGeo = createChamferedBox(0.055, 0.24, 0.38, 0.012, 1);
  const rammerShroudGeo = createBeveledRing(0.18, 0.24, 0.14, 48, 0.012);
  rammerShroudGeo.rotateX(Math.PI * 0.5);

  const pingerFloatGeo = createBeveledRing(0.32, 0.44, 0.14, 6, 0.026);
  const pingerBandGeo = createBeveledRing(0.33, 0.455, 0.06, 6, 0.012);
  const pingerLegGeo = createBeveledCylinder(0.036, 0.048, 0.58, 10, 0.008, 1);
  const pingerBellGeo = createBeveledCylinder(0.12, 0.26, 0.32, 48, 0.022, 2);
  const pingerRimGeo = createBeveledRing(0.22, 0.275, 0.05, 48, 0.008);
  const pingerGearGeo = createEscapementGearGeometry(0.16, 0.24, 0.055, 8);
  const pingerPulseGeo = createBeveledRing(0.90, 1.00, 0.018, 40, 0.005);

  const mineSphereGeo = new THREE.SphereGeometry(0.22, 40, 28);
  ensureUv1(mineSphereGeo);
  const mineBandGeo = createBeveledRing(0.20, 0.238, 0.05, 40, 0.008);
  const mineSpikeGeo = createBeveledCylinder(0.012, 0.036, 0.12, 8, 0.005, 1);
  const tetherRodGeo = createBeveledCylinder(0.022, 0.022, 1.0, 8, 0.004, 1);

  const bossBaseGeo = createBeveledCylinder(1.06, 1.18, 0.48, 8, 0.034, 2);
  const bossDrumGeo = createBeveledCylinder(0.68, 0.86, 1.18, 56, 0.028, 2);
  const bossGalleryGeo = createBeveledRing(0.62, 0.82, 0.12, 56, 0.018);
  const bossCapGeo = createBeveledCylinder(0.18, 0.62, 0.42, 40, 0.026, 2);
  const bossCoreGeo = new THREE.OctahedronGeometry(0.32, 0);
  ensureUv1(bossCoreGeo);
  const bossCoreHaloGeo = createBeveledRing(0.36, 0.46, 0.04, 24, 0.008);
  const bossShutterSpan = THREE.MathUtils.degToRad(72);
  const bossShutterGeo = createBeveledArcWall(0.96, 1.14, 0.92, -bossShutterSpan * 0.5, bossShutterSpan, 56, 0.028);
  const bossArmGeo = createChamferedBox(0.16, 0.16, 0.42, 0.016, 1);

  const ampouleFlaskGeo = createAmpouleFlaskGeometry();
  const ampouleNeckGeo = createBeveledRing(0.080, 0.115, 0.075, 16, 0.008);
  const ampouleStopperGeo = createBeveledCylinder(0.068, 0.056, 0.095, 14, 0.010, 2);
  const ampouleLiquidGeo = createBeveledCylinder(0.175, 0.16, 0.24, 18, 0.035, 2);

  // --- 1. Build Armored Rammer Pool ---
  const rammers: RammerRig[] = [];
  for (let i = 0; i < POOL_SIZES.rammer; i++) {
    const root = new THREE.Group();
    root.name = `EnemyRammer_${i}`;
    root.visible = false;

    const hull = new THREE.Mesh(rammerHullGeo, mats.ironBuoy);
    hull.castShadow = true;
    hull.receiveShadow = true;
    root.add(hull);

    // Bold 0.30 m matte vermilion collar band (#b83a24) for high-contrast grayscale read!
    const collar = new THREE.Mesh(rammerCollarGeo, mats.vermilionBand);
    collar.castShadow = true;
    collar.receiveShadow = true;
    root.add(collar);

    const nose = new THREE.Mesh(rammerNoseGeo, mats.bronzeCast);
    nose.position.z = 0.56;
    nose.castShadow = true;
    nose.receiveShadow = true;
    root.add(nose);

    const shroud = new THREE.Mesh(rammerShroudGeo, mats.bronzeCast);
    shroud.position.z = -0.58;
    shroud.castShadow = true;
    root.add(shroud);

    // 4 riveted chamfered fins (dorsal, ventral, port, starboard).
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(rammerFinGeo, mats.ironBuoy);
      const a = (f * Math.PI) / 2;
      fin.rotation.z = a;
      fin.position.set(Math.sin(a) * -0.27, Math.cos(a) * 0.27, -0.34);
      fin.castShadow = true;
      root.add(fin);
    }

    group.add(root);
    rammers.push({ root });
  }

  // --- 2. Build Counter-Pinger Pool ---
  const pingers: PingerRig[] = [];
  for (let i = 0; i < POOL_SIZES.pinger; i++) {
    const root = new THREE.Group();
    root.name = `EnemyPinger_${i}`;
    root.visible = false;

    const floatRing = new THREE.Mesh(pingerFloatGeo, mats.ironBuoy);
    floatRing.position.y = 0.04;
    floatRing.castShadow = true;
    floatRing.receiveShadow = true;
    root.add(floatRing);

    const vBand = new THREE.Mesh(pingerBandGeo, mats.vermilionBand);
    vBand.position.y = 0.11;
    vBand.castShadow = true;
    root.add(vBand);

    for (let l = 0; l < 3; l++) {
      const a = (l * Math.PI * 2) / 3;
      const leg = new THREE.Mesh(pingerLegGeo, mats.ironBuoy);
      leg.position.set(Math.sin(a) * 0.24, 0.30, Math.cos(a) * 0.24);
      leg.rotation.y = a;
      leg.rotation.x = -0.38;
      leg.castShadow = true;
      root.add(leg);
    }

    const bell = new THREE.Mesh(pingerBellGeo, mats.bellBronze);
    bell.position.y = 0.42;
    bell.castShadow = true;
    bell.receiveShadow = true;
    root.add(bell);

    const rim = new THREE.Mesh(pingerRimGeo, mats.bellStrikeRim);
    rim.position.y = 0.28;
    root.add(rim);

    const gear = new THREE.Mesh(pingerGearGeo, mats.bronzeBrushed);
    gear.position.y = 0.64;
    gear.castShadow = true;
    root.add(gear);

    const pulseMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.95, 0.84, 0.56),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    ownedMaterials.add(pulseMat);
    const pulseRing = new THREE.Mesh(pingerPulseGeo, pulseMat);
    pulseRing.position.y = 0.05;
    pulseRing.visible = false;
    root.add(pulseRing);

    group.add(root);
    pingers.push({ root, gear, pulseRing, pulseMat });
  }

  // --- 3. Build Chain-Mine Cluster Pool ---
  const spikeDirs: THREE.Vector3[] = [
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(1, 1, 1).normalize(),
    new THREE.Vector3(-1, 1, 1).normalize(),
    new THREE.Vector3(1, 1, -1).normalize(),
    new THREE.Vector3(-1, 1, -1).normalize(),
  ];
  const upAxis = new THREE.Vector3(0, 1, 0);

  const mines: ChainMineRig[] = [];
  for (let i = 0; i < POOL_SIZES.chain_mine; i++) {
    const root = new THREE.Group();
    root.name = `EnemyChainMine_${i}`;
    root.visible = false;

    const mineNodes: THREE.Group[] = [];
    for (let m = 0; m < 3; m++) {
      const mGroup = new THREE.Group();
      const sphere = new THREE.Mesh(mineSphereGeo, mats.ironBuoy);
      sphere.castShadow = true;
      sphere.receiveShadow = true;
      mGroup.add(sphere);

      const band = new THREE.Mesh(mineBandGeo, mats.vermilionBand);
      mGroup.add(band);

      for (const dir of spikeDirs) {
        const horn = new THREE.Mesh(mineSpikeGeo, mats.bronzeCast);
        horn.position.copy(dir).multiplyScalar(0.24);
        horn.quaternion.setFromUnitVectors(upAxis, dir);
        horn.castShadow = true;
        mGroup.add(horn);
      }
      root.add(mGroup);
      mineNodes.push(mGroup);
    }

    const tetherNodes: THREE.Mesh[] = [];
    for (let t = 0; t < 3; t++) {
      const rod = new THREE.Mesh(tetherRodGeo, mats.bronzeBrushed);
      rod.castShadow = true;
      root.add(rod);
      tetherNodes.push(rod);
    }

    group.add(root);
    mines.push({
      root,
      mines: [
        mineNodes[0] as THREE.Group,
        mineNodes[1] as THREE.Group,
        mineNodes[2] as THREE.Group,
      ],
      tethers: [
        tetherNodes[0] as THREE.Mesh,
        tetherNodes[1] as THREE.Mesh,
        tetherNodes[2] as THREE.Mesh,
      ],
    });
  }

  // --- 4. Build Tidal Boss Automaton Pool ---
  const bosses: BossRig[] = [];
  for (let i = 0; i < POOL_SIZES.boss; i++) {
    const root = new THREE.Group();
    root.name = `EnemyBoss_${i}`;
    root.visible = false;

    const base = new THREE.Mesh(bossBaseGeo, mats.ironBuoy);
    base.position.y = 0.22;
    base.castShadow = true;
    base.receiveShadow = true;
    root.add(base);

    const drum = new THREE.Mesh(bossDrumGeo, mats.bronzeCast);
    drum.position.y = 1.00;
    drum.castShadow = true;
    drum.receiveShadow = true;
    root.add(drum);

    const gallery = new THREE.Mesh(bossGalleryGeo, mats.bronzeBrushed);
    gallery.position.y = 1.62;
    gallery.castShadow = true;
    root.add(gallery);

    const cap = new THREE.Mesh(bossCapGeo, mats.bronzeCast);
    cap.position.y = 1.89; // seated on the gallery
    cap.castShadow = true;
    root.add(cap);

    const coreMesh = new THREE.Mesh(bossCoreGeo, mats.obsidianCore);
    coreMesh.position.y = 1.24;
    coreMesh.castShadow = true;
    root.add(coreMesh);

    const coreHaloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.42, 0.56, 0.22),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    ownedMaterials.add(coreHaloMat);
    const halo = new THREE.Mesh(bossCoreHaloGeo, coreHaloMat);
    halo.position.y = 1.24;
    root.add(halo);

    // 3 independently rotating / breakable wave-deflecting bronze shield shutters.
    const shutterRing = new THREE.Group();
    shutterRing.position.y = 0.96;
    const shutterNodes: THREE.Group[] = [];
    for (let s = 0; s < 3; s++) {
      const shGroup = new THREE.Group();
      const baseAngle = (s * Math.PI * 2) / 3;
      shGroup.rotation.y = baseAngle;

      const shield = new THREE.Mesh(bossShutterGeo, mats.bronzeBrushed);
      shield.castShadow = true;
      shield.receiveShadow = true;
      shGroup.add(shield);

      const arm = new THREE.Mesh(bossArmGeo, mats.ironBuoy);
      arm.position.set(0.84, 0, 0);
      arm.rotation.y = Math.PI * 0.5;
      arm.castShadow = true;
      shGroup.add(arm);

      shutterRing.add(shGroup);
      shutterNodes.push(shGroup);
    }
    root.add(shutterRing);

    group.add(root);
    bosses.push({
      root,
      shutterRing,
      shutters: [
        shutterNodes[0] as THREE.Group,
        shutterNodes[1] as THREE.Group,
        shutterNodes[2] as THREE.Group,
      ],
      coreMesh,
      coreHaloMat,
    });
  }

  // --- 5. Build Glass Ampoule Pool (Precision Studies) ---
  const ampoulePool: AmpouleRig[] = [];
  for (let i = 0; i < POOL_SIZES.ampoule; i++) {
    const root = new THREE.Group();
    root.name = `StudyAmpoule_${i}`;
    root.visible = false;

    const flask = new THREE.Mesh(ampouleFlaskGeo, mats.glassAmpoule);
    flask.position.y = 0.24;
    flask.castShadow = true;
    root.add(flask);

    const neck = new THREE.Mesh(ampouleNeckGeo, mats.bronzeCast);
    neck.position.y = 0.52;
    root.add(neck);

    const stopper = new THREE.Mesh(ampouleStopperGeo, mats.bronzeBrushed);
    stopper.position.y = 0.62;
    root.add(stopper);

    const liquidMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xd88224),
      emissive: new THREE.Color(0xb85e12),
      emissiveIntensity: 0.72,
      roughness: 0.28,
      metalness: 0.0,
    });
    ownedMaterials.add(liquidMat);
    const liquid = new THREE.Mesh(ampouleLiquidGeo, liquidMat);
    liquid.position.y = 0.16;
    root.add(liquid);

    group.add(root);
    ampoulePool.push({ root, liquid, liquidMat });
  }

  // Scratch vectors to avoid per-frame allocations.
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  const applyEnemyPose = (root: THREE.Group, e: EnemyState): void => {
    root.position.set(e.x, e.y, e.z);
    root.rotation.set(e.tiltX, e.rotY, e.tiltZ);
    const hitPop = 1.0 + Math.min(0.08, e.hitFlash * 0.08);
    root.scale.setScalar(hitPop);
    root.visible = true;
  };

  return {
    group,

    updateFromSim(
      enemies: EnemyState[],
      ampoules: SimState['ampoules'],
      time: number,
    ): void {
      let ri = 0;
      let pi = 0;
      let mi = 0;
      let bi = 0;

      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e || !e.alive) continue;

        if (e.type === 'rammer' && ri < rammers.length) {
          const rig = rammers[ri++];
          if (rig) applyEnemyPose(rig.root, e);
        } else if (e.type === 'pinger' && pi < pingers.length) {
          const rig = pingers[pi++];
          if (rig) {
            applyEnemyPose(rig.root, e);
            rig.gear.rotation.y = time * (1.8 + e.pingTelegraph * 6.5);
            if (e.pingTelegraph > 0.02) {
              const prog = 1.0 - e.pingTelegraph;
              rig.pulseRing.visible = true;
              const s = 0.55 + prog * 1.95;
              rig.pulseRing.scale.set(s, 1, s);
              rig.pulseMat.opacity = e.pingTelegraph * 0.65;
            } else {
              rig.pulseRing.visible = false;
            }
          }
        } else if (e.type === 'chain_mine' && mi < mines.length) {
          const rig = mines[mi++];
          if (rig) {
            applyEnemyPose(rig.root, e);
            // Tightens into a spinning physical bola when vortex-captured!
            const tetherR = e.capturedByVortex ? 0.36 : 0.62;
            for (let k = 0; k < 3; k++) {
              const mNode = rig.mines[k];
              const ang = (e.mineAngles[k] ?? (k * Math.PI * 2) / 3) + e.bolaSpin * 0.35;
              if (mNode) {
                mNode.position.set(
                  Math.cos(ang) * tetherR,
                  Math.sin(time * 2.2 + k * 2.1) * 0.04,
                  Math.sin(ang) * tetherR,
                );
                mNode.rotation.y = ang + time * (e.capturedByVortex ? 4.5 : 0.5);
              }
            }
            for (let k = 0; k < 3; k++) {
              const rod = rig.tethers[k];
              const nodeA = rig.mines[k];
              const nodeB = rig.mines[(k + 1) % 3];
              if (!rod || !nodeA || !nodeB) continue;
              tmpA.copy(nodeA.position);
              tmpB.copy(nodeB.position);
              tmpMid.addVectors(tmpA, tmpB).multiplyScalar(0.5);
              tmpDir.subVectors(tmpB, tmpA);
              const len = Math.max(0.05, tmpDir.length());
              rod.position.copy(tmpMid);
              rod.scale.set(1, len, 1);
              tmpDir.divideScalar(len);
              rod.quaternion.setFromUnitVectors(upAxis, tmpDir);
            }
          }
        } else if (e.type === 'boss' && bi < bosses.length) {
          const rig = bosses[bi++];
          if (rig) {
            applyEnemyPose(rig.root, e);
            rig.shutterRing.rotation.y = e.bossShutterAngle;
            let brokenCount = 0;
            for (let s = 0; s < 3; s++) {
              const broken = Boolean(e.bossShuttersBroken[s]);
              if (broken) brokenCount++;
              const sh = rig.shutters[s];
              if (sh) sh.visible = !broken;
            }
            rig.coreMesh.rotation.y = time * (0.9 + brokenCount * 0.7);
            rig.coreMesh.rotation.x = Math.sin(time * 1.4) * 0.16;
            rig.coreHaloMat.opacity = 0.42 + brokenCount * 0.18 + Math.sin(time * 5.0) * 0.10;
          }
        }
      }

      // Hide unused enemy pool slots.
      for (let i = ri; i < rammers.length; i++) {
        const r = rammers[i];
        if (r) r.root.visible = false;
      }
      for (let i = pi; i < pingers.length; i++) {
        const p = pingers[i];
        if (p) p.root.visible = false;
      }
      for (let i = mi; i < mines.length; i++) {
        const m = mines[i];
        if (m) m.root.visible = false;
      }
      for (let i = bi; i < bosses.length; i++) {
        const b = bosses[i];
        if (b) b.root.visible = false;
      }

      // Update Precision Study glass ampoules.
      let ai = 0;
      for (let i = 0; i < ampoules.length && ai < ampoulePool.length; i++) {
        const a = ampoules[i];
        const rig = ampoulePool[ai++];
        if (!a || !rig) continue;
        rig.root.visible = a.intact;
        if (a.intact) {
          rig.root.position.set(a.x, Math.sin(time * 2.1 + a.id) * 0.035, a.z);
          rig.root.rotation.set(
            THREE.MathUtils.clamp(a.vz * 0.12, -0.22, 0.22),
            a.id * 0.7,
            THREE.MathUtils.clamp(-a.vx * 0.12, -0.22, 0.22),
          );
          rig.liquidMat.emissiveIntensity = a.docked ? 1.25 : 0.65;
        }
      }
      for (let i = ai; i < ampoulePool.length; i++) {
        const rig = ampoulePool[i];
        if (rig) rig.root.visible = false;
      }
    },

    dispose(): void {
      disposeHierarchy(group, ownedMaterials);
    },
  };
}
