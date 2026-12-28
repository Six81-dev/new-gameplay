/**
 * Shared procedural geometry utilities for ANTINODE.
 * Pure Three.js builders enforcing Gate C5 (uv1 for aoMap),
 * Gate G1 (beveled/chamfered edges — zero razor-sharp 90° silhouettes),
 * Gate G3 (exact ground alignment), Gate G4 (deterministic seeded jitter),
 * and safe recursive disposal without touching shared library materials.
 */

import * as THREE from 'three';

/** Deterministic Mulberry32 PRNG returning floats in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates simple box-projected UVs when a geometry lacks a `uv` attribute,
 * guaranteeing downstream `uv1` copies and PBR sampling never fail.
 */
function synthesizeFallbackUv(geo: THREE.BufferGeometry): THREE.BufferAttribute {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) {
    return new THREE.BufferAttribute(new Float32Array(0), 2);
  }
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = norm ? Math.abs(norm.getX(i)) : 0;
    const ay = norm ? Math.abs(norm.getY(i)) : 1;
    const az = norm ? Math.abs(norm.getZ(i)) : 0;

    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) {
      u = x * 0.5 + 0.5;
      v = z * 0.5 + 0.5;
    } else if (ax >= az) {
      u = z * 0.5 + 0.5;
      v = y * 0.5 + 0.5;
    } else {
      u = x * 0.5 + 0.5;
      v = y * 0.5 + 0.5;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  const attr = new THREE.BufferAttribute(uvs, 2);
  geo.setAttribute('uv', attr);
  return attr;
}

/**
 * Mandatory Gate C5: copies `uv` → `uv1` on every BufferGeometry receiving an aoMap.
 * If `uv` is missing, synthesizes clean planar box-projected UVs first.
 */
export function ensureUv1(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  let uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) {
    uv = synthesizeFallbackUv(geo);
  }
  const uv1 = uv.clone();
  geo.setAttribute('uv1', uv1);
  return geo;
}

/**
 * Scales `uv` (and refreshes `uv1`) uniformly so procedural PBR tiles remain metric-consistent.
 */
export function scaleUv(
  geo: THREE.BufferGeometry,
  scaleU: number,
  scaleV = scaleU,
): THREE.BufferGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * scaleU, uv.getY(i) * scaleV);
    }
    uv.needsUpdate = true;
  }
  return ensureUv1(geo);
}

/**
 * Safely computes vertex tangents for anisotropic brushed-metal PBR hubs.
 * Guards against missing index/attributes and scrubs any degenerate NaN tangents near poles.
 */
export function safeComputeTangents(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (!pos || !norm || !uv || pos.count === 0) {
    return geo;
  }

  // Three.js BufferGeometry.computeTangents() requires an index buffer.
  if (!geo.index) {
    const indices = new Uint32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      indices[i] = i;
    }
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
  }

  try {
    geo.computeTangents();
  } catch {
    // Graceful fallback: construct orthogonal tangent frame directly from vertex normals.
    const tangents = new Float32Array(pos.count * 4);
    const nVec = new THREE.Vector3();
    const ref = new THREE.Vector3();
    const tVec = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      nVec.set(norm.getX(i), norm.getY(i), norm.getZ(i)).normalize();
      ref.set(Math.abs(nVec.y) > 0.9 ? 1 : 0, Math.abs(nVec.y) > 0.9 ? 0 : 1, 0);
      tVec.crossVectors(ref, nVec).normalize();
      tangents[i * 4] = tVec.x;
      tangents[i * 4 + 1] = tVec.y;
      tangents[i * 4 + 2] = tVec.z;
      tangents[i * 4 + 3] = 1;
    }
    geo.setAttribute('tangent', new THREE.BufferAttribute(tangents, 4));
    return geo;
  }

  const tanAttr = geo.attributes.tangent as THREE.BufferAttribute | undefined;
  if (tanAttr) {
    const nVec = new THREE.Vector3();
    const ref = new THREE.Vector3();
    const tVec = new THREE.Vector3();
    let repaired = false;
    for (let i = 0; i < tanAttr.count; i++) {
      const tx = tanAttr.getX(i);
      const ty = tanAttr.getY(i);
      const tz = tanAttr.getZ(i);
      const tw = tanAttr.getW(i);
      const lenSq = tx * tx + ty * ty + tz * tz;
      if (
        !Number.isFinite(tx) ||
        !Number.isFinite(ty) ||
        !Number.isFinite(tz) ||
        !Number.isFinite(tw) ||
        lenSq < 1e-6
      ) {
        nVec.set(norm.getX(i), norm.getY(i), norm.getZ(i));
        if (nVec.lengthSq() < 1e-6) {
          nVec.set(0, 1, 0);
        } else {
          nVec.normalize();
        }
        ref.set(Math.abs(nVec.y) > 0.9 ? 1 : 0, Math.abs(nVec.y) > 0.9 ? 0 : 1, 0);
        tVec.crossVectors(ref, nVec).normalize();
        tanAttr.setXYZW(i, tVec.x, tVec.y, tVec.z, 1);
        repaired = true;
      }
    }
    if (repaired) {
      tanAttr.needsUpdate = true;
    }
  }
  return geo;
}

