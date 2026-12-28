/**
 * Articulated horological mechanisms for ANTINODE:
 * - 4 bronze rim hammers (NW, NE, SW, SE, outer housing <= 6.45 m for Portrait clarity)
 * - 6 chain-mounted swinging bronze cathedral bells (y_bell_top <= 4.65 m strictly!)
 * - Submerged brass stylus arm + gilded oil reservoir ring + optical lift footprint
 * - Southern 3-seal Sanctuary Brazier (WORLD_CONSTANTS.BRAZIER_POS)
 */

import * as THREE from 'three';
import type { MechanismsRig, PbrMaterialLibrary } from '../contracts';
import {
  HAMMER_POSITIONS,
  WORLD_CONSTANTS,
  type HammerCorner,
  type SimState,
} from '../sim/types';
import {
  createBeveledCylinder,
  createBeveledRing,
  createChamferedBox,
  disposeHierarchy,
  ensureUv1,
  safeComputeTangents,
} from './helpers';
import { createFlameMaterial, createFlameQuad } from './flames';

/**
 * Generates a helical spring TubeGeometry along a CatmullRomCurve3.
 */
function createHelicalSpringGeometry(
  radius: number,
  length: number,
  turns: number,
  wireRadius: number,
  curvePoints = 72,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= curvePoints; i++) {
    const t = i / curvePoints;
    const angle = t * Math.PI * 2 * turns;
    pts.push(
      new THREE.Vector3(
        Math.cos(angle) * radius,
        (t - 0.5) * length,
        Math.sin(angle) * radius,
      ),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, curvePoints, wireRadius, 8, false);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/**
 * Generates a radial lathe-brushed horological eccentric cam hub with validated tangents.
 */
function createCamHubGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -hw),
    new THREE.Vector2(radius * 0.42, -hw),
    new THREE.Vector2(radius * 0.46, -hw * 0.85),
    new THREE.Vector2(radius * 0.86, -hw * 0.85),
    new THREE.Vector2(radius * 0.96, -hw * 0.62),
    new THREE.Vector2(radius, -hw * 0.36),
    new THREE.Vector2(radius, hw * 0.36),
    new THREE.Vector2(radius * 0.96, hw * 0.62),
    new THREE.Vector2(radius * 0.86, hw * 0.85),
    new THREE.Vector2(radius * 0.46, hw * 0.85),
    new THREE.Vector2(radius * 0.42, hw),
    new THREE.Vector2(0.001, hw),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  // Orient axle along local X axis so hub spins cleanly perpendicular to lever arm.
  geo.rotateZ(Math.PI * 0.5);
  geo.computeVertexNormals();
  ensureUv1(geo);
  safeComputeTangents(geo);
  return geo;
}

/**
 * Generates classic cathedral bell body (crown cannon -> waist -> sound bow)
 * with top suspension lug at y = 0 and flaring bottom lip at y = -height.
 */
function createCathedralBellGeometry(radius: number, height: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(radius * 0.24, -height * 0.02),
    new THREE.Vector2(radius * 0.34, -height * 0.08),
    new THREE.Vector2(radius * 0.44, -height * 0.16),
    new THREE.Vector2(radius * 0.49, -height * 0.34),
    new THREE.Vector2(radius * 0.54, -height * 0.54),
    new THREE.Vector2(radius * 0.67, -height * 0.72),
    new THREE.Vector2(radius * 0.88, -height * 0.88),
    new THREE.Vector2(radius * 1.00, -height * 0.97),
    new THREE.Vector2(radius * 0.97, -height * 1.00),
    new THREE.Vector2(radius * 0.86, -height * 0.97),
    new THREE.Vector2(radius * 0.74, -height * 0.84),
    new THREE.Vector2(radius * 0.44, -height * 0.52),
    new THREE.Vector2(radius * 0.32, -height * 0.18),
    new THREE.Vector2(0.001, -height * 0.12),
  ];
  // Three.js LatheGeometry requires bottom->top profile order for outward exterior normals.
  pts.reverse();
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/**
 * Generates the gleaming bare-bronze sound-bow strike rim collar hugging the lower bell flare.
 */
