/**
 * Monumental 12.0 m (R = 5.75 m) Pantheon Hydraulic Observatory architecture.
 * Strictly beveled masonry (Gate G1), uv1 on every aoMap mesh (Gate C5),
 * grounded plinths & shadow-gap reveals (Gate G3), deterministic jitter (Gate G4),
 * and an unobstructed southern camera sightline (zero south-side columns blocking -Z view).
 */

import * as THREE from 'three';
import type { ObservatoryRig, PbrMaterialLibrary } from '../contracts';
import { HAMMER_POSITIONS, WORLD_CONSTANTS, type HammerCorner, type MoodId } from '../sim/types';
import {
  createBeveledArcWall,
  createBeveledCylinder,
  createBeveledRing,
  createChamferedBox,
  disposeHierarchy,
  ensureUv1,
  scaleUv,
  seededRandom,
  setShadowFlags,
} from './helpers';
import { createFlameMaterial, createFlameQuad } from './flames';

/** Maps compass angle θ (0 = North -Z, +π/2 = East +X, π = South +Z) to XZ. */
function compassXZ(radius: number, thetaRad: number): { x: number; z: number } {
  return {
    x: Math.sin(thetaRad) * radius,
    z: -Math.cos(thetaRad) * radius,
  };
}

/**
 * Generates a custom fluted classical column shaft with subtle entasis,
 * 16 recessed chamfered flutes, and flat top/bottom collars for crisp light response.
 */