/**
 * Builds a centered box with rounded-corner extruded bevels (zero razor-sharp 90° edges).
 * Output occupies [-w/2, w/2] × [-h/2, h/2] × [-d/2, d/2] with clean UVs + uv1.
 */
export function createChamferedBox(
  w: number,
  h: number,
  d: number,
  bevel = 0.01,
  bevelSegments = 2,
  cornerRadius?: number,
): THREE.BufferGeometry {
  const safeBevel = Math.max(0.0005, Math.min(bevel, w * 0.22, h * 0.22, d * 0.22));
  const innerW = Math.max(0.001, w - safeBevel * 2);
  const innerD = Math.max(0.001, d - safeBevel * 2);
  const innerH = Math.max(0.001, h - safeBevel * 2);
  const hw = innerW * 0.5;
  const hd = innerD * 0.5;
  const cr = Math.min(
    cornerRadius ?? safeBevel * 1.15,
    hw * 0.45,
    hd * 0.45,
  );

  const shape = new THREE.Shape();
  shape.moveTo(-hw + cr, -hd);
  shape.lineTo(hw - cr, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + cr);
  shape.lineTo(hw, hd - cr);
  shape.quadraticCurveTo(hw, hd, hw - cr, hd);
  shape.lineTo(-hw + cr, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - cr);
  shape.lineTo(-hw, -hd + cr);
  shape.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: true,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelOffset: 0,
    bevelSegments: Math.max(1, bevelSegments),
    curveSegments: 3,
  });

  // Orient extrusion axis along Y and center cleanly at the origin.
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, -innerH * 0.5, 0);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/**
 * Builds a LatheGeometry cylinder / frustum with filleted chamfer shoulders on both caps.
 * Uses small pole radius inset (0.0005 m) and cap support loops to prevent pillow shading
 * and degenerate pole normals/tangents.
 */
