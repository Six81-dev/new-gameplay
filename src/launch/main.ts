/**
 * src/launch/main.ts
 * The launch toy: press the water, let go, throw things at a bell. Opens straight into play.
 */

import * as THREE from 'three';
import { createRenderEngine } from '../rendering/renderEngine';
import { RenderInterpolator } from '../rendering/renderInterpolator';
import { createInitialSimState, getWaveField } from '../sim/stepSim';
import { WORLD_CONSTANTS } from '../sim/types';
import { FIRES, GRAVITY, LaunchSim, MAX_LINK, makeBells, predict, shotFor, type Shot } from './launchSim';
import { HotBell, Lightning, Molten, Steam } from './forgeVfx';
import { LaunchSound } from './launchSound';

const DT = WORLD_CONSTANTS.FIXED_DT;
const DOTS = 200;
/** Your fingertip hides the spot it touches, so the push comes from just this side of it. */
const FINGER_LEAD = 0.45;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const hint = document.getElementById('hint')!;
const streakEl = document.getElementById('streak')!;
const muteBtn = document.getElementById('mute') as HTMLButtonElement;
const resetBtn = document.getElementById('reset') as HTMLButtonElement;
const veil = document.getElementById('veil')!;
const flash = document.getElementById('flash')!;
const tapEls = Array.from(document.querySelectorAll<HTMLElement>('.tap'));
const callEl = document.getElementById('call')!;
const bestEl = document.getElementById('best')!;
const markEl = document.getElementById('mark')!;
const pips = document.getElementById('pips')!;
pips.innerHTML = '<i></i>'.repeat(FIRES);

const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// ---- camera: low over the water, looking up at the bell; rises and leans with whatever is flying
const cam = { lift: 0, side: 0, near: 0, intro: calm ? 0 : 1, sway: 0, kick: 0 };
const look = new THREE.Vector3();

function pose(camera: THREE.PerspectiveCamera, aspect: number): void {
  const tall = aspect < 1;
  const intro = cam.intro * cam.intro * (3 - 2 * cam.intro);
  const sway = Math.sin(cam.sway * 0.23) * 0.35;
  if (tall) {
    camera.fov = 62 - cam.kick * 3;
    camera.position.set(cam.side * 0.5 + sway + intro * 1.9, 5.3 - cam.lift * 0.35 - intro * 4.2, 10.1 - cam.near * 0.6 - intro * 5.3);
    look.set(cam.side * 0.35, 1.75 + cam.lift * 0.34 + intro * 0.5, -2.8);
  } else {
    camera.fov = 44 - cam.kick * 2.5;
    camera.position.set(cam.side * 0.6 + sway + intro * 2.6, 4.9 - cam.lift * 0.4 - intro * 3.75, 10.4 - cam.near * 0.8 - intro * 5.4);
    look.set(cam.side * 0.35, 1.5 + cam.lift * 0.38 + intro * 0.7, -2.4);
  }
  camera.lookAt(look);
}

// ---- things this toy has no use for
const HIDE = /^(RimHammer_|BrassStylusRig|StylusFootprintRing|SanctuaryBrazier|FallenCorniceBlocks|CompassInlays|OculusSunShaft|DiegeticVortexRibbon)/;

const dotMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 12, 10), dotMat, DOTS);
dots.frustumCulled = false;
dots.count = 0;
const GOLD = new THREE.Color(3.4, 1.9, 0.45);
const PLAIN = new THREE.Color(0.95, 1.0, 1.1);

// ---- each finished round moves the evening on
const SKIES = [
  { dir: [-0.62, 0.42, -0.66], key: '#ffb070', power: 4.6, fill: '#7f9fe0', fillPower: 0.95, top: '#1d3a78', horizon: '#ff9a5c', fog: '#c98a6a', exposure: 1.16, clouds: 0.75 },
  { dir: [0.5, 0.66, -0.56], key: '#b4c8ff', power: 3.4, fill: '#4c6cc0', fillPower: 0.8, top: '#050b24', horizon: '#35508f', fog: '#22325c', exposure: 1.3, clouds: 0.45 },
  { dir: [0.66, 0.4, -0.64], key: '#ffd2b0', power: 4.8, fill: '#a8c4ee', fillPower: 1.0, top: '#4f83c8', horizon: '#ffc0ac', fog: '#e0b4a8', exposure: 1.08, clouds: 0.6 },
] as const;
const sky = { clouds: SKIES[0].clouds as number };
let round = 0;