function createBellStrikeBandGeometry(radius: number, height: number): THREE.BufferGeometry {
  const eps = 0.004;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(radius * 0.80 + eps, -height * 0.81),
    new THREE.Vector2(radius * 0.91 + eps, -height * 0.89),
    new THREE.Vector2(radius * 1.006, -height * 0.965),
    new THREE.Vector2(radius * 0.975, -height * 1.002),
    new THREE.Vector2(radius * 0.885, -height * 0.975),
  ];
  pts.reverse();
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/**
 * Generates an extruded beveled diamond medallion for the 3 Sanctuary Brazier seals.
 */
function createSealDiamondGeometry(w: number, h: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, h * 0.5);
  shape.lineTo(w * 0.5, 0);
  shape.lineTo(0, -h * 0.5);
  shape.lineTo(-w * 0.5, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.008, depth - 0.016),
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5 + 0.008);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/**
 * Generates a sleek multi-tiered horological brass stylus plumb weight with validated tangents.
 */
function createStylusBodyGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.34), // submerged tip
    new THREE.Vector2(0.045, -0.24),
    new THREE.Vector2(0.115, -0.09),
    new THREE.Vector2(0.145, -0.02),
    new THREE.Vector2(0.148, 0.08),
    new THREE.Vector2(0.128, 0.14),
    new THREE.Vector2(0.138, 0.19),
    new THREE.Vector2(0.105, 0.28),
    new THREE.Vector2(0.068, 0.36),
    new THREE.Vector2(0.072, 0.56),
    new THREE.Vector2(0.048, 0.62),
    new THREE.Vector2(0.048, 1.05),
    new THREE.Vector2(0.001, 1.08),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  ensureUv1(geo);
  safeComputeTangents(geo);
  return geo;
}