function createFlutedShaftGeometry(
  height: number,
  rBottom: number,
  rTop: number,
  fluteCount = 16,
  fluteDepth = 0.028,
  radialSegs = 64,
  heightSegs = 14,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    const y = v * height;
    // Subtle classical entasis bulge peaking ~1/3 up the shaft.
    const entasis = Math.sin(v * Math.PI) * 0.024;
    const baseR = THREE.MathUtils.lerp(rBottom, rTop, Math.pow(v, 1.05)) + entasis;
    // Fade flutes gently into smooth astragal collars at top and bottom ends.
    const endFade =
      THREE.MathUtils.smoothstep(v, 0.03, 0.11) *
      (1.0 - THREE.MathUtils.smoothstep(v, 0.89, 0.97));

    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const phi = u * Math.PI * 2;
      // Softly squared-off chamfered flute groove (never razor-sharp).
      const rawWave = Math.cos(phi * fluteCount);
      const fluteMask = Math.pow(Math.max(0, rawWave), 0.72);
      const r = baseR - fluteDepth * fluteMask * endFade;

      positions.push(Math.cos(phi) * r, y, Math.sin(phi) * r);
      uvs.push(u * 2.5, v * 2.2);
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

/**
 * Weathered, darker flagstones for the outer courtyard. Keeps the floor quieter than the basin
 * (figure-ground) and lays individual slabs out in rings so it no longer reads as a blank disc.
 */
function createCourtyardMaterial(base: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  const mat = base.clone();
  mat.name = 'antinode_courtyard_flagstone';
  mat.color.setRGB(0.50, 0.485, 0.47);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSlabXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlabXZ = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vSlabXZ;
        float slabHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float r = length(vSlabXZ);
          float ring = floor(r / 1.15);
          float slabs = floor((ring + 0.5) * 1.15 * 6.28318 / 1.9);
          float a = (atan(vSlabXZ.y, vSlabXZ.x) / 6.28318 + 0.5) * slabs + mod(ring, 2.0) * 0.5;
          float slab = mod(floor(a), slabs);
          vec2 edge = vec2(abs(fract(r / 1.15) - 0.5) * 1.15, abs(fract(a) - 0.5) * 6.28318 * r / slabs);
          vec2 halfSize = vec2(0.575, 3.14159 * r / slabs);
          float gap = min(halfSize.x - edge.x, halfSize.y - edge.y);
          float aa = max(length(fwidth(vSlabXZ)), 0.004);
          float joint = 1.0 - smoothstep(0.012, 0.022 + aa * 1.5, gap);
          joint *= min(1.0, 0.035 / aa); // fade out before it can alias
          float tone = 0.80 + 0.36 * slabHash(vec2(ring, slab));
          diffuseColor.rgb *= tone * mix(1.0, 0.42, joint);
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'antinode-courtyard';
  return mat;
}

export function createObservatory(mats: PbrMaterialLibrary): ObservatoryRig {
  const group = new THREE.Group();
  group.name = 'ObservatoryRig';
  const ownedMaterials = new Set<THREE.Material>();
  const rng = seededRandom(0x414e5449); // 'ANTI'

  const basinR = WORLD_CONSTANTS.BASIN_RADIUS; // 5.75 m
  const floorY = -0.65;
  const deckY = 0.12;

  // =========================================================================
  // 1. SUBMERGED SLATE BASIN FLOOR + BEVELED IVORY COMPASS INLAYS
  // =========================================================================
  const floorGeo = createBeveledCylinder(basinR + 0.32, basinR + 0.40, 0.28, 72, 0.025, 2);
  // Flat world-space texture coordinates: the lathe's own ones collapse in the slice where they
  // wrap around, which showed as a dark wedge running from the middle of the pool to the south rim
  const floorPos = floorGeo.attributes.position as THREE.BufferAttribute;
  const floorUv = floorGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < floorPos.count; i++) floorUv.setXY(i, floorPos.getX(i) * 0.19, floorPos.getZ(i) * 0.19);
  floorUv.needsUpdate = true;
  const waterFloorMesh = new THREE.Mesh(floorGeo, mats.slate);
  waterFloorMesh.name = 'BasinSlateFloor';
  waterFloorMesh.position.y = floorY - 0.14; // top face sits cleanly at y = -0.65 m
  waterFloorMesh.receiveShadow = true;
  waterFloorMesh.castShadow = false;
  group.add(waterFloorMesh);

  // Subtle recessed dark slate drainage collar ring around floor perimeter.
  const floorCollarGeo = createBeveledRing(basinR - 0.24, basinR + 0.18, 0.09, 72, 0.014);
  scaleUv(floorCollarGeo, 0.5, 0.5);
  const floorCollar = new THREE.Mesh(floorCollarGeo, mats.travertineWet);
  floorCollar.position.y = floorY + 0.03;
  floorCollar.receiveShadow = true;
  group.add(floorCollar);

  // Ivory / limestone geometric compass inlays seated flush at y = -0.646 m.
  const inlayGroup = new THREE.Group();
  inlayGroup.name = 'CompassInlays';
  inlayGroup.position.y = floorY + 0.008;

  const compassRadii: Array<[number, number]> = [
    [1.18, 1.30],
    [2.46, 2.58],
    [3.78, 3.90],
    [4.96, 5.14],
  ];
  for (const [rIn, rOut] of compassRadii) {
    const ringGeo = createBeveledRing(rIn, rOut, 0.018, 72, 0.005);
    const ring = new THREE.Mesh(ringGeo, mats.ivoryInlay);
    ring.receiveShadow = true;
    inlayGroup.add(ring);
  }

  // Central Pantheon sun-node rosette disc + bevelled bronze center plug.
  const rosetteGeo = createBeveledCylinder(0.46, 0.50, 0.024, 32, 0.007, 2);
  const rosette = new THREE.Mesh(rosetteGeo, mats.ivoryInlay);
  rosette.receiveShadow = true;
  inlayGroup.add(rosette);

  const centerPlugGeo = createBeveledCylinder(0.18, 0.22, 0.034, 24, 0.008, 2);
  const centerPlug = new THREE.Mesh(centerPlugGeo, mats.bronzeCast);
  centerPlug.position.y = 0.006;
  centerPlug.receiveShadow = true;
  inlayGroup.add(centerPlug);

  // 8 slender radial compass meridian bars (cardinals + intercardinals).
  const meridianGeo = createChamferedBox(0.068, 0.018, 4.46, 0.004, 1);
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(meridianGeo, mats.ivoryInlay);
    bar.rotation.y = (i * Math.PI) / 4;
    bar.receiveShadow = true;
    inlayGroup.add(bar);
  }

  // 72 degree tick inlays around outer compass ring (5° pitch, longer at 15° & 30°).
  const minorTickGeo = createChamferedBox(0.026, 0.016, 0.16, 0.003, 1);
  const midTickGeo = createChamferedBox(0.038, 0.018, 0.26, 0.004, 1);
  const majorTickGeo = createChamferedBox(0.062, 0.020, 0.42, 0.005, 1);
  for (let deg = 0; deg < 360; deg += 5) {
    const theta = THREE.MathUtils.degToRad(deg);
    const isMajor = deg % 90 === 0;
    const isMid = !isMajor && deg % 30 === 0;
    const tickGeo = isMajor ? majorTickGeo : isMid ? midTickGeo : minorTickGeo;
    const tickR = isMajor ? 4.72 : isMid ? 4.78 : 4.84;
    const tick = new THREE.Mesh(tickGeo, mats.ivoryInlay);
    const pos = compassXZ(tickR, theta);
    tick.position.set(pos.x, 0, pos.z);
    tick.rotation.y = -theta;
    tick.receiveShadow = true;
    inlayGroup.add(tick);
  }

  // 4 Quadrant Directional Cue Chevrons aligned to NW / NE / SW / SE rim hammers.
  const quadCorners: HammerCorner[] = ['NW', 'NE', 'SW', 'SE'];
  const chevronWingGeo = createChamferedBox(0.11, 0.022, 0.68, 0.006, 1);
  const quadDotGeo = createBeveledCylinder(0.11, 0.13, 0.026, 16, 0.006, 2);
  for (const corner of quadCorners) {
    const hp = HAMMER_POSITIONS[corner];
    const angle = Math.atan2(hp.x, -hp.z);
    const qGroup = new THREE.Group();
    const pos = compassXZ(4.32, angle);
    qGroup.position.set(pos.x, 0.003, pos.z);
    qGroup.rotation.y = -angle;

    const wingL = new THREE.Mesh(chevronWingGeo, mats.ivoryInlay);
    wingL.position.set(-0.22, 0, 0.04);
    wingL.rotation.y = 0.56;
    wingL.receiveShadow = true;
    qGroup.add(wingL);

    const wingR = new THREE.Mesh(chevronWingGeo, mats.ivoryInlay);
    wingR.position.set(0.22, 0, 0.04);
    wingR.rotation.y = -0.56;
    wingR.receiveShadow = true;
    qGroup.add(wingR);

    const dot = new THREE.Mesh(quadDotGeo, mats.bronzeCast);
    dot.position.set(0, 0.004, 0.14);
    dot.receiveShadow = true;
    qGroup.add(dot);

    inlayGroup.add(qGroup);
  }
  group.add(inlayGroup);

  // =========================================================================
  // 2. MULTI-STEPPED WET-TO-DRY TRAVERTINE BASIN RIM + COURTYARD APRON
  // =========================================================================
  // Outer dry Pantheon courtyard flagstone deck (crisp metric UVs extending past R = 24 m).
  const apronGeo = createBeveledRing(basinR + 0.55, 24.5, 0.44, 72, 0.028);
  scaleUv(apronGeo, 1.85, 1.85);
  const courtyardMat = createCourtyardMaterial(mats.travertineDry);
  ownedMaterials.add(courtyardMat);
  const apron = new THREE.Mesh(apronGeo, courtyardMat);
  apron.position.y = deckY - 0.22; // top face at y = 0.12 m
  apron.receiveShadow = true;
  group.add(apron);

  // Concentric sunken dark slate architectural paving bands breaking up courtyard expanse.
  const pavingBands: Array<[number, number]> = [
    [7.28, 7.46],
    [10.25, 10.48],
    [13.45, 13.72],
  ];
  for (const [rIn, rOut] of pavingBands) {
    const bandGeo = createBeveledRing(rIn, rOut, 0.036, 72, 0.008);
    scaleUv(bandGeo, 1.2, 1.2);
    const band = new THREE.Mesh(bandGeo, mats.slate);
    band.position.y = deckY + 0.006;
    band.receiveShadow = true;
    group.add(band);
  }

  // Radial flagstone joints dividing the outer colonnade terrace into authentic ashlar wedges.
  const jointBarGeo = createChamferedBox(0.085, 0.024, 15.0, 0.005, 1);
  for (let i = 0; i < 12; i++) {
    const theta = (i / 12) * Math.PI * 2;
    const jp = compassXZ(14.6, theta);
    const jBar = new THREE.Mesh(jointBarGeo, mats.slate);
    jBar.position.set(jp.x, deckY + 0.003, jp.z);
    jBar.rotation.y = -theta;
    jBar.receiveShadow = true;
    group.add(jBar);
  }

  // Submerged inner vertical wet basin liner wall (r = 5.75..6.18 m, y = -0.68..0.06 m).
  const wetWallGeo = createBeveledRing(basinR, basinR + 0.46, 0.78, 72, 0.022);
  scaleUv(wetWallGeo, 0.55, 0.55);
  const wetWall = new THREE.Mesh(wetWallGeo, mats.travertineWet);
  wetWall.position.y = -0.32;
  wetWall.receiveShadow = true;
  wetWall.castShadow = true;
  group.add(wetWall);

  // Recessed shadow-gap mortar reveal bed underneath upper coping blocks (Gate G3!).
  const revealBedGeo = createBeveledRing(basinR + 0.22, basinR + 1.28, 0.18, 72, 0.014);
  const revealBed = new THREE.Mesh(revealBedGeo, mats.slate);
  revealBed.position.y = 0.16;
  revealBed.receiveShadow = true;
  group.add(revealBed);

  // Lower tide-line wet travertine splash coping blocks (32 blocks, deterministic jitter).
  const wetCopingCount = 32;
  const wetArc = (Math.PI * 2) / wetCopingCount;
  const wetBlockGeo = createBeveledArcWall(
    basinR - 0.04,
    basinR + 0.48,
    0.18,
    -wetArc * 0.482,
    wetArc * 0.964,
    4,
    0.018,
  );
  scaleUv(wetBlockGeo, 0.65, 0.65);

  const wetRimGroup = new THREE.Group();
  wetRimGroup.name = 'WetCopingRim';
  for (let i = 0; i < wetCopingCount; i++) {
    const theta = (i + 0.5) * wetArc;
    const block = new THREE.Mesh(wetBlockGeo, mats.travertineWet);
    // Leave crisp 14 mm mortar gaps + seeded stone installation entropy (Gate G4).
    const dy = (rng() - 0.5) * 0.012;
    const dr = (rng() - 0.5) * 0.012;
    const yawJitter = (rng() - 0.5) * 0.014;
    block.rotation.y = Math.PI * 0.5 - theta + yawJitter;
    block.position.set(
      Math.sin(theta) * dr,
      0.11 + dy,
      -Math.cos(theta) * dr,
    );
    block.castShadow = true;
    block.receiveShadow = true;
    wetRimGroup.add(block);
  }
  group.add(wetRimGroup);

  // Upper dry travertine coping stones (36 blocks, 18–26 mm bevels, seeded jitter).
  const dryCopingCount = 36;
  const dryArc = (Math.PI * 2) / dryCopingCount;
  const dryBlockGeo = createBeveledArcWall(
    basinR + 0.34,
    basinR + 1.32,
    0.20,
    -dryArc * 0.484,
    dryArc * 0.968,
    4,
    0.024,
  );
  scaleUv(dryBlockGeo, 0.55, 0.55);

  const dryRimGroup = new THREE.Group();
  dryRimGroup.name = 'DryCopingRim';
  for (let i = 0; i < dryCopingCount; i++) {
    const theta = (i + 0.5) * dryArc;
    const block = new THREE.Mesh(dryBlockGeo, mats.travertineDry);
    const dy = (rng() - 0.5) * 0.016;
    const dr = (rng() - 0.5) * 0.014;
    const yawJitter = (rng() - 0.5) * 0.012;
    block.rotation.y = Math.PI * 0.5 - theta + yawJitter;
    block.position.set(
      Math.sin(theta) * dr,
      0.24 + dy, // top sits around y = 0.34 m
      -Math.cos(theta) * dr,
    );
    block.castShadow = true;
    block.receiveShadow = true;
    dryRimGroup.add(block);
  }
  group.add(dryRimGroup);

  // Reinforced NW / NE / SW / SE rim-hammer stone plinth pads + bronze threshold plates.
  const seatStoneGeo = createChamferedBox(1.18, 0.14, 1.05, 0.022, 2);
  const seatPlateGeo = createChamferedBox(0.92, 0.028, 0.82, 0.006, 2);
  for (const corner of quadCorners) {
    const hp = HAMMER_POSITIONS[corner];
    const angle = Math.atan2(hp.x, -hp.z);
    const padPos = compassXZ(basinR + 0.32, angle);
    const padGroup = new THREE.Group();
    padGroup.position.set(padPos.x, 0.27, padPos.z);
    padGroup.rotation.y = -angle;

    const stone = new THREE.Mesh(seatStoneGeo, mats.travertineDry);
    stone.castShadow = true;
    stone.receiveShadow = true;
    padGroup.add(stone);

    const plate = new THREE.Mesh(seatPlateGeo, mats.bronzeCast);
    plate.position.y = 0.072;
    plate.castShadow = true;
    plate.receiveShadow = true;
    padGroup.add(plate);

    group.add(padGroup);
  }

  // Southern recess plinth apron framing the Sanctuary Brazier (z = 5.35 m).
  const brazierRecess = new THREE.Group();
  brazierRecess.name = 'SanctuaryBrazierRecess';
  const brazierPlinthGeo = createBeveledCylinder(0.88, 1.02, 0.90, 24, 0.026, 2);
  const brazierPlinth = new THREE.Mesh(brazierPlinthGeo, mats.travertineWet);
  brazierPlinth.position.set(
    WORLD_CONSTANTS.BRAZIER_POS.x,
    -0.23, // rises cleanly from submerged floor to y = +0.22 m
    WORLD_CONSTANTS.BRAZIER_POS.z,
  );
  brazierPlinth.castShadow = true;
  brazierPlinth.receiveShadow = true;
  brazierRecess.add(brazierPlinth);

  const brazierCollarGeo = createBeveledRing(0.68, 0.92, 0.06, 28, 0.012);
  const brazierCollar = new THREE.Mesh(brazierCollarGeo, mats.bronzeCast);
  brazierCollar.position.set(
    WORLD_CONSTANTS.BRAZIER_POS.x,
    0.20,
    WORLD_CONSTANTS.BRAZIER_POS.z,
  );
  brazierCollar.castShadow = true;
  brazierCollar.receiveShadow = true;
  brazierRecess.add(brazierCollar);

  // Subtle low flanking southern curb wing stones (low height y ≤ 0.56 m, zero sightline block).
  const southWingGeo = createChamferedBox(1.12, 0.24, 0.44, 0.024, 2);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(southWingGeo, mats.travertineDry);
    wing.position.set(side * 1.48, 0.34, 5.72);
    wing.rotation.y = side * -0.26;
    wing.castShadow = true;
    wing.receiveShadow = true;
    brazierRecess.add(wing);
  }
  group.add(brazierRecess);

  // =========================================================================
  // 3. 16 MONUMENTAL FLUTED COLONNADE COLUMNS + ENTABLATURE + OCULUS RIBS
  //    (244° Northern/Flanking Horseshoe — Southern Camera Sightline Wide Open!)
  // =========================================================================
  const colonnadeGroup = new THREE.Group();
  colonnadeGroup.name = 'PantheonColonnade';

  const colCount = 16;
  const colR = 8.65;
  const colHalfArc = THREE.MathUtils.degToRad(122); // leaves ±58° open on South (+Z)

  const plinthBaseGeo = createChamferedBox(0.96, 0.28, 0.96, 0.028, 2);
  const plinthTorusGeo = createBeveledCylinder(0.41, 0.46, 0.20, 24, 0.024, 2);
  const shaftGeo = createFlutedShaftGeometry(4.15, 0.36, 0.30, 16, 0.026, 48, 12);
  const neckRingGeo = createBeveledCylinder(0.35, 0.31, 0.14, 24, 0.018, 2);
  const abacusGeo = createChamferedBox(0.92, 0.24, 0.92, 0.026, 2);
  const capitalEchinusGeo = createBeveledCylinder(0.44, 0.32, 0.22, 24, 0.024, 2);

  for (let i = 0; i < colCount; i++) {
    const t = i / (colCount - 1);
    const theta = THREE.MathUtils.lerp(-colHalfArc, colHalfArc, t);
    const pos = compassXZ(colR, theta);

    const col = new THREE.Group();
    const jitterR = (rng() - 0.5) * 0.025;
    const jitterYaw = (rng() - 0.5) * 0.055;
    const jitterTilt = (rng() - 0.5) * 0.006;
    col.position.set(
      pos.x + Math.sin(theta) * jitterR,
      deckY - 0.004,
      pos.z - Math.cos(theta) * jitterR,
    );
    col.rotation.y = -theta + jitterYaw;
    col.rotation.z = jitterTilt;

    const plinth = new THREE.Mesh(plinthBaseGeo, mats.travertineDry);
    plinth.position.y = 0.14;
    col.add(plinth);

    const torus = new THREE.Mesh(plinthTorusGeo, mats.travertineDry);
    torus.position.y = 0.38;
    col.add(torus);

    const shaft = new THREE.Mesh(shaftGeo, mats.travertineDry);
    shaft.position.y = 0.48;
    col.add(shaft);

    const neck = new THREE.Mesh(neckRingGeo, mats.travertineDry);
    neck.position.y = 4.68;
    col.add(neck);

    const echinus = new THREE.Mesh(capitalEchinusGeo, mats.travertineDry);
    echinus.position.y = 4.86;
    col.add(echinus);

    const abacus = new THREE.Mesh(abacusGeo, mats.travertineDry);
    abacus.position.y = 5.08;
    col.add(abacus);

    setShadowFlags(col, true, true);
    colonnadeGroup.add(col);
  }

  // Curved monumental entablature ring spanning the 244° colonnade top (y = 5.20..5.86 m).
  const entStart = Math.PI * 0.5 - colHalfArc - 0.06;
  const entArc = colHalfArc * 2 + 0.12;
  const architraveGeo = createBeveledArcWall(colR - 0.48, colR + 0.48, 0.34, entStart, entArc, 48, 0.028);
  const corniceGeo = createBeveledArcWall(colR - 0.62, colR + 0.58, 0.30, entStart, entArc, 48, 0.030);
  const friezeGeo = createBeveledArcWall(colR - 0.42, colR + 0.42, 0.24, entStart, entArc, 48, 0.018);

  const architrave = new THREE.Mesh(architraveGeo, mats.travertineDry);
  architrave.position.y = 5.36;
  architrave.castShadow = true;
  architrave.receiveShadow = true;
  colonnadeGroup.add(architrave);

  const frieze = new THREE.Mesh(friezeGeo, mats.slate);
  frieze.position.y = 5.62;
  frieze.castShadow = true;
  frieze.receiveShadow = true;
  colonnadeGroup.add(frieze);

  const cornice = new THREE.Mesh(corniceGeo, mats.travertineDry);
  cornice.position.y = 5.86;
  cornice.castShadow = true;
  cornice.receiveShadow = true;
  colonnadeGroup.add(cornice);

  // Solid sculpted travertine terminal capstones sealing both foreground ends of the colonnade arch.
  const endArchitraveCapGeo = createChamferedBox(1.06, 0.36, 0.24, 0.024, 2);
  const endFriezeCapGeo = createChamferedBox(0.96, 0.26, 0.24, 0.020, 2);
  const endCorniceCapGeo = createChamferedBox(1.26, 0.32, 0.28, 0.028, 2);
  for (const side of [-1, 1]) {
    const thetaEnd = side * (colHalfArc + 0.06);
    const ep = compassXZ(colR, thetaEnd);
    const capGroup = new THREE.Group();
    capGroup.position.set(ep.x, 0, ep.z);
    capGroup.rotation.y = Math.PI * 0.5 - thetaEnd;

    const ac = new THREE.Mesh(endArchitraveCapGeo, mats.travertineDry);
    ac.position.set(0, 5.36, 0);
    ac.castShadow = true;
    ac.receiveShadow = true;
    capGroup.add(ac);

    const fc = new THREE.Mesh(endFriezeCapGeo, mats.travertineDry);
    fc.position.set(0, 5.62, 0);
    fc.castShadow = true;
    fc.receiveShadow = true;
    capGroup.add(fc);

    const cc = new THREE.Mesh(endCorniceCapGeo, mats.travertineDry);
    cc.position.set(0, 5.86, 0);
    cc.castShadow = true;
    cc.receiveShadow = true;
    capGroup.add(cc);

    colonnadeGroup.add(capGroup);
  }

  // Coffered open-sky oculus dome arch ribs curving gracefully above the colonnade.
  const ribGeo = createChamferedBox(0.46, 2.35, 0.72, 0.032, 2);
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const theta = THREE.MathUtils.lerp(-colHalfArc * 0.88, colHalfArc * 0.88, t);
    const p = compassXZ(colR - 0.34, theta);
    const rib = new THREE.Mesh(ribGeo, mats.travertineDry);
    rib.position.set(p.x, 6.92, p.z);
    rib.rotation.y = -theta;
    rib.rotation.x = 0.48; // leans gracefully inward framing the open sky oculus!
    rib.castShadow = true;
    rib.receiveShadow = true;
    colonnadeGroup.add(rib);
  }

  // Upper oculus halo collar ring segments (open sky, angled high above northern rim).
  const oculusRimGeo = createBeveledArcWall(colR - 1.38, colR - 0.62, 0.34, entStart + 0.14, entArc - 0.28, 40, 0.028);
  const oculusRim = new THREE.Mesh(oculusRimGeo, mats.travertineDry);
  oculusRim.position.y = 7.82;
  oculusRim.castShadow = true;
  oculusRim.receiveShadow = true;
  colonnadeGroup.add(oculusRim);

  // Low stepped southern wing balustrades terminating the colonnade flanking the camera.
  const endBalustradeGeo = createChamferedBox(0.95, 0.68, 1.85, 0.028, 2);
  for (const side of [-1, 1]) {
    const theta = side * THREE.MathUtils.degToRad(134);
    const p = compassXZ(colR - 0.45, theta);
    const bal = new THREE.Mesh(endBalustradeGeo, mats.travertineDry);
    bal.position.set(p.x, deckY + 0.34, p.z);
    bal.rotation.y = -theta;
    bal.castShadow = true;
    bal.receiveShadow = true;
    colonnadeGroup.add(bal);
  }
  group.add(colonnadeGroup);

  // =========================================================================
  // 4. RECESSED NORTHERN HYDRAULIC SLUICE ARCHES (3 arches: N, NNW, NNE)
  // =========================================================================
  const sluiceGroup = new THREE.Group();
  sluiceGroup.name = 'NorthernSluiceArches';
  const sluiceAngles = [0, -THREE.MathUtils.degToRad(38), THREE.MathUtils.degToRad(38)];
  const sluicePierGeo = createChamferedBox(0.62, 2.55, 0.88, 0.028, 2);
  const sluiceLintelGeo = createChamferedBox(2.58, 0.56, 0.96, 0.030, 2);
  const sluiceBarGeo = createBeveledCylinder(0.032, 0.032, 2.18, 10, 0.004, 1);
  const sluiceChannelGeo = createChamferedBox(1.48, 0.10, 2.55, 0.016, 1);
  const sluiceBackingGeo = createChamferedBox(1.62, 2.35, 0.18, 0.02, 1);

  for (const theta of sluiceAngles) {
    const sArch = new THREE.Group();
    const p = compassXZ(colR - 0.05, theta);
    sArch.position.set(p.x, deckY, p.z);
    sArch.rotation.y = -theta;

    const pierL = new THREE.Mesh(sluicePierGeo, mats.travertineWet);
    pierL.position.set(-0.98, 1.27, 0);
    sArch.add(pierL);

    const pierR = new THREE.Mesh(sluicePierGeo, mats.travertineWet);
    pierR.position.set(0.98, 1.27, 0);
    sArch.add(pierR);

    const lintel = new THREE.Mesh(sluiceLintelGeo, mats.travertineDry);
    lintel.position.set(0, 2.74, 0);
    sArch.add(lintel);

    // Dark recessed tunnel backing stone inside arch.
    const backing = new THREE.Mesh(sluiceBackingGeo, mats.slate);
    backing.position.set(0, 1.18, -0.34);
    sArch.add(backing);

    // Sculpted bronze keystone emblem centered on lintel.
    const keystone = new THREE.Mesh(createChamferedBox(0.38, 0.42, 0.18, 0.016, 2), mats.bronzeCast);
    keystone.position.set(0, 2.74, 0.44);
    sArch.add(keystone);

    // Forged iron sluice portcullis bars.
    for (let b = -2; b <= 2; b++) {
      const bar = new THREE.Mesh(sluiceBarGeo, mats.brazierMetal);
      bar.position.set(b * 0.28, 1.38, 0.04);
      sArch.add(bar);
    }

    // Wet masonry spillway channel leading inward toward basin edge.
    const channel = new THREE.Mesh(sluiceChannelGeo, mats.travertineWet);
    channel.position.set(0, 0.04, 1.48);
    sArch.add(channel);

    setShadowFlags(sArch, true, true);
    sluiceGroup.add(sArch);
  }
  group.add(sluiceGroup);

  // =========================================================================
  // 5. TOGGLEABLE CIRCULAR & ELLIPTICAL ALCOVE WALLS + FALLEN CORNICE BLOCKS
  // =========================================================================
  const circularAlcoveGroup = new THREE.Group();
  circularAlcoveGroup.name = 'CircularAlcoveGroup';

  // Subtle bronze acoustic damper niches hugging flanking circular rim.
  const circBumperAngles = [-Math.PI * 0.5, Math.PI * 0.5, -Math.PI * 0.25, Math.PI * 0.25];
  const bumperArcGeo = createBeveledArcWall(basinR + 0.05, basinR + 0.36, 0.48, -0.18, 0.36, 10, 0.020);
  const bumperBronzeGeo = createBeveledArcWall(basinR + 0.01, basinR + 0.06, 0.24, -0.15, 0.30, 10, 0.008);
  for (const theta of circBumperAngles) {
    const bGroup = new THREE.Group();
    bGroup.rotation.y = Math.PI * 0.5 - theta;
    const stone = new THREE.Mesh(bumperArcGeo, mats.travertineWet);
    stone.position.y = 0.22;
    stone.castShadow = true;
    stone.receiveShadow = true;
    bGroup.add(stone);

    const trim = new THREE.Mesh(bumperBronzeGeo, mats.bronzeCast);
    trim.position.y = 0.16;
    trim.castShadow = true;
    trim.receiveShadow = true;
    bGroup.add(trim);
    circularAlcoveGroup.add(bGroup);
  }
  group.add(circularAlcoveGroup);

  // Elliptical focusing alcove reflector walls (East & West flanks for Trials 3-4 / Studies).
  const ellipticalAlcoveGroup = new THREE.Group();
  ellipticalAlcoveGroup.name = 'EllipticalAlcoveGroup';
  ellipticalAlcoveGroup.visible = false;

  const ellipArcSpan = THREE.MathUtils.degToRad(74);
  const ellipWallGeo = createBeveledArcWall(
    basinR - 0.58,
    basinR + 0.12,
    1.18,
    -ellipArcSpan * 0.5,
    ellipArcSpan,
    24,
    0.026,
  );
  const ellipBandGeo = createBeveledArcWall(
    basinR - 0.61,
    basinR - 0.54,
    0.34,
    -ellipArcSpan * 0.47,
    ellipArcSpan * 0.94,
    24,
    0.010,
  );
  for (const side of [-1, 1]) {
    const flank = new THREE.Group();
    // Curve inward along East (+X) and West (-X) to visually indicate elliptical foci.
    flank.position.set(side * -0.45, 0.42, 0);
    flank.scale.set(0.92, 1, 1.06);
    flank.rotation.y = side === 1 ? 0 : Math.PI;

    const wall = new THREE.Mesh(ellipWallGeo, mats.travertineWet);
    wall.castShadow = true;
    wall.receiveShadow = true;
    flank.add(wall);

    const bronzeBand = new THREE.Mesh(ellipBandGeo, mats.bronzeBrushed);
    bronzeBand.position.y = -0.18;
    bronzeBand.castShadow = true;
    bronzeBand.receiveShadow = true;
    flank.add(bronzeBand);

    ellipticalAlcoveGroup.add(flank);
  }
  group.add(ellipticalAlcoveGroup);

  // Fallen mossy beveled cornice blocks resting on outer courtyard apron (organic entropy!).
  const rubbleGroup = new THREE.Group();
  rubbleGroup.name = 'FallenCorniceBlocks';
  const rubbleSpecs: Array<[number, number, number, number, number]> = [
    [-7.35, -3.85, 0.92, 0.42, 0.58],
    [-7.82, -2.95, 0.58, 0.34, 0.44],
    [7.48, -4.15, 1.04, 0.46, 0.62],
    [7.92, 1.65, 0.68, 0.36, 0.48],
    [-7.65, 2.35, 0.76, 0.38, 0.52],
  ];
  for (const [rx, rz, rw, rh, rd] of rubbleSpecs) {
    const bGeo = createChamferedBox(rw, rh, rd, 0.030, 2);
    const block = new THREE.Mesh(bGeo, mats.travertineWet);
    block.position.set(rx, deckY + rh * 0.44, rz);
    block.rotation.set(
      (rng() - 0.5) * 0.14,
      rng() * Math.PI * 2,
      (rng() - 0.5) * 0.12,
    );
    block.castShadow = true;
    block.receiveShadow = true;
    rubbleGroup.add(block);
  }
  group.add(rubbleGroup);

  // =========================================================================
  // 6. 6 PERIMETER BRONZE TORCH SCONCES / BRAZIERS (Mood 4 Twilight Practicals!)
  // =========================================================================
  const brazierLights: THREE.PointLight[] = [];
  const brazierFlames: THREE.Mesh[] = [];
  const torchAngles = [-112, -74, -34, 34, 74, 112].map((d) => THREE.MathUtils.degToRad(d));
  const torchR = 7.45;

  const tPedestalGeo = createBeveledCylinder(0.28, 0.36, 0.92, 12, 0.024, 2);
  const tBowlGeo = createBeveledCylinder(0.36, 0.16, 0.28, 16, 0.014, 2);
  const tRimGeo = createBeveledRing(0.30, 0.39, 0.06, 20, 0.010);
  const tEmberGeo = createBeveledCylinder(0.26, 0.22, 0.10, 12, 0.024, 2);
  const tFlameGeo = createFlameQuad(0.62, 1.05);

  const flameMat = createFlameMaterial();
  ownedMaterials.add(flameMat);

  for (let i = 0; i < torchAngles.length; i++) {
    const theta = torchAngles[i] ?? 0;
    const p = compassXZ(torchR, theta);
    const sconce = new THREE.Group();
    sconce.name = `PerimeterBrazier_${i}`;
    sconce.position.set(p.x, deckY, p.z);
    sconce.rotation.y = (rng() - 0.5) * 0.18;

    const pedestal = new THREE.Mesh(tPedestalGeo, mats.travertineDry);
    pedestal.position.y = 0.46;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    sconce.add(pedestal);

    const bowl = new THREE.Mesh(tBowlGeo, mats.brazierMetal);
    bowl.position.y = 1.04;
    bowl.castShadow = true;
    bowl.receiveShadow = true;
    sconce.add(bowl);

    const rim = new THREE.Mesh(tRimGeo, mats.bronzeCast);
    rim.position.y = 1.18;
    rim.castShadow = true;
    rim.receiveShadow = true;
    sconce.add(rim);

    const embers = new THREE.Mesh(tEmberGeo, mats.emberGlow);
    embers.position.y = 1.14;
    sconce.add(embers);

    const flame = new THREE.Mesh(tFlameGeo, flameMat);
    flame.position.y = 1.16;
    flame.userData['phaseOffset'] = rng() * Math.PI * 2;
    sconce.add(flame);
    brazierFlames.push(flame);

    // Physical inverse-square PointLight (decay: 2 strictly per Guide §3.1!).
    const pLight = new THREE.PointLight(0xff9b4a, 0, 14.5, 2);
    pLight.position.set(0, 1.56, 0);
    pLight.castShadow = false;
    sconce.add(pLight);
    brazierLights.push(pLight);

    group.add(sconce);
  }

  return {
    group,
    waterFloorMesh,
    circularAlcoveGroup,
    ellipticalAlcoveGroup,
    brazierLights,
    brazierFlames,
    setElliptical(elliptical: boolean): void {
      circularAlcoveGroup.visible = !elliptical;
      ellipticalAlcoveGroup.visible = elliptical;
    },
    update(time: number, mood: MoodId): void {
      const isTwilight = mood === 'twilight';
      const isSquall = mood === 'squall';
      const baseIntensity = isTwilight ? 16.5 : isSquall ? 6.0 : 2.0;
      const flameVis = isTwilight ? 1.0 : isSquall ? 0.8 : 0.62;
      flameMat.uniforms.uTime!.value = time;

      for (let i = 0; i < brazierFlames.length; i++) {
        const flame = brazierFlames[i];
        const light = brazierLights[i];
        if (!flame || !light) continue;
        const phase = (flame.userData['phaseOffset'] as number | undefined) ?? i * 1.1;
        const flicker =
          0.86 +
          0.11 * Math.sin(time * 7.3 + phase) +
          0.07 * Math.sin(time * 13.7 + phase * 1.9);
        const swayX = 0.08 * Math.sin(time * 4.5 + phase);
        const swayZ = 0.08 * Math.cos(time * 5.2 + phase * 1.3);

        flame.scale.set(
          flameVis * (0.92 + 0.14 * flicker),
          flameVis * (0.85 + 0.28 * flicker),
          flameVis * (0.92 + 0.14 * flicker),
        );
        flame.rotation.set(swayX, 0, swayZ);
        flame.visible = true;
        light.intensity = baseIntensity * flicker;
      }
    },
    dispose(): void {
      disposeHierarchy(group, ownedMaterials);
    },
  };
}