const FIRE_DEG = [-112, -50, -17, 17, 50, 112];
const flames = [0, 0, 0, 0, 0, 0];
let flare = 0;
const bolts = new Lightning();
const molten = new Molten();
const steam = new Steam();
const hotBells: HotBell[] = [];
const steamTint = new THREE.Color();
let water: THREE.Object3D | undefined;
const sideBells: THREE.Object3D[] = [];

const engine = createRenderEngine(canvas, {
  pose,
  sky,
  fires: () => flames,
  tweakMood(rig) {
    const k = SKIES[round % SKIES.length]!;
    sky.clouds = k.clouds;
    rig.keyDirection.set(k.dir[0], k.dir[1], k.dir[2]).normalize();
    rig.keyColor.set(k.key);
    rig.keyIntensity = k.power;
    rig.fillColor.set(k.fill);
    rig.fillIntensity = k.fillPower;
    rig.skyTopColor.set(k.top);
    rig.skyHorizonColor.set(k.horizon);
    rig.fogColor.set(k.fog);
    rig.fogDensity = 0.007;
    rig.exposure = k.exposure;
  },
  dress({ opaqueScene, waterVfxScene }) {
    const drop: THREE.Object3D[] = [];
    for (const scene of [opaqueScene, waterVfxScene]) scene.traverse((o) => { if (HIDE.test(o.name)) drop.push(o); });
    for (const o of drop) o.removeFromParent();
    opaqueScene.traverse((o) => {
      if (/^BellAnchor_[12]_/.test(o.name)) sideBells.push(o);
      const p = /^BellPivot_(\d)$/.exec(o.name);
      if (p) hotBells[Number(p[1])] = new HotBell(o);
      const b = /^PerimeterBrazier_(\d)$/.exec(o.name);
      if (b) {
        const a = (FIRE_DEG[Number(b[1])]! * Math.PI) / 180;
        o.position.x = Math.sin(a) * 7.2;
        o.position.z = -Math.cos(a) * 7.2;
      }
    });
    for (const o of sideBells) o.visible = false;
    // Lights belong with the stone and metal they fall on
    opaqueScene.add(molten.mesh, molten.light, bolts.light);
    waterVfxScene.add(dots, bolts.group, steam.mesh);
    water = waterVfxScene.getObjectByName('BasinWaterSurface');
  },
});

const state = createInitialSimState('trials', 1);
state.phase = 'playing';
state.mood = 'twilight';
state.onboarding.active = false;
state.bells = makeBells(state.bells[0]!);
const sim = new LaunchSim(state, getWaveField(state));
const sound = new LaunchSound();
const interp = new RenderInterpolator(WORLD_CONSTANTS.GRID_SIZE * WORLD_CONSTANTS.GRID_SIZE);

// ---- one finger, or the mouse
const pointer = { id: -1, down: false, sx: 0, sy: 0, x: 0, z: 0 };
/** Things tapped in mid-air, waiting for the next step so no quick tap is ever lost. */
const taps: number[] = [];
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const hitAt = new THREE.Vector3();
/** Aim at the height where floaters are seen, not the water behind them. */
const touchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.28);

/** The flying thing under (or near) a fingertip. */
function flyingAt(sx: number, sy: number): number | undefined {
  let best = Math.max(66, Math.min(window.innerWidth, window.innerHeight) * 0.17);
  let id: number | undefined;
  for (const e of state.enemies) {
    if (!sim.tappable(e) || taps.includes(e.id)) continue;
    const p = engine.projectWorldToScreen(e.x, e.y, e.z);
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (p.visible && d < best) { best = d; id = e.id; }
  }
  return id;
}