export function createMechanisms(mats: PbrMaterialLibrary, state: SimState): MechanismsRig {
  const group = new THREE.Group();
  group.name = 'MechanismsRig';
  const ownedMaterials = new Set<THREE.Material>();

  // =========================================================================
  // 1. 4 ARTICULATED HOROLOGICAL BRONZE RIM HAMMERS (r_max <= 6.45 m!)
  // =========================================================================
  const corners: HammerCorner[] = ['NW', 'NE', 'SW', 'SE'];
  const hammerMeshes = {} as Record<HammerCorner, THREE.Group>;
  const hammerPivots = {} as Record<HammerCorner, THREE.Group>;
  const hammerWorldPoints = {} as Record<HammerCorner, THREE.Vector3>;
  const camHubs: Record<HammerCorner, THREE.Mesh> = {} as Record<HammerCorner, THREE.Mesh>;
  const hammerSprings: Record<HammerCorner, THREE.Mesh> = {} as Record<HammerCorner, THREE.Mesh>;

  const basePlateGeo = createChamferedBox(0.70, 0.085, 0.72, 0.014, 2);
  const cheekGeo = createChamferedBox(0.085, 0.64, 0.62, 0.012, 2);
  const tieRodGeo = createBeveledCylinder(0.028, 0.028, 0.62, 12, 0.005, 1);
  tieRodGeo.rotateZ(Math.PI * 0.5);
  const rivetGeo = createBeveledCylinder(0.022, 0.026, 0.026, 10, 0.005, 1);
  rivetGeo.rotateZ(Math.PI * 0.5);
  const camHubGeo = createCamHubGeometry(0.18, 0.24);
  const oilBeadRingGeo = createBeveledRing(0.11, 0.145, 0.024, 24, 0.006);
  oilBeadRingGeo.rotateZ(Math.PI * 0.5);
  const springGeo = createHelicalSpringGeometry(0.056, 0.34, 5.5, 0.011, 64);

  const armBeamGeo = createChamferedBox(0.12, 0.11, 0.86, 0.010, 2);
  const yokeGeo = createChamferedBox(0.28, 0.16, 0.22, 0.012, 2);
  const malletBodyGeo = createBeveledCylinder(0.145, 0.175, 0.32, 24, 0.018, 2);
  const malletStrapGeo = createBeveledRing(0.148, 0.168, 0.055, 24, 0.006);
  const malletFaceGeo = createBeveledCylinder(0.165, 0.180, 0.06, 24, 0.012, 2);

  for (const corner of corners) {
    const pos = HAMMER_POSITIONS[corner];
    const hGroup = new THREE.Group();
    hGroup.name = `RimHammer_${corner}`;
    // Seat solidly embedded into stone plinth plate (top y = 0.354 m, sink 0.008 m flush).
    hGroup.position.set(pos.x, 0.346, pos.z);
    // Orient local -Z straight inward toward basin center (0, 0, 0).
    hGroup.lookAt(0, 0.346, 0);
    // Note: lookAt points local +Z toward target! Rotate Y by PI so local -Z faces basin center.
    hGroup.rotateY(Math.PI);

    // Base plate centered cleanly over plinth plate so zero lip overhangs coping edge.
    const basePlate = new THREE.Mesh(basePlateGeo, mats.bronzeCast);
    basePlate.position.set(0, 0.038, 0.14);
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    hGroup.add(basePlate);

    // Twin chamfered cast-bronze housing cheeks + rivets.
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(cheekGeo, mats.bronzeCast);
      cheek.position.set(side * 0.23, 0.38, 0.14);
      cheek.castShadow = true;
      cheek.receiveShadow = true;
      hGroup.add(cheek);

      for (const rz of [-0.10, 0.34]) {
        for (const ry of [0.22, 0.56]) {
          const rivet = new THREE.Mesh(rivetGeo, mats.ironBuoy);
          rivet.position.set(side * 0.28, ry, rz);
          hGroup.add(rivet);
        }
      }
    }

    // Iron cross tie rods locking cheek plates.
    const rodLow = new THREE.Mesh(tieRodGeo, mats.ironBuoy);
    rodLow.position.set(0, 0.18, 0.38);
    rodLow.castShadow = true;
    hGroup.add(rodLow);

    const rodPivot = new THREE.Mesh(tieRodGeo, mats.ironBuoy);
    rodPivot.position.set(0, 0.52, 0.02);
    rodPivot.castShadow = true;
    hGroup.add(rodPivot);

    // Radial lathe-brushed bronze cam hub (anisotropy + safe tangents!).
    const camHub = new THREE.Mesh(camHubGeo, mats.bronzeBrushed);
    camHub.position.set(0, 0.34, 0.24);
    camHub.castShadow = true;
    camHub.receiveShadow = true;
    hGroup.add(camHub);
    camHubs[corner] = camHub;

    // Tiny gleaming oil bead ring flanking cam axle.
    for (const side of [-1, 1]) {
      const oilBead = new THREE.Mesh(oilBeadRingGeo, mats.oilReservoir);
      oilBead.position.set(side * 0.135, 0.34, 0.24);
      hGroup.add(oilBead);
    }

    // Helical tension spring anchoring lever tail down to base lug.
    const spring = new THREE.Mesh(springGeo, mats.ironBuoy);
    spring.position.set(0, 0.31, 0.40);
    spring.castShadow = true;
    hGroup.add(spring);
    hammerSprings[corner] = spring;

    // Pivoting iron-and-bronze striker arm (drops inward onto water rim!).
    const pivot = new THREE.Group();
    pivot.name = `RimHammerPivot_${corner}`;
    pivot.position.set(0, 0.52, 0.02);
    pivot.rotation.x = 0.42; // cocked resting angle above water cusp

    const arm = new THREE.Mesh(armBeamGeo, mats.ironBuoy);
    arm.position.set(0, 0.0, -0.22);
    arm.castShadow = true;
    arm.receiveShadow = true;
    pivot.add(arm);

    const yoke = new THREE.Mesh(yokeGeo, mats.bronzeCast);
    yoke.position.set(0, 0.0, -0.60);
    yoke.castShadow = true;
    pivot.add(yoke);

    const mallet = new THREE.Mesh(malletBodyGeo, mats.bronzeCast);
    mallet.position.set(0, -0.06, -0.66);
    mallet.castShadow = true;
    mallet.receiveShadow = true;
    pivot.add(mallet);

    const strap = new THREE.Mesh(malletStrapGeo, mats.ironBuoy);
    strap.position.set(0, -0.02, -0.66);
    pivot.add(strap);

    const strikeFace = new THREE.Mesh(malletFaceGeo, mats.bellStrikeRim);
    strikeFace.position.set(0, -0.23, -0.66);
    strikeFace.castShadow = true;
    pivot.add(strikeFace);

    hGroup.add(pivot);
    group.add(hGroup);

    hammerMeshes[corner] = hGroup;
    hammerPivots[corner] = pivot;
    hammerWorldPoints[corner] = new THREE.Vector3(pos.x, 0.55, pos.z);
  }

  // =========================================================================
  // 2. 6 CHAIN-MOUNTED SWINGING BRONZE CATHEDRAL BELLS (y_bell_top <= 4.65 m!)
  // =========================================================================
  const bellAnchors: THREE.Group[] = [];
  const bellPivots: THREE.Group[] = [];
  const bellClappers: THREE.Group[] = [];
  const bellGlowMats: THREE.MeshBasicMaterial[] = [];
  const bellStrikeLocalY: number[] = [];

  const maxAllowedTopY = WORLD_CONSTANTS.BELL_MAX_TOP_Y; // 4.65 m
  const chainLinkGeo = new THREE.TorusGeometry(0.055, 0.015, 8, 16);
  ensureUv1(chainLinkGeo);

  const postGeoCache = new Map<string, THREE.BufferGeometry>();
  const getPostGeo = (h: number): THREE.BufferGeometry => {
    const key = h.toFixed(3);
    const cached = postGeoCache.get(key);
    if (cached) return cached;
    const g = createBeveledCylinder(0.09, 0.125, h, 16, 0.016, 2);
    postGeoCache.set(key, g);
    return g;
  };

  const crossBeamGeo = createChamferedBox(1.56, 0.16, 0.22, 0.018, 2);
  const bracketGeo = createChamferedBox(0.24, 0.22, 0.28, 0.014, 2);
  const finialGeo = createBeveledCylinder(0.025, 0.09, 0.11, 12, 0.010, 2);
  const clapperRodGeo = createBeveledCylinder(0.018, 0.018, 0.48, 8, 0.003, 1);
  const clapperBallGeo = new THREE.SphereGeometry(0.075, 14, 10);
  ensureUv1(clapperBallGeo);

  for (let i = 0; i < state.bells.length; i++) {
    const bell = state.bells[i];
    if (!bell) continue;

    // Strictly cap yoke crossbar + finial top below WORLD_CONSTANTS.BELL_MAX_TOP_Y (4.65 m)!
    const finialTopOffset = 0.16;
    const mountY = Math.min(bell.y, maxAllowedTopY - finialTopOffset);
    const safeRopeLen = Math.max(0.45, Math.min(bell.ropeLength, mountY - 1.15));
    const bellRadius = Math.max(0.32, bell.radius);
    const bellHeight = bellRadius * 1.18;

    const anchor = new THREE.Group();
    anchor.name = `BellAnchor_${i}_${bell.degree}`;
    anchor.position.set(bell.x, 0, bell.z);
    // Orient local -Z straight toward basin center (0, 0, 0) so swinging pitch faces center!
    anchor.lookAt(0, 0, 0);
    anchor.rotateY(Math.PI);

    // Gantry frame: flanking timber/bronze posts seated slightly outward (+Z) on coping stone.
    const postBaseY = 0.30;
    const postH = Math.max(1.2, mountY - postBaseY);
    const postGeo = getPostGeo(postH);
    const postFootGeo = createBeveledCylinder(0.18, 0.22, 0.16, 12, 0.018, 2);
    const postZ = 0.26;

    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, mats.brazierMetal);
      post.position.set(side * 0.66, postBaseY + postH * 0.5, postZ);
      post.castShadow = true;
      post.receiveShadow = true;
      anchor.add(post);

      const foot = new THREE.Mesh(postFootGeo, mats.bronzeCast);
      foot.position.set(side * 0.66, postBaseY + 0.06, postZ);
      foot.castShadow = true;
      foot.receiveShadow = true;
      anchor.add(foot);

      // Horizontal cantilevered support arm carrying crossbar inward to bell pivot z = 0.
      const cantGeo = createChamferedBox(0.16, 0.14, 0.44, 0.014, 2);
      const cant = new THREE.Mesh(cantGeo, mats.bronzeCast);
      cant.position.set(side * 0.66, mountY - 0.02, postZ * 0.45);
      cant.castShadow = true;
      anchor.add(cant);

      // Decorative finial strictly clamped inside <= 4.65 m ceiling!
      const finial = new THREE.Mesh(finialGeo, mats.bronzeCast);
      finial.position.set(side * 0.66, mountY + 0.085, postZ);
      finial.castShadow = true;
      anchor.add(finial);
    }

    // Horizontal bronze/iron crossbar beam at mountY.
    const crossBeam = new THREE.Mesh(crossBeamGeo, mats.bronzeCast);
    crossBeam.position.set(0, mountY - 0.01, 0);
    crossBeam.castShadow = true;
    crossBeam.receiveShadow = true;
    anchor.add(crossBeam);

    // Center suspension yoke bracket.
    const bracket = new THREE.Mesh(bracketGeo, mats.ironBuoy);
    bracket.position.set(0, mountY - 0.05, 0);
    bracket.castShadow = true;
    anchor.add(bracket);

    // Swinging bell pendulum pivot.
    const pivot = new THREE.Group();
    pivot.name = `BellPivot_${i}`;
    pivot.position.set(0, mountY - 0.08, 0);

    // Alternating interlocking iron chain links.
    const linkStep = 0.082;
    const linkCount = Math.max(2, Math.floor(safeRopeLen / linkStep));
    for (let l = 0; l < linkCount; l++) {
      const link = new THREE.Mesh(chainLinkGeo, mats.ironBuoy);
      link.position.y = -0.05 - l * linkStep;
      link.rotation.y = (l % 2) * (Math.PI * 0.5);
      link.castShadow = true;
      pivot.add(link);
    }

    // Bell assembly attached at bottom of chain.
    const bellTopY = -0.05 - linkCount * linkStep + 0.02;
    const bellBodyGroup = new THREE.Group();
    bellBodyGroup.position.y = bellTopY;

    const bellGeo = createCathedralBellGeometry(bellRadius, bellHeight);
    const bellMesh = new THREE.Mesh(bellGeo, mats.bellBronze);
    bellMesh.castShadow = true;
    bellMesh.receiveShadow = true;
    bellBodyGroup.add(bellMesh);

    const bandGeo = createBellStrikeBandGeometry(bellRadius, bellHeight);
    const bandMesh = new THREE.Mesh(bandGeo, mats.bellStrikeRim);
    bandMesh.castShadow = true;
    bandMesh.receiveShadow = true;
    bellBodyGroup.add(bandMesh);

    // Crown cannon loop cap tying chain to bell head.
    const cannon = new THREE.Mesh(createBeveledCylinder(bellRadius * 0.22, bellRadius * 0.28, 0.14, 16, 0.014, 2), mats.bronzeCast);
    cannon.position.y = 0.04;
    cannon.castShadow = true;
    bellBodyGroup.add(cannon);

    // Internal swinging iron clapper.
    const clapperGroup = new THREE.Group();
    clapperGroup.position.y = -bellHeight * 0.22;
    const cRod = new THREE.Mesh(clapperRodGeo, mats.ironBuoy);
    cRod.scale.y = bellHeight / 0.62;
    cRod.position.y = -bellHeight * 0.36;
    clapperGroup.add(cRod);
    const cBall = new THREE.Mesh(clapperBallGeo, mats.ironBuoy);
    cBall.scale.setScalar(bellRadius / 0.44);
    cBall.position.y = -bellHeight * 0.72;
    clapperGroup.add(cBall);
    bellBodyGroup.add(clapperGroup);
    bellClappers.push(clapperGroup);

    // Diegetic amber rim glow ring for nextInTriad telegraph & hitFlash (private material!).
    const glowGeo = createBeveledRing(bellRadius * 0.90, bellRadius * 1.03, 0.042, 36, 0.008);
    const glowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.4, 0.78, 0.22),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    ownedMaterials.add(glowMat);
    bellGlowMats.push(glowMat);

    const glowRing = new THREE.Mesh(glowGeo, glowMat);
    glowRing.position.y = -bellHeight * 0.96;
    bellBodyGroup.add(glowRing);

    pivot.add(bellBodyGroup);
    anchor.add(pivot);
    group.add(anchor);

    bellAnchors.push(anchor);
    bellPivots.push(pivot);
    bellStrikeLocalY.push(bellTopY - bellHeight * 0.94);
  }

  // =========================================================================
  // 3. BRASS STYLUS ARM + GILDED OIL RESERVOIR RING + LIFT FOOTPRINT
  // =========================================================================
  const stylusGroup = new THREE.Group();
  stylusGroup.name = 'BrassStylusRig';

  const stylusBodyGeo = createStylusBodyGeometry();
  const stylusBody = new THREE.Mesh(stylusBodyGeo, mats.bronzeBrushed);
  stylusBody.castShadow = true;
  stylusBody.receiveShadow = true;
  stylusGroup.add(stylusBody);

  const stylusCollarGeo = createBeveledRing(0.125, 0.175, 0.055, 28, 0.010);
  const stylusCollar = new THREE.Mesh(stylusCollarGeo, mats.bronzeCast);
  stylusCollar.position.y = 0.22;
  stylusCollar.castShadow = true;
  stylusGroup.add(stylusCollar);

  // Private cloned oil reservoir material so charge glow never mutates shared library mat.
  const privateOilMat = mats.oilReservoir.clone();
  ownedMaterials.add(privateOilMat);

  const oilRingGeo = createBeveledRing(0.155, 0.225, 0.072, 32, 0.014);
  const stylusOilRing = new THREE.Mesh(oilRingGeo, privateOilMat);
  stylusOilRing.name = 'StylusOilReservoirRing';
  stylusOilRing.position.y = 0.09;
  stylusOilRing.castShadow = true;
  stylusOilRing.receiveShadow = true;
  stylusGroup.add(stylusOilRing);

  // Subtle brass optical water-shadow footprint ring (follows X/Z on y = 0.018 m).
  const footprintMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.88, 0.68, 0.34),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  ownedMaterials.add(footprintMat);
  const footprintGeo = createBeveledRing(0.90, 1.00, 0.012, 48, 0.004);
  const footprintMesh = new THREE.Mesh(footprintGeo, footprintMat);
  footprintMesh.name = 'StylusFootprintRing';
  footprintMesh.position.y = 0.018;
  group.add(footprintMesh);
  group.add(stylusGroup);

  // =========================================================================
  // 4. SOUTHERN 3-SEAL SANCTUARY BRAZIER (WORLD_CONSTANTS.BRAZIER_POS)
  // =========================================================================
  const brazierGroup = new THREE.Group();
  brazierGroup.name = 'SanctuaryBrazier';
  brazierGroup.position.set(
    WORLD_CONSTANTS.BRAZIER_POS.x,
    0.22, // seated directly on travertine plinth top!
    WORLD_CONSTANTS.BRAZIER_POS.z,
  );

  const bFootGeo = createBeveledCylinder(0.46, 0.56, 0.14, 18, 0.020, 2);
  const bFoot = new THREE.Mesh(bFootGeo, mats.brazierMetal);
  bFoot.position.y = 0.07;
  bFoot.castShadow = true;
  bFoot.receiveShadow = true;
  brazierGroup.add(bFoot);

  const bStemGeo = createBeveledCylinder(0.26, 0.38, 0.34, 16, 0.018, 2);
  const bStem = new THREE.Mesh(bStemGeo, mats.brazierMetal);
  bStem.position.y = 0.30;
  bStem.castShadow = true;
  bStem.receiveShadow = true;
  brazierGroup.add(bStem);

  const bBowlGeo = createBeveledCylinder(0.54, 0.28, 0.38, 24, 0.020, 2);
  const bBowl = new THREE.Mesh(bBowlGeo, mats.brazierMetal);
  bBowl.position.y = 0.62;
  bBowl.castShadow = true;
  bBowl.receiveShadow = true;
  brazierGroup.add(bBowl);

  // 8 forged vertical basket ribs hugging cauldron exterior.
  const ribGeo = createChamferedBox(0.055, 0.38, 0.065, 0.010, 1);
  for (let r = 0; r < 8; r++) {
    const a = (r / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, mats.bronzeCast);
    rib.position.set(Math.sin(a) * 0.44, 0.61, Math.cos(a) * 0.44);
    rib.rotation.y = a;
    rib.rotation.x = -0.44;
    rib.castShadow = true;
    brazierGroup.add(rib);
  }

  const bRimGeo = createBeveledRing(0.47, 0.62, 0.09, 28, 0.016);
  const bRim = new THREE.Mesh(bRimGeo, mats.bronzeCast);
  bRim.position.y = 0.80;
  bRim.castShadow = true;
  bRim.receiveShadow = true;
  brazierGroup.add(bRim);

  // Glowing ember mound + sanctuary core flame.
  const bEmberGeo = createBeveledCylinder(0.42, 0.34, 0.14, 18, 0.032, 2);
  const bEmbers = new THREE.Mesh(bEmberGeo, mats.emberGlow);
  bEmbers.position.y = 0.76;
  brazierGroup.add(bEmbers);

  const sanctuaryFlameMat = createFlameMaterial();
  ownedMaterials.add(sanctuaryFlameMat);
  const sanctuaryFlameGeo = createFlameQuad(1.0, 1.3);
  const sanctuaryFlame = new THREE.Mesh(sanctuaryFlameGeo, sanctuaryFlameMat);
  sanctuaryFlame.position.y = 0.78;
  brazierGroup.add(sanctuaryFlame);

  const sanctuaryLight = new THREE.PointLight(0xff9a44, 9.5, 11.5, 2);
  sanctuaryLight.position.set(0, 1.38, 0);
  sanctuaryLight.castShadow = false;
  brazierGroup.add(sanctuaryLight);

  // 3 Toggleable Glowing Bronze Seal Diamonds positioned visibly across south-facing rim!
  const brazierSealMeshes: THREE.Mesh[] = [];
  const brazierSealMats: THREE.MeshStandardMaterial[] = [];
  const sealGeo = createSealDiamondGeometry(0.22, 0.30, 0.075);
  const sealOffsetsDeg = [-38, 0, 38];

  for (let s = 0; s < WORLD_CONSTANTS.MAX_SEALS; s++) {
    const sealMat = mats.bronzeBrushed.clone();
    sealMat.emissive = new THREE.Color(0xff9c3a);
    sealMat.emissiveIntensity = 1.25;
    ownedMaterials.add(sealMat);
    brazierSealMats.push(sealMat);

    const seal = new THREE.Mesh(sealGeo, sealMat);
    seal.name = `BrazierSeal_${s}`;
    const ang = THREE.MathUtils.degToRad(sealOffsetsDeg[s] ?? 0);
    seal.position.set(Math.sin(ang) * 0.66, 0.86, Math.cos(ang) * 0.66);
    seal.rotation.set(-0.32, ang, 0);
    seal.castShadow = true;
    brazierGroup.add(seal);
    brazierSealMeshes.push(seal);
  }
  group.add(brazierGroup);

  // Compute initial hammer strike world anchor points cleanly.
  const scratchV = new THREE.Vector3();
  group.updateMatrixWorld(true);
  for (const corner of corners) {
    const pivot = hammerPivots[corner];
    scratchV.set(0, -0.23, -0.66);
    pivot.localToWorld(scratchV);
    hammerWorldPoints[corner].copy(scratchV);
  }

  return {
    group,
    hammerMeshes,
    hammerPivots,
    bellAnchors,
    bellPivots,
    stylusGroup,
    stylusOilRing,
    brazierGroup,
    brazierSealMeshes,
    hammerWorldPoints,

    updateFromSim(simState: SimState, time: number, _dt: number): void {
      // 1. Update 4 Rim Hammers (cam rotation, arm strike pivot, spring flex).
      for (const corner of corners) {
        const hs = simState.hammers[corner];
        const pivot = hammerPivots[corner];
        const cam = camHubs[corner];
        const spring = hammerSprings[corner];

        // Ease strikeAnim 1->0 from dramatic downward impact onto cocked rest pose.
        const strikeEase = hs.strikeAnim * hs.strikeAnim;
        // Follow-through: the arm overshoots its cocked rest pose and settles
        const settle = Math.sin((1 - hs.strikeAnim) * Math.PI * 3) * hs.strikeAnim * 0.14;
        pivot.rotation.x = THREE.MathUtils.lerp(0.42, -0.50, strikeEase) + settle;
        cam.rotation.x = hs.camAngle;
        spring.scale.y = THREE.MathUtils.lerp(1.0, 1.38, strikeEase);

        scratchV.set(0, -0.23, -0.66);
        pivot.localToWorld(scratchV);
        hammerWorldPoints[corner].copy(scratchV);
      }

      // 2. Update 6 Swinging Cathedral Bells + amber triad telegraph & hit flash.
      for (let i = 0; i < simState.bells.length; i++) {
        const bs = simState.bells[i];
        const pivot = bellPivots[i];
        const clapper = bellClappers[i];
        const glowMat = bellGlowMats[i];
        if (!bs || !pivot) continue;

        const sympathetic = bs.nextInTriad ? Math.sin(time * 2.4 + bs.sympatheticPhase) * 0.055 : 0;
        pivot.rotation.x = bs.angle + sympathetic;

        if (clapper) {
          // Clapper lags slightly behind bell swing for convincing inertia.
          clapper.rotation.x = -bs.angVel * 0.08 - sympathetic * 0.4;
        }

        if (glowMat) {
          const pulse = bs.nextInTriad ? 0.36 + 0.24 * Math.sin(time * 4.2 + i * 0.7) : 0;
          const hit = Math.min(1.0, bs.hitFlash * 1.1);
          glowMat.opacity = Math.min(0.95, Math.max(pulse, hit));
          glowMat.color.setRGB(
            1.35 + hit * 0.45,
            0.76 + hit * 0.48,
            0.22 + hit * 0.35,
          );
        }
      }

      // 3. Update Brass Stylus Arm & Gilded Oil Reservoir Glow.
      const liftY = simState.stylusLift * 0.62;
      stylusGroup.position.set(simState.stylusX, liftY, simState.stylusZ);
      // Slight velocity banking tilt gives organic fluid feel.
      stylusGroup.rotation.z = THREE.MathUtils.clamp(-simState.stylusVx * 0.035, -0.18, 0.18);
      stylusGroup.rotation.x = THREE.MathUtils.clamp(simState.stylusVz * 0.035, -0.18, 0.18);

      const charge = THREE.MathUtils.clamp(simState.overdriveCharge, 0, 1);
      const activeBoost = simState.overdriveActive ? 1.0 : 0.0;
      privateOilMat.emissive.setRGB(
        0.95 * (0.25 + 0.75 * activeBoost),
        0.66 + 0.22 * activeBoost,
        0.18 + 0.32 * activeBoost,
      );
      privateOilMat.emissiveIntensity =
        charge * 0.85 + activeBoost * (0.95 + 0.25 * Math.sin(time * 10.0));
      stylusOilRing.rotation.y = time * (0.35 + activeBoost * 2.2);

      // Update projected brass footprint ring below stylus.
      footprintMesh.position.set(simState.stylusX, 0.018, simState.stylusZ);
      const fpScale = Math.max(0.28, simState.stylusFootprintRadius);
      footprintMesh.scale.set(fpScale, 1, fpScale);
      footprintMat.opacity = Math.min(0.55, simState.stylusLift * 0.52);

      // 4. Update Southern 3-Seal Sanctuary Brazier.
      const hitFlash = simState.brazierHitFlash;
      const flicker = 0.88 + 0.12 * Math.sin(time * 8.1) + 0.06 * Math.cos(time * 15.3);
      sanctuaryFlame.scale.set(
        0.94 + 0.12 * flicker + hitFlash * 0.35,
        0.88 + 0.25 * flicker + hitFlash * 0.65,
        0.94 + 0.12 * flicker + hitFlash * 0.35,
      );
      sanctuaryFlameMat.uniforms.uTime!.value = time;
      sanctuaryLight.intensity = (simState.mood === 'twilight' ? 14.5 : 6.5) * flicker + hitFlash * 10.0;

      for (let s = 0; s < brazierSealMeshes.length; s++) {
        const seal = brazierSealMeshes[s];
        const sMat = brazierSealMats[s];
        if (!seal || !sMat) continue;
        const intact = s < simState.seals;
        if (intact) {
          seal.visible = true;
          const hover = Math.sin(time * 2.3 + s * 1.4) * 0.025;
          seal.position.y = 0.86 + hover;
          sMat.emissive.setRGB(1.0, 0.62, 0.22);
          sMat.emissiveIntensity = 0.95 + 0.22 * Math.sin(time * 3.1 + s) + hitFlash * 0.8;
        } else {
          seal.visible = true;
          seal.position.y = 0.72;
          sMat.emissive.setRGB(0.08, 0.04, 0.02);
          sMat.emissiveIntensity = 0.05;
        }
      }
    },

    getBellStrikeWorldPos(index: number, out: THREE.Vector3): THREE.Vector3 {
      const pivot = bellPivots[index];
      const localY = bellStrikeLocalY[index];
      if (!pivot || localY === undefined) {
        return out.set(0, 2.0, -5.0);
      }
      out.set(0, localY, -0.15);
      pivot.localToWorld(out);
      return out;
    },

    dispose(): void {
      disposeHierarchy(group, ownedMaterials);
      postGeoCache.clear();
    },
  };
}
