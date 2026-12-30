/**
 * src/launch/greatBell.ts
 * The bell the whole run is about. It hangs over the pool as a faint outline and fills with bronze, round by round.
 */

import * as THREE from 'three';

const H = 2.7;
const R = 1.45;

function profile(): THREE.Vector2[] {
  // From the lip up the outside, over the shoulder to the crown
  const p: Array<[number, number]> = [
    [0.86, 0.0], [1.0, 0.0], [1.02, 0.03], [0.985, 0.075], [0.9, 0.15], [0.8, 0.27], [0.725, 0.4], [0.68, 0.55], [0.65, 0.68],
    [0.61, 0.79], [0.53, 0.88], [0.4, 0.945], [0.24, 0.98], [0.1, 0.995], [0.0, 1.0],
  ];
  const curve = new THREE.SplineCurve(p.slice(2).map(([x, y]) => new THREE.Vector2(x * R, y * H)));
  return [...p.slice(0, 2).map(([x, y]) => new THREE.Vector2(x * R, y * H)), ...curve.getPoints(44)];
}

export class GreatBell {
  readonly group = new THREE.Group();
  private readonly swing = new THREE.Group();
  private readonly uFill = { value: 0 };
  private readonly uHot = { value: 0 };
  private readonly uFlash = { value: 0 };
  private readonly solid: THREE.MeshPhysicalMaterial;
  private readonly ghost: THREE.ShaderMaterial;
  private readonly clapper = new THREE.Group();
  /** Height of the bronze, 0..1, and where it is heading. */
  fill = 0;
  goal = 0;
  private angle = 0;
  private vel = 0;

  constructor() {
    this.group.name = 'GreatBell';
    this.solid = new THREE.MeshPhysicalMaterial({ color: '#c98a3c', metalness: 1, roughness: 0.3, clearcoat: 0.25, envMapIntensity: 1.35, side: THREE.DoubleSide });
    this.solid.onBeforeCompile = (sh) => {
      sh.uniforms['uFill'] = this.uFill;
      sh.uniforms['uHot'] = this.uHot;
      sh.uniforms['uFlash'] = this.uFlash;
      sh.vertexShader = `varying float vH; varying float vAng;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        vH = position.y / ${H.toFixed(3)}; vAng = atan(position.z, position.x + 1e-5);`);
      sh.fragmentShader = `uniform float uFill; uniform float uHot; uniform float uFlash; varying float vH; varying float vAng;\n${sh.fragmentShader}`
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float edge = uFill + 0.012 * sin(vAng * 7.0) * uHot;
          if (vH > edge) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float near = 1.0 - smoothstep(0.0, 0.16, edge - vH);
          totalEmissiveRadiance += vec3(2.6, 0.62, 0.08) * near * uHot + vec3(1.5, 0.72, 0.22) * uFlash;`);
    };
    this.solid.customProgramCacheKey = () => 'great-bell';
    this.ghost = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uFill: this.uFill, uTime: { value: 0 } },
      vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV;
        void main() { vH = position.y / ${H.toFixed(3)}; vec4 w = modelMatrix * vec4(position, 1.0);
          vN = mat3(modelMatrix) * normal; vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uFill; uniform float uTime; varying float vH; varying vec3 vN; varying vec3 vV;
        void main() {
          if (vH < uFill) discard;
          float f = 1.0 - clamp(abs(dot(normalize(vN + vec3(1e-5)), normalize(vV))), 0.0, 1.0);
          float fifths = abs(fract(vH * 5.0 + 0.5) - 0.5);
          float line = 1.0 - smoothstep(0.0, 0.035, fifths);
          float a = 0.05 + 0.6 * f * f * f + 0.22 * line * step(0.05, vH) * step(vH, 0.95);
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * (0.9 + 0.1 * sin(uTime * 1.5)), clamp(a, 0.0, 0.75));
        }`,
    });

    const shell = new THREE.LatheGeometry(profile(), 72);
    const body = new THREE.Mesh(shell, this.solid);
    body.castShadow = false; // it hangs over everything; its shadow would only darken the pool
    this.swing.add(body);
    for (const [y, r, w] of [[0.115, 0.945, 0.035], [0.3, 0.79, 0.022], [0.62, 0.672, 0.03], [0.835, 0.585, 0.022]] as const) {
      const g = new THREE.TorusGeometry(r * R, w, 10, 72);
      g.rotateX(Math.PI / 2);
      g.translate(0, y * H, 0);
      this.swing.add(new THREE.Mesh(g, this.solid));
    }
    const outline = new THREE.Mesh(shell, this.ghost);
    outline.name = 'GreatBellOutline';
    this.outline = outline;
    const iron = new THREE.MeshStandardMaterial({ color: '#4a3a2c', metalness: 0.9, roughness: 0.45 });
    const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.075, 12, 28), iron);
    yoke.position.y = H + 0.2;
    this.swing.add(yoke);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, H * 0.8, 10), iron);
    rod.position.y = -H * 0.4;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 14), iron);
    knob.position.y = -H * 0.8;
    this.clapper.add(rod, knob);
    this.clapper.position.y = H * 0.86;
    this.swing.add(this.clapper);
    this.swing.position.y = -H - 0.45;
    const hang = new THREE.Group();
    hang.add(this.swing);
    this.hang = hang;
    const link = new THREE.TorusGeometry(0.13, 0.038, 8, 16);
    for (let i = 0; i < 26; i++) {
      const l = new THREE.Mesh(link, iron);
      l.position.y = i * 0.2 - 0.05;
      l.rotation.y = (i % 2) * (Math.PI / 2);
      l.scale.y = 1.3;
      this.group.add(l);
    }
    this.group.add(hang);
  }
  private readonly hang: THREE.Group;
  /** Drawn with the see-through things, but moves with the bell. */
  readonly outline: THREE.Mesh;

  hit(strength: number): void {
    this.vel -= strength;
    this.uFlash.value = 1;
  }

  pourTo(goal: number): void {
    this.goal = goal;
  }

  /** `at` is the middle of the bell. */
  update(dt: number, time: number, at: { x: number; y: number; z: number }, scale: number): void {
    const rising = this.goal - this.fill;
    this.fill += Math.sign(rising) * Math.min(Math.abs(rising), dt * 0.14);
    const hot = Math.abs(rising) > 0.001 ? 1 : 0;
    this.uHot.value += (hot - this.uHot.value) * (1 - Math.exp(-dt * (hot ? 6 : 0.55)));
    this.uFill.value = this.fill >= 0.999 ? 1.2 : this.fill;
    this.uFlash.value *= Math.exp(-dt * 2.4);
    this.vel += (-3.4 * Math.sin(this.angle) - 0.35 * this.vel) * dt;
    this.angle += this.vel * dt;
    this.hang.rotation.x = this.angle + Math.sin(time * 0.6) * 0.008;
    this.clapper.rotation.x = -this.vel * 0.22;
    this.clapper.visible = this.fill > 0.98;
    this.ghost.uniforms['uTime']!.value = time;
    this.group.scale.setScalar(scale);
    this.group.position.set(at.x, at.y + (H * 0.5 + 0.45) * scale, at.z);
    this.group.updateMatrixWorld(true);
    this.outline.matrixAutoUpdate = false;
    this.outline.matrix.copy(this.swing.matrixWorld);
    this.outline.matrixWorldNeedsUpdate = true;
  }
}