/** The glowing bell, once the water is shaking hard enough. */
function onReadyBell(sx: number, sy: number): boolean {
  const b = sim.bells()[0];
  if (!sim.ready() || !b) return false;
  const p = engine.projectWorldToScreen(b.x, b.y - 1.45, b.z);
  return Math.hypot(p.x - sx, p.y - sy) < Math.max(80, Math.min(window.innerWidth, window.innerHeight) * 0.2);
}

function track(e: PointerEvent): void {
  pointer.sx = e.clientX;
  pointer.sy = e.clientY;
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  e.preventDefault();
  sound.unlock();
  // Any finger, any time: hitting something in the air comes first
  const flyer = flyingAt(e.clientX, e.clientY);
  if (onReadyBell(e.clientX, e.clientY) && finale === 0) {
    sim.release();
    return;
  }
  if (flyer !== undefined) {
    taps.push(flyer);
    return;
  }
  if (pointer.down || finale > 0) return;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // Capture is only a nicety
  }
  pointer.id = e.pointerId;
  pointer.down = true;
  cam.intro = Math.min(cam.intro, 0.35);
  track(e);
});
canvas.addEventListener('pointermove', (e) => { if (e.pointerId === pointer.id) track(e); });
const release = (e: PointerEvent): void => {
  sound.unlock(); // iOS only allows audio from the end of a touch
  if (e.pointerId !== pointer.id) return;
  pointer.down = false;
  pointer.id = -1;
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
muteBtn.addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  muteBtn.textContent = sound.muted ? 'Sound off' : 'Sound on';
  muteBtn.setAttribute('aria-pressed', String(sound.muted));
});
resetBtn.addEventListener('click', () => {
  sim.reset(round);
  molten.clear();
  steam.clear();
  bolts.clear();
  finale = 0;
  flash.classList.remove('on');
  interp.reset();
  engine.clearVfx();
});
document.addEventListener('visibilitychange', () => {
  sound.suspend(document.hidden);
  pointer.down = false;
  pointer.id = -1;
});

// ---- one line of help at a time, each shown only until it has been done
const LESSONS = [
  'Hold one of them, then let go',
  'A gold arc means it will hit the bell',
  'Tap it in the air',
  'Tap more to chain the lightning',
  'Every strike heats the bell',
];
let lesson = 0;
let lessonFor = Infinity;
function say(text: string, seconds = Infinity): void {
  hint.textContent = text;
  hint.classList.toggle('gone', text === '');
  lessonFor = seconds;
}
function learned(step: number): void {
  if (step !== lesson) return;
  lesson++;
  say(LESSONS[lesson] ?? '', lesson === 4 ? 6 : Infinity);
}

let resizeNeeded = true;
window.addEventListener('resize', () => { resizeNeeded = true; });
window.visualViewport?.addEventListener('resize', () => { resizeNeeded = true; });

let slow = 1;
let slowFor = 0;
let streakFor = 0;
let finale = 0;
let aimedBell = -1;
let best = 0;
let runBest = 0;
let hang = 0;
let wasReady = false;
try {
  best = Number(localStorage.getItem('launch-best')) || 0;
} catch {
  // Private windows may refuse storage
}
if (best > 1) bestEl.textContent = `Best ${best}`;
const m = new THREE.Matrix4();