export function createBeveledCylinder(
  rTop: number,
  rBot: number,
  h: number,
  segs = 28,
  bevel = 0.008,
  bevelSegs = 2,
): THREE.BufferGeometry {
  const halfH = h * 0.5;
  const safeBevel = Math.max(0.0005, Math.min(bevel, Math.min(rTop, rBot) * 0.35, h * 0.32));
  const bSeg = Math.max(1, bevelSegs);
  const poleR = 0.0005;
  const pts: THREE.Vector2[] = [];

  // Bottom center + flat cap support ring (keeps bottom face optically crisp).
  pts.push(new THREE.Vector2(poleR, -halfH));
  if (rBot - safeBevel > poleR + 0.002) {
    pts.push(new THREE.Vector2((rBot - safeBevel) * 0.85, -halfH));
  }

  // Bottom bevel curve (horizontal → sloped wall)
  const dr = rTop - rBot;
  const wallLen = Math.hypot(dr, h);
  const nyWall = wallLen > 1e-6 ? -dr / wallLen : 0;
  const nrWall = wallLen > 1e-6 ? h / wallLen : 1;

  for (let i = 0; i <= bSeg; i++) {
    const t = i / bSeg;
    const angle = -Math.PI * 0.5 + t * (Math.PI * 0.5);
    const cr = rBot - safeBevel + Math.cos(angle) * safeBevel;
    const cy = -halfH + safeBevel + Math.sin(angle) * safeBevel;
    pts.push(new THREE.Vector2(Math.max(poleR, cr), cy));
  }

  // Subtle mid-wall support loops near bevel transitions so flat frustum stays taut.
  const wallY0 = -halfH + safeBevel + 0.02 * (h - 2 * safeBevel);
  const wallY1 = halfH - safeBevel - 0.02 * (h - 2 * safeBevel);
  if (wallY1 > wallY0 && h > safeBevel * 3) {
    const f0 = (wallY0 + halfH) / h;
    const f1 = (wallY1 + halfH) / h;
    pts.push(new THREE.Vector2(Math.max(poleR, rBot + dr * f0 + nrWall * 0.0001), wallY0 + nyWall * 0.0001));
    pts.push(new THREE.Vector2(Math.max(poleR, rBot + dr * f1 + nrWall * 0.0001), wallY1 + nyWall * 0.0001));
  }

  // Top bevel curve (sloped wall → horizontal cap)
  for (let i = 0; i <= bSeg; i++) {
    const t = i / bSeg;
    const angle = t * (Math.PI * 0.5);
    const cr = rTop - safeBevel + Math.cos(angle) * safeBevel;
    const cy = halfH - safeBevel + Math.sin(angle) * safeBevel;
    pts.push(new THREE.Vector2(Math.max(poleR, cr), cy));
  }

  // Top flat cap support ring + pole
  if (rTop - safeBevel > poleR + 0.002) {
    pts.push(new THREE.Vector2((rTop - safeBevel) * 0.85, halfH));
  }
  pts.push(new THREE.Vector2(poleR, halfH));

  const geo = new THREE.LatheGeometry(pts, Math.max(8, segs));
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/**
 * Builds a closed hollow circular ring with all four edges chamfered/beveled.
 * Centered vertically around y = 0.
 */
export function createBeveledRing(
  innerR: number,
  outerR: number,
  height: number,
  segs = 48,
  bevel = 0.01,
): THREE.BufferGeometry {
  const halfH = height * 0.5;
  const thick = Math.max(0.004, outerR - innerR);
  const b = Math.max(0.0005, Math.min(bevel, thick * 0.3, height * 0.3));
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(innerR + b, -halfH),
    new THREE.Vector2(outerR - b, -halfH),
    new THREE.Vector2(outerR, -halfH + b),
    new THREE.Vector2(outerR, halfH - b),
    new THREE.Vector2(outerR - b, halfH),
    new THREE.Vector2(innerR + b, halfH),
    new THREE.Vector2(innerR, halfH - b),
    new THREE.Vector2(innerR, -halfH + b),
    new THREE.Vector2(innerR + b, -halfH),
  ];
  const geo = new THREE.LatheGeometry(pts, Math.max(12, segs));
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/**
 * Builds a beveled curved annular wall/arch sector spanning `arcLength` radians
 * starting at `startAngle` (measured in XY shape space, rotated onto XZ).
 * Centered vertically around y = 0.
 */
export function createBeveledArcWall(
  innerR: number,
  outerR: number,
  height: number,
  startAngle: number,
  arcLength: number,
  segs = 28,
  bevel = 0.014,
): THREE.BufferGeometry {
  const safeBevel = Math.max(0.001, Math.min(bevel, (outerR - innerR) * 0.25, height * 0.25));
  const innerH = Math.max(0.002, height - safeBevel * 2);
  const rIn = innerR + safeBevel;
  const rOut = Math.max(rIn + 0.004, outerR - safeBevel);

  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = startAngle + (i / segs) * arcLength;
    const x = Math.cos(a) * rOut;
    const y = Math.sin(a) * rOut;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAngle + (i / segs) * arcLength;
    shape.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: true,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelOffset: 0,
    bevelSegments: 2,
    curveSegments: 1,
  });

  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, -innerH * 0.5, 0);
  geo.computeVertexNormals();
  return ensureUv1(geo);
}

/**
 * Aligns an object's world-space bounding-box bottom (`min.y`) exactly to `targetY`
 * (minus optional `microSink` for seated contact). Enforces Gate G3 zero floating.
 */
export function groundToY(obj: THREE.Object3D, targetY: number, microSink = 0): void {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (Number.isFinite(box.min.y)) {
    obj.position.y += targetY - box.min.y - microSink;
    obj.updateMatrixWorld(true);
  }
}

/** Enables/disables shadow casting & receiving recursively across meshes. */
export function setShadowFlags(root: THREE.Object3D, cast: boolean, receive: boolean): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

/**
 * Recursively disposes every unique BufferGeometry inside `root`.
 * Disposes ONLY private materials explicitly registered in `ownedMaterials`
 * so shared PbrMaterialLibrary materials are never double-disposed.
 */
export function disposeHierarchy(
  root: THREE.Object3D,
  ownedMaterials?: Set<THREE.Material>,
): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();

  root.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) {
      const geo = child.geometry as THREE.BufferGeometry | undefined;
      if (geo && !disposedGeos.has(geo)) {
        disposedGeos.add(geo);
        geo.dispose();
      }

      if (ownedMaterials && ownedMaterials.size > 0) {
        const matField = child.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(matField)) {
          for (const m of matField) {
            if (ownedMaterials.has(m) && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        } else if (matField && ownedMaterials.has(matField) && !disposedMats.has(matField)) {
          disposedMats.add(matField);
          matField.dispose();
        }
      }
    }
  });

  if (ownedMaterials) {
    for (const m of ownedMaterials) {
      if (!disposedMats.has(m)) {
        m.dispose();
      }
    }
    ownedMaterials.clear();
  }
}