function drawAim(): void {
  let n = 0;
  const dot = (x: number, y: number, z: number, size: number, c: THREE.Color): void => {
    if (n >= DOTS) return;
    m.makeScale(size, size, size).setPosition(x, y, z);
    dots.setMatrixAt(n, m);
    dots.setColorAt(n++, c);
  };
  const bells = sim.bells();
  let onto = -1;
  if (sim.press.active) {
    for (const e of state.enemies) {
      const main = e.id === sim.press.target;
      const s: Shot | null = shotFor(sim.press, e, main ? bells : []);
      if (!s) continue;
      const path = predict(e, s, bells);
      if (main) {
        onto = path.bell;
        const c = onto >= 0 ? GOLD : PLAIN;
        path.points.forEach((p, i) => dot(p.x, p.y, p.z, (onto >= 0 ? 1.25 : 0.85) * (1 - (i / path.points.length) * 0.35), c));
      } else {
        // Others caught in the blast only get a short stub, so there is one clear arc to read
        for (const p of path.points.slice(0, 4)) dot(p.x, p.y, p.z, 0.5, PLAIN);
      }
    }
  }
  if (onto !== aimedBell) {
    aimedBell = onto;
    if (onto >= 0) sound.align(sim.chain);
  }
  const target = bells[onto];
  const call = sim.ready() ? bells[0] : undefined;
  for (const b of state.bells) b.nextInTriad = b === target || b === call;
  markEl.classList.toggle('on', target !== undefined);
  if (target) {
    const p = engine.projectWorldToScreen(target.x, target.y - 1.45, target.z);
    markEl.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
  dots.count = n;
  dots.instanceMatrix.needsUpdate = true;
  if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
}

function sparks(x: number, y: number, z: number, power = 1.4): void {
  for (const d of [-1, 0, 1]) {
    state.events.sparkBursts.push({ x: x + d * 0.2, y, z, dirX: d * 0.8, dirY: 0.6, dirZ: 0.9, intensity: power, bellDegree: 'I' });
  }
}

/** Heat, meltdown and steam. */
let pour = 0;
let simmer = 0;
function runForge(real: number, dt: number): void {
  const total = sim.totalHeat();
  flare *= Math.exp(-real * 3.2);
  // A small pilot at first; every strike feeds the fires
  flames.forEach((f, i) => {
    const goal = 0.22 + 1.75 * total + flare * (0.3 + 0.5 * total) + 0.06 * Math.sin(time * 3 + i * 2);
    flames[i] = f + (goal - f) * (1 - Math.exp(-real * 7));
  });

  let glow = 0;
  let hot: { x: number; y: number; z: number } | undefined;
  let melting = false;
  for (const b of sim.hung()) {
    const h = sim.heat[b.id]!;
    const k = sim.melt[b.id]!;
    hotBells[b.id]?.update(h, k, time, b.hitFlash);
    const g = h * h * (1 - k) + (k > 0 && k < 1 ? 0.5 : 0);
    if (g > glow) { glow = g; hot = { x: b.x * 0.9, y: b.y - 2.7 - k, z: b.z * 0.8 }; }
    if (k <= 0 || k >= 1) continue;
    melting = true;
    pour -= dt;
    while (pour <= 0) {
      pour += 0.026;
      const r = Math.hypot(b.x, b.z);
      const end = 3.9 + Math.random() * 0.8;
      const j = (): number => (Math.random() - 0.5) * 0.4;
      // Thin strings first, then the heavy bulk of it
      const size = 0.05 + 0.1 * Math.sin(Math.PI * Math.min(1, k * 1.05)) * (0.6 + Math.random() * 0.6);
      molten.pour({ x: b.x + j(), y: b.y - 1.5 - 0.5 * k + j() * 0.5, z: b.z + j() * 0.6 + 0.2 }, { x: (b.x / r) * end + j() * 2, y: 0, z: (b.z / r) * end }, size);
    }
  }
  molten.update(dt, sim.level);
  molten.light.intensity += (glow * 26 - molten.light.intensity) * (1 - Math.exp(-real * 8));
  if (hot) molten.light.position.set(hot.x, hot.y, hot.z);

  const field = getWaveField(state);
  for (const h of molten.hits) {
    field.injectRadialImpulse(h.x, h.z, -0.1 - h.size * 0.9, 0.4);
    if (Math.random() < 0.75) steam.puff(h.x, sim.level + 0.1, h.z, 0.55 + h.size * 4, 2.1, 0.5, 2.6);
    if (Math.random() < 0.3) sound.hiss(h.size * 3);
    if (Math.random() < 0.1) state.events.cameraTraumaAdd += 0.05;
  }
  // The pool itself comes to the boil: wisps while the bells are hot, thick clouds as they go in
  const boil = Math.max(melting ? 1 : 0, Math.min(1, -sim.level * 3), Math.max(0, total - 0.55) * 0.35);
  simmer += real * boil * 24;
  while (simmer > 1) {
    simmer -= 1;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 4.4;
    const x = Math.cos(a) * r;
    const z = Math.min(2.4, Math.sin(a) * r); // not right in front of the lens
    steam.puff(x, sim.level + 0.05, z, 0.9 + boil * 0.8, 0.7 + boil * 0.8, 0.12 + 0.24 * boil, 2.6);
    if (melting) field.injectRadialImpulse(x, z, 0.05, 0.35);
  }
  if (water) water.position.y = sim.level;
  const k = SKIES[round % SKIES.length]!;
  steamTint.set(k.horizon).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(k === SKIES[1] ? 0.6 : 0.95);
  steam.update(dt, engine.camera, steamTint, glow * 0.6);
}

/** Every bell gone: let the steam have its moment, then the evening moves on. */
function runFinale(real: number): void {
  if (finale === 0) {
    if (!sim.done()) return;
    finale = 0.0001;
    pointer.down = false;
    say(runBest > 1 ? `${runBest} in a row!` : '');
    runBest = 0;
    return;
  }
  const before = finale;
  finale += real;
  if (before < 1.9 && finale >= 1.9) flash.classList.add('on');
  if (before < 2.25 && finale >= 2.25) {
    // Behind the flash: new light, new bells, a full pool
    round++;
    sim.reset(round);
    interp.reset();
    engine.clearVfx();
    molten.clear();
    steam.clear();
    bolts.clear();
    for (const o of sideBells) o.visible = true;
    engine.setMood('twilight');
  }
  if (finale >= 2.5) {
    flash.classList.remove('on');
    finale = 0;
    say(round === 1 ? 'Three bells to melt' : 'Melt them again', 5);
  }
}

function banner(text: string, at: { x: number; y: number; z: number }, seconds: number): void {
  const p = engine.projectWorldToScreen(at.x, at.y, at.z);
  streakEl.textContent = text;
  streakEl.style.left = `${Math.max(90, Math.min(window.innerWidth - 90, p.x))}px`;
  streakEl.style.top = `${Math.max(110, p.y - 30)}px`;
  streakEl.classList.add('on');
  streakFor = seconds;
}

function handleEvents(): void {
  const ev = sim.events;
  const out = state.events;
  out.spikes.length = 0;
  out.sparkBursts.length = 0;
  out.cameraTraumaAdd = 0;
  if (ev.erupted) {
    const { x, z, power, hit } = ev.erupted;
    sound.erupt(power, hit);
    out.spikes.push({ x, z, strength: 0.45 + power * 0.95, deadCenter: power > 0.95 } as (typeof out.spikes)[number]);
    out.cameraTraumaAdd += 0.1 + power * 0.28;
    if (hit > 0) learned(0);
  }
  for (const f of ev.frozen) {
    sound.zap(f.count);
    learned(2);
    if (f.count > 1) learned(3);
    const e = state.enemies.find((o) => o.id === f.id);
    if (!e) continue;
    sparks(e.x, e.y, e.z, 0.6);
    // Down from the sky for the first, across from the last one for the rest
    if (f.count === 1) bolts.strike({ x: e.x + 0.7, y: e.y + 4, z: e.z - 1.2 }, e, 0.9, 0.2);
    out.cameraTraumaAdd += 0.06 * f.count;
    if (f.count > 1) banner(f.count === MAX_LINK ? 'Full chain!' : `${f.count} linked`, e, 0.8);
  }
  if (ev.crack > 0) {
    sound.crack(ev.crack);
    out.cameraTraumaAdd += 0.08 + ev.crack * 0.09;
    if (ev.crack >= 3) cam.kick = 0.2 * ev.crack;
    for (const id of sim.links) {
      const e = state.enemies.find((o) => o.id === id);
      if (e && ev.crack > 1) sparks(e.x, e.y, e.z, 1.2);
    }
  }
  for (const s of ev.batted) {
    sound.catch();
    const e = state.enemies.find((o) => o.id === s.id);
    const b = state.bells[s.bell]!;
    if (e) bolts.strike(e, { x: b.x, y: b.y - 1.2, z: b.z }, 0.8, 0.18);
  }
  for (const id of ev.melted) {
    const b = state.bells[id]!;
    sound.melt();
    out.cameraTraumaAdd += 0.5;
    slow = calm ? 0.8 : 0.35;
    slowFor = 0.7;
    say('');
    sparks(b.x, b.y - 1.2, b.z + 0.4, 2);
  }
  if (ev.wave) {
    sound.wave();
    say('');
    out.spikes.push({ x: 0, z: 0, strength: 1.3, deadCenter: true } as (typeof out.spikes)[number]);
    out.cameraTraumaAdd += 0.6;
    state.triadShockwaveTimer = 1;
    state.triadShockwaveRadius = 0.3;
    const b = sim.bells()[0];
    if (b) {
      b.hitFlash = 1;
      b.angVel = 3;
    }
    hang = 2.6;
  }
  for (const j of ev.joined) {
    sound.erupt(0.45, 1);
    out.spikes.push({ x: j.x, z: j.z, strength: 0.8, deadCenter: false } as (typeof out.spikes)[number]);
  }
  for (const r of ev.rings) {
    sound.ring(r.chain, r.speed);
    sound.fire();
    flare = Math.min(1.6, flare + 0.8);
    sparks(r.x, r.y - 0.1, r.z + 0.5);
    state.triadShockwaveTimer = 1;
    state.triadShockwaveRadius = 0.3;
    // One thing in the air gets the big moment; a juggle keeps its rhythm and a steady view
    const busy = sim.inAir() > 1;
    out.cameraTraumaAdd += busy ? 0.12 : 0.42;
    cam.kick = busy ? 0.35 : 1;
    slow = calm ? 0.8 : busy ? 0.75 : r.chain === 1 ? 0.3 : 0.5;
    slowFor = busy ? 0.08 : r.chain === 1 ? 0.5 : 0.25;
    runBest = Math.max(runBest, r.chain);
    if (r.chain > best) {
      best = r.chain;
      bestEl.textContent = `Best ${best}`;
      try {
        localStorage.setItem('launch-best', String(best));
      } catch {
        // Only a nicety
      }
    }
    if (lesson === 0) lesson = 1;
    learned(1);
    if (r.chain > 1) {
      banner(`${r.chain} in a row`, { x: r.x, y: r.y + 1.1, z: r.z }, 1.5);
    }
  }
  for (const s of ev.splashes) {
    sound.splash(s.size);
    if (s.size > 0.35) out.spikes.push({ x: s.x, z: s.z, strength: s.size * 0.5, deadCenter: false } as (typeof out.spikes)[number]);
    out.cameraTraumaAdd += s.size * 0.08;
  }
  if (ev.skips) sound.skip();
  if (ev.knocks) sound.knock();
  engine.processSimEvents(state);
}

let last = 0;
let acc = 0;
let time = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (resizeNeeded) {
    resizeNeeded = false;
    engine.resize(window.innerWidth, window.innerHeight);
    sim.halfWidth = window.innerWidth < window.innerHeight ? 1.9 : 9;
  }
  const real = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;

  // After the big wave the world slows while everything hangs up there, ripe for rapid fire
  hang = sim.inAir() > 0 || sim.waveR > 0 ? hang - real : 0;
  // Lightning buys you time to reach for the next one
  if (sim.links.length > 0 && !sim.firing) slow = Math.max(0.5, slow - real * 6);
  else if (hang > 0 && hang < 2.2) slow = Math.max(0.5, slow - real * 2.5);
  else if (slowFor > 0) slowFor -= real;
  else slow = Math.min(1, slow + real * 3.5);
  const dt = real * slow;
  time += dt;
  acc += dt;

  if (pointer.down) {
    // engine.camera is the drawn view, so this is exactly what the finger covers
    ndc.set((pointer.sx / window.innerWidth) * 2 - 1, 1 - (pointer.sy / window.innerHeight) * 2);
    ray.setFromCamera(ndc, engine.camera);
    if (ray.ray.intersectPlane(touchPlane, hitAt)) {
      pointer.x = hitAt.x;
      pointer.z = hitAt.z + FINGER_LEAD;
    }
  }
  while (acc >= DT) {
    interp.capture(state);
    sim.step(DT, { down: pointer.down, x: pointer.x, z: pointer.z, taps: taps.splice(0) });
    acc -= DT;
    handleEvents();
  }
  sound.setCharge(sim.press.active, sim.press.charge);

  sound.setTremble(sim.tremble);
  const ready = sim.ready() && finale === 0;
  if (ready !== wasReady) {
    wasReady = ready;
    if (ready) say('Tap the bell!');
    else if (hint.textContent === 'Tap the bell!') say('');
  }
  // No resetting a good run with a stray tap
  document.body.classList.toggle('busy', sim.inAir() > 0);
  callEl.classList.toggle('on', ready);
  const b = sim.bells()[0];
  if (ready && b) {
    const p = engine.projectWorldToScreen(b.x, b.y - 1.45, b.z);
    callEl.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }

  runFinale(real);

  runForge(real, dt);
  const linked = sim.links.map((id) => state.enemies.find((e) => e.id === id)!);
  bolts.update(real, linked);
  for (let i = 0; i < FIRES; i++) pips.children[i]!.classList.toggle('lit', i < sim.fires);
  state.triadShockwaveTimer = Math.max(0, state.triadShockwaveTimer - dt);
  state.triadShockwaveRadius = sim.waveR > 0 ? sim.waveR * 1.2 : state.triadShockwaveRadius + dt * 8;
  if (sim.waveR > 0) state.triadShockwaveTimer = 1;

  // A ring on everything you can hit, closing as it falls towards the water
  state.enemies.forEach((e, i) => {
    const el = tapEls[i];
    if (!el) return;
    const on = (sim.chain > 0 || finale > 0) && sim.tappable(e);
    el.classList.toggle('on', on);
    if (!on) return;
    const p = engine.projectWorldToScreen(e.x, e.y, e.z);
    const left = (e.vy + Math.sqrt(e.vy * e.vy + 2 * GRAVITY * e.y)) / GRAVITY;
    el.classList.toggle('late', left < 0.5);
    el.style.transform = `translate(${p.x}px, ${p.y}px) scale(${0.6 + 0.4 * Math.min(1, left / 1.3)})`;
  });
  if ((lessonFor -= real) <= 0) say('');

  // The engine's own marker shows where you are pressing and how full the charge is
  state.stylusX = sim.press.x;
  state.stylusZ = sim.press.z;
  state.stylusLift = sim.press.active ? 1 : 0;
  state.plungeChargeNorm = sim.press.charge;

  // Follow whatever is highest, but hold still while aiming
  let top = 0;
  let side = 0;
  for (const e of state.enemies) if (e.airborne && e.y > top) { top = e.y; side = e.x; }
  if (sim.links.length > 1) { top = Math.max(top, 2.4); side = 0; } // hold steady while you reach for more
  const aiming = sim.press.active;
  const ease = (rate: number): number => 1 - Math.exp(-real * rate);
  if (!aiming) {
    cam.lift += (Math.min(6, top) - cam.lift) * ease(top > cam.lift ? 3.2 : 1.8);
    cam.side += (side * 0.6 - cam.side) * ease(1.8);
    cam.sway += calm ? 0 : real;
    cam.near += ((top > 0.6 ? 1 : 0) - cam.near) * ease(1.6);
  }
  cam.kick *= Math.exp(-real * 5);
  cam.intro = Math.max(0, cam.intro - real / 3.4);

  if (streakFor > 0 && (streakFor -= real) <= 0) streakEl.classList.remove('on');
  drawAim();
  interp.render(state, acc / DT, (mix) => engine.renderFrame(state, dt, time, 0, interp.prevWave, mix));
}

async function boot(): Promise<void> {
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); // let "Filling the pool" paint
  await engine.init(state);
  // Start with a little life in the water
  getWaveField(state).injectRadialImpulse(-1.6, -1.2, 0.3, 0.8);
  getWaveField(state).injectRadialImpulse(1.8, 0.6, 0.25, 0.7);
  last = performance.now();
  requestAnimationFrame((t) => {
    frame(t);
    veil.classList.add('gone');
  });
  Object.assign(window, { __LAUNCH__: { state, sim, engine, cam } });
}

boot().catch((err: unknown) => {
  veil.textContent = 'This needs WebGL 2, which this browser could not start.';
  console.error(err);
});
