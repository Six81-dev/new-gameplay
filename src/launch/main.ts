/**
 * src/launch/main.ts
 * The launch toy: raise the water, throw things up, chain lightning through them, melt the bell. Opens straight into play.
 */

import * as THREE from 'three';
import { createRenderEngine } from '../rendering/renderEngine';
import { RenderInterpolator } from '../rendering/renderInterpolator';
import { createInitialSimState, getWaveField } from '../sim/stepSim';
import { WORLD_CONSTANTS } from '../sim/types';
import { GreatBell } from './greatBell';
import { ITEM_COLORS, Items, TOYS } from './items';
import { CREST, DIP_S, FINISH_FROM, GRAVITY, GREAT_CHAINS, LaunchSim, MAX_ITEMS, makeBells, POURS, type Trait } from './launchSim';
import { Fluid } from './fluid';
import { HotBell, Lightning, Molten, Steam } from './forgeVfx';
import { LaunchSound } from './launchSound';

const DT = WORLD_CONSTANTS.FIXED_DT;
/** Your fingertip hides the spot it touches, so the swell rises just beyond it. */
const FINGER_LEAD = -0.35;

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
const choice = document.getElementById('choice')!;
const cards = document.getElementById('cards')!;
const nextName = document.getElementById('next-name')!;
const nextWhat = document.getElementById('next-what')!;
const title = document.getElementById('title')!;
const titleSub = document.getElementById('title-sub')!;
const result = document.getElementById('result')!;
const aboutEl = document.getElementById('about')!;
const pips = document.getElementById('pips')!;
pips.innerHTML = ITEM_COLORS.slice(0, MAX_ITEMS).map((c) => `<i style="--c:${c}"></i>`).join('');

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
const HIDE = /^(EnemyMeshPool|RimHammer_|BrassStylusRig|StylusFootprintRing|SanctuaryBrazier|FallenCorniceBlocks|CompassInlays|OculusSunShaft|DiegeticVortexRibbon)/;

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
const items = new Items();
const bronze = new THREE.Color(1, 0.36, 0.05);
const hotBells: HotBell[] = [];
const steamTint = new THREE.Color();
/** Absent only where the device cannot draw into the kind of buffer it needs. */
let fluid: Fluid | undefined;
const oldSplash: THREE.Object3D[] = [];
const fluidSun = new THREE.Vector3();
const fluidKey = new THREE.Color();
const fluidTop = new THREE.Color();
const fluidLow = new THREE.Color();
const boltColor = new THREE.Color(0.35, 0.62, 1.4);
const hotColor = new THREE.Color(1.5, 0.36, 0.06);
let water: THREE.Object3D | undefined;
let shock: THREE.Object3D | undefined;
const sideBells: THREE.Object3D[] = [];
let midBell: THREE.Object3D | undefined;
const great = new GreatBell();

const BELLS: Record<Trait, { name: string; what: string }> = {
  plain: { name: 'Plain bell', what: 'Nothing odd about it.' },
  thick: { name: 'Thick bell', what: 'Every hit heats it half as much.' },
  cracked: { name: 'Cracked bell', what: 'It leaks heat, so be quick.' },
  order: { name: 'Fussy bell', what: 'Link the toys in the order it shows.' },
  rough: { name: 'Rough water', what: 'Waves keep scattering the toys.' },
};
/** Great bells to a full peal. */
const PEAL = 8;
interface Saved { round: number; gilded: number[]; traits: Trait[]; best: number }
interface Cast { toys: number[]; best: number }
function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Playing still works without it
  }
}
const saved = read<Cast[]>('launch-peal');
const peal: Cast[] = Array.isArray(saved) ? saved : [];

const engine = createRenderEngine(canvas, {
  pose,
  sky,
  fires: () => flames,
  glows: () => items.lights,
  overWater: (camera) => {
    // The older splash meshes stay only on devices that cannot run this
    for (const o of oldSplash) o.removeFromParent();
    return (fluid = new Fluid(camera));
  },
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
    waterVfxScene.traverse((o) => { if (/^(CrownPlume_|MieDropletPool)/.test(o.name)) oldSplash.push(o); });
    opaqueScene.traverse((o) => {
      if (/^BellAnchor_[12]_/.test(o.name)) sideBells.push(o);
      if (/^BellAnchor_0_/.test(o.name)) midBell = o;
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
    opaqueScene.add(great.group, items.group, molten.mesh, molten.light, bolts.light);
    waterVfxScene.add(great.outline, bolts.group, steam.mesh);
    water = waterVfxScene.getObjectByName('BasinWaterSurface');
    shock = waterVfxScene.getObjectByName('DiegeticTriadShockwave');
  },
});

const state = createInitialSimState('trials', 1);
state.phase = 'playing';
state.mood = 'twilight';
state.onboarding.active = false;
state.bells = makeBells(state.bells[0]!);
const sim = new LaunchSim(state, getWaveField(state));
/** Runs survive closing the page. */
const TRAITS: readonly string[] = Object.keys(BELLS);
const run = read<Saved>('launch-run');
if (run && Array.isArray(run.gilded) && Array.isArray(run.traits) && run.traits.length === sim.traits.length && run.traits.every((t) => TRAITS.includes(t)) && run.round > 0 && run.round <= POURS) {
  round = Math.floor(run.round);
  sim.traits = run.traits;
  for (const id of run.gilded) if (id >= 1 && id <= MAX_ITEMS) sim.gilded.add(id);
  sim.reset(round);
} else sim.deal();
let bestOfRun = round > 0 && run ? Number(run.best) || 0 : 0;
great.fill = great.goal = round / POURS;
function saveRun(): void {
  write('launch-run', { round, gilded: [...sim.gilded], traits: sim.traits, best: bestOfRun } satisfies Saved);
}
/** Which frames and bells are up this round. */
function hang(): void {
  for (const o of sideBells) o.visible = sim.hung().length > 1;
  if (midBell) midBell.visible = !sim.isFinal();
}
const sound = new LaunchSound();
const interp = new RenderInterpolator(WORLD_CONSTANTS.GRID_SIZE * WORLD_CONSTANTS.GRID_SIZE);

// ---- one finger, or the mouse
const pointer = { id: -1, down: false, sx: 0, sy: 0, x: 0, z: 0 };
/** Things tapped in mid-air, waiting for the next step so no quick tap is ever lost. */
const taps: number[] = [];
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const hitAt = new THREE.Vector3();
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

/** Where a screen point meets the pool. */
function toWater(sx: number, sy: number): THREE.Vector3 | null {
  // engine.camera is the drawn view, so this is exactly what the finger covers
  ndc.set((sx / window.innerWidth) * 2 - 1, 1 - (sy / window.innerHeight) * 2);
  ray.setFromCamera(ndc, engine.camera);
  return ray.ray.intersectPlane(touchPlane, hitAt);
}

function track(e: PointerEvent): void {
  pointer.sx = e.clientX;
  pointer.sy = e.clientY;
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  e.preventDefault();
  sound.unlock();
  if (sim.showing) {
    // Tapping the toy itself works as well as its card
    const near = state.enemies
      .map((o) => { const p = engine.projectWorldToScreen(o.x, o.y, o.z); return { id: o.id, d: Math.hypot(p.x - e.clientX, p.y - e.clientY) }; })
      .sort((p, q) => p.d - q.d)[0];
    if (near && near.d < 95) choose(near.id);
    return;
  }
  // Any finger, any time: hitting something in the air comes first
  const flyer = flyingAt(e.clientX, e.clientY);
  if (flyer !== undefined) {
    taps.push(flyer);
    return;
  }
  if (pointer.down || finale > 0) return;
  // The shaking water is waiting for a finger: the wave starts right there
  if (sim.ready()) {
    const w = toWater(e.clientX, e.clientY);
    if (w) sim.release(w.x, w.z);
    return;
  }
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
  offered = false;
  pouring = 0;
  gaze = 0;
  great.fill = great.goal = round / POURS;
  result.classList.remove('on');
  result.setAttribute('inert', '');
  closeChoice();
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
  'Hold by the duck to raise a swell',
  'Let go when the ring turns gold',
  'Tap it while it is up',
  'Every hit brings another. Link them all',
];
let lesson = 0;
let lessonFor = Infinity;
function say(text: string, seconds = Infinity): void {
  hint.textContent = text;
  hint.classList.toggle('gone', text === '');
  lessonFor = seconds;
}
function learned(step: number): void {
  if (step < lesson) return;
  lesson = step + 1;
  say(LESSONS[lesson] ?? '', lesson >= 3 ? 7 : Infinity);
}

let resizeNeeded = true;
window.addEventListener('resize', () => { resizeNeeded = true; });
window.visualViewport?.addEventListener('resize', () => { resizeNeeded = true; });

let slow = 1;
let slowFor = 0;
let streakFor = 0;
let finale = 0;
let wasCrest = false;
let toldCool = false;
let offered = false;
let best = 0;
let runBest = 0;
let float = 0;
let wasReady = false;
try {
  best = Number(localStorage.getItem('launch-best')) || 0;
} catch {
  // Private windows may refuse storage
}
if (best > 1) bestEl.textContent = `Best ${best}`;

// ---- wet things drip, dry ones smoke
const pos = (o: THREE.Object3D): { x: number; y: number; z: number } => ({ x: o.position.x, y: o.position.y, z: o.position.z });

/** Hands this step's splashes to the liquid, and everything else to the engine. */
function flushEvents(): void {
  for (const s of state.events.spikes) fluid?.splash(s.x, s.z, sim.level, s.strength);
  engine.processSimEvents(state);
}
let dripDue = 0;
const sprays: Array<{ bell: number; left: number; size: number }> = [];
function shed(dt: number): void {
  dripDue += dt * 60;
  const n = Math.floor(dripDue);
  dripDue -= n;
  for (const e of state.enemies) {
    if (!e.airborne) continue;
    if (sim.isDry(e.id)) {
      if (Math.random() < n * 0.28) steam.puff(e.x, e.y, e.z, 0.42, 0.5, 0.42, 0.9);
      continue;
    }
    // Pouring off on the way up, then thinning out
    const rate = e.vy > 2 ? 1.6 : 0.45;
    for (let k = 0; k < n; k++) {
      if (Math.random() > rate) continue;
      const j = (): number => (Math.random() - 0.5) * 0.55;
fluid?.add(e.x + j(), e.y - 0.18 + j() * 0.4, e.z + j(), e.vx * 0.5 + j(), e.vy * 0.45, e.vz * 0.5 + j(), 0.035 + Math.random() * Math.random() * 0.06, 0.1);
    }
  }
  for (let i = sprays.length - 1; i >= 0; i--) {
    const s = sprays[i]!;
    if ((s.left -= dt) > 0) continue;
    const b = sim.bellById(s.bell);
    sound.hiss(Math.min(1, 0.25 + s.size * 5));
    for (let k = 0; k < 3 + s.size * 45; k++) steam.puff(b.x + (Math.random() - 0.5) * 0.8, b.y - 1.6 + Math.random() * 0.6, b.z + 0.4, 0.75, 1.6, 0.45, 1.6);
    sprays.splice(i, 1);
  }
  if (!fluid) return;
  const field = getWaveField(state);
  fluid.step(dt, (x, z) => field.sampleHeight(x, z) + sim.level);
  // A patter of rings where it comes down
  let rings = 0;
  for (const l of fluid.landings) {
    if (l.r < 0.05 || rings >= 5 || Math.random() > 0.3) continue;
    rings++;
    field.injectRadialImpulse(l.x, l.z, -0.05 - l.r * 0.35, 0.28);
  }
  const k = SKIES[round % SKIES.length]!;
  fluidSun.set(k.dir[0], k.dir[1], k.dir[2]).normalize();
  fluidKey.set(k.key).multiplyScalar(k.power * 0.34);
  fluid.setSky(fluidSun, fluidKey, fluidTop.set(k.top), fluidLow.set(k.horizon));
  const lights: Array<{ x: number; y: number; z: number; color: THREE.Color; power: number }> = [...items.lights];
  if (bolts.light.intensity > 1) lights.push({ ...pos(bolts.light), color: boltColor, power: bolts.light.intensity * 0.055 });
  if (molten.light.intensity > 1) lights.push({ ...pos(molten.light), color: hotColor, power: molten.light.intensity * 0.05 });
  fluid.setLights(lights);
}

/** The ring over the swell closes as it rises and turns gold on the crest. */
function drawSwell(): void {
  const on = sim.press.active;
  const crest = on && sim.press.charge > CREST;
  if (crest && !wasCrest) sound.align();
  wasCrest = crest;
  markEl.classList.toggle('on', on);
  markEl.classList.toggle('crest', crest);
  if (!on) return;
  if (sim.press.held > 0.25) learned(0);
  const p = engine.projectWorldToScreen(sim.press.x, 0.3 + sim.press.charge * 0.7, sim.press.z);
  markEl.style.transform = `translate(${p.x}px, ${p.y}px) scale(${1.75 - 0.75 * sim.press.charge}, ${(1.75 - 0.75 * sim.press.charge) * 0.62})`;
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
  const boil = Math.max(melting ? 1 : 0, Math.min(1, -sim.level * 3), Math.max(0, total - 0.55) * 0.35) * (sim.showing ? 0.12 : 1);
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
  if (shock) {
    shock.position.x = sim.waveR > 0 ? sim.waveX : 0;
    shock.position.z = sim.waveR > 0 ? sim.waveZ : 0;
  }
  const k = SKIES[round % SKIES.length]!;
  steamTint.set(k.horizon).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(k === SKIES[1] ? 0.6 : 0.95);
  steam.update(dt, engine.camera, steamTint, glow * 0.6);
}

function openChoice(ids: number[]): void {
  sim.show(ids);
  interp.reset();
  fluid?.clearAll();
  sprays.length = 0;
  say('');
  cards.replaceChildren(...ids.map((id) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--c', ITEM_COLORS[id - 1]!);
    const name = document.createElement('b');
    name.textContent = TOYS[id - 1]!.name;
    const what = document.createElement('span');
    what.textContent = TOYS[id - 1]!.power;
    b.append(name, what);
    b.addEventListener('click', () => { sound.unlock(); choose(id); });
    return b;
  }));
  const next = BELLS[sim.traits[round + 1] ?? 'plain'];
  nextName.textContent = `Next: ${next.name}`;
  nextWhat.textContent = next.what;
  choice.classList.add('on');
  choice.removeAttribute('inert');
}

function closeChoice(): void {
  choice.classList.remove('on');
  choice.setAttribute('inert', '');
}

function choose(id: number): void {
  if (!sim.dip(id)) return;
  sound.zap(3);
  closeChoice();
}

/** The great bell's middle: high over the pool, and further back on a wide screen so it still fits. */
const greatAt = { x: 0, y: 6.9, z: -5.2 };
let greatScale = 1;
let pouring = 0;
let gaze = 0;

function showTitle(): void {
  const left = POURS - round;
  title.querySelector('b')!.textContent = round === 0 ? 'Cast the great bell' : sim.isFinal() ? 'Ring the great bell' : `Great bell: ${round} of ${POURS}`;
  titleSub.textContent = sim.isFinal()
    ? `Three full chains of ${sim.need}`
    : round === 0
      ? `Melt five rounds of bells to fill it.${peal.length ? ` You have cast ${peal.length} of ${PEAL}.` : ''}`
      : `${left} more to fill it. ${BELLS[sim.trait].name}: ${BELLS[sim.trait].what.toLowerCase()}`;
  title.classList.add('on');
  titleFor = 4.5;
}
let titleFor = 0;

function row(count: number, latest: number): string {
  return Array.from({ length: PEAL }, (_, i) => `<i class="${i < count ? 'cast' : ''}${i === latest ? ' new' : ''}"></i>`).join('');
}

/** The run is over: what you made, and how far along the peal is. */
function finishRun(): void {
  if (peal.length >= PEAL) peal.length = 0;
  peal.push({ toys: [...sim.gilded], best: bestOfRun });
  write('launch-peal', peal);
  write('launch-run', null);
  result.querySelector('h2')!.textContent = peal.length === PEAL ? 'The peal is complete' : 'You cast a great bell';
  result.querySelector('#row')!.innerHTML = row(peal.length, peal.length - 1);
  result.querySelector('p')!.textContent = peal.length === PEAL
    ? 'All eight are hung. Listen.'
    : `${peal.length} of ${PEAL} in your peal. Each one adds a note to the tune.`;
  const toys = result.querySelector('#made')!;
  toys.innerHTML = [...sim.gilded].map((id) => `<span style="--c:${ITEM_COLORS[id - 1]}">${TOYS[id - 1]!.name}</span>`).join('') + `<span>Best run ${bestOfRun}</span>`;
  result.classList.add('on');
  result.removeAttribute('inert');
  sound.peal(peal.length);
}

function newRun(): void {
  sound.unlock();
  result.classList.remove('on');
  result.setAttribute('inert', '');
  flash.classList.add('on');
  round = -1;
  sim.gilded.clear();
  sim.deal();
  bestOfRun = 0;
  great.fill = great.goal = 0;
  nextRound();
}
document.getElementById('again')!.addEventListener('click', newRun);

/** New light, new bells, a full pool. */
function nextRound(): void {
  round++;
  sim.reset(round);
  interp.reset();
  engine.clearVfx();
  molten.clear();
  fluid?.clearAll();
  sprays.length = 0;
  steam.clear();
  bolts.clear();
  hang();
  finale = 0;
  offered = false;
  gaze = 0;
  window.setTimeout(() => flash.classList.remove('on'), 250);
  engine.setMood('twilight');
  saveRun();
  showTitle();
}

/** Every bell gone: dip a toy, then the bronze runs up into the great bell and the evening moves on. */
function runFinale(real: number): void {
  if (finale === 0) {
    if (!sim.done()) return;
    finale = 0.0001;
    pointer.down = false;
    say(!sim.isFinal() && runBest > 1 ? `${runBest} in a row!` : '');
    runBest = 0;
    return;
  }
  if (sim.isFinal()) {
    const before = finale;
    finale += real;
    gaze = 5;
    if (finale < 4.2 && Math.floor(before / 0.15) !== Math.floor(finale / 0.15)) {
      const k = Math.floor(finale / 0.15);
      const a = k * 2.4;
      state.events.spikes.push({ x: Math.cos(a) * 2.9, z: Math.sin(a) * 2.9, strength: 1.1, deadCenter: true } as (typeof state.events.spikes)[number]);
      sparks(Math.cos(a * 1.3) * 3.2, 4.5 + (k % 4) * 0.9, -3.6 + Math.sin(a) * 1.4, 2);
      if (k % 9 === 0) { great.hit(0.9); sound.great(true); }
      flushEvents();
      state.events.spikes.length = 0;
      state.events.sparkBursts.length = 0;
    }
    if (before < 4.4 && finale >= 4.4) finishRun();
    return;
  }
  // Before the next round, the bronze in the pool is good for one toy
  if (finale >= 1.5 && !offered) {
    offered = true;
    const ids = sim.offer();
    if (ids.length > 0) openChoice(ids);
  }
  if (sim.showing && !(sim.showing.picked >= 0 && sim.showing.t > DIP_S)) return;
  const before = finale;
  finale += real;
  if (before < 1.6 && finale >= 1.6) {
    pouring = 1.7;
    gaze = 5;
    great.pourTo((round + 1) / POURS);
    sound.pour();
    say(round + 1 === POURS ? 'The great bell is full' : `Great bell: ${round + 1} of ${POURS}`);
  }
  if (before < 4.3 && finale >= 4.3) flash.classList.add('on');
  if (before < 4.65 && finale >= 4.65) {
    nextRound();
    say('');
  }
}

/** Bronze lifting out of the pool into the great bell. */
function runPour(real: number): void {
  if (pouring <= 0) return;
  pouring -= real;
  for (let i = 0; i < 2; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 1.3;
    const j = (): number => (Math.random() - 0.5) * 0.8;
    molten.rise({ x: Math.cos(a) * r, y: sim.level, z: 0.2 + Math.sin(a) * r }, { x: greatAt.x + j(), y: greatAt.y - 1.2 * greatScale, z: greatAt.z + j() }, 0.04 + Math.random() * 0.06, 0.95);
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
    const { x, z, power, hit, crest } = ev.erupted;
    sound.erupt(power, hit);
    out.spikes.push({ x, z, strength: 0.45 + power * 0.95, deadCenter: power > 0.95 } as (typeof out.spikes)[number]);
    out.cameraTraumaAdd += 0.1 + power * 0.28;
    if (hit > 0) learned(0);
    if (crest && hit > 0) {
      learned(1);
      banner(hit > 1 ? `Crest! ${hit} up` : 'Crest!', { x, y: 1.6, z }, 0.9);
      float = 2.5;
    }
  }
  for (const f of ev.frozen) {
    sound.zap(f.count);
    learned(2);
    if (f.count >= sim.need) learned(3);
    const e = state.enemies.find((o) => o.id === f.id);
    if (!e) continue;
    sparks(e.x, e.y, e.z, 0.6);
    // Down from the sky for the first, across from the last one for the rest
    if (f.count === 1) bolts.strike({ x: e.x + 0.7, y: e.y + 4, z: e.z - 1.2 }, e, 0.9, 0.2);
    out.cameraTraumaAdd += 0.06 * f.count;
    if (f.count > 1) banner(f.count === sim.need ? 'Full chain!' : `${f.count} of ${sim.need}`, e, 0.8);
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
    const b = sim.bellById(s.bell);
    if (e) bolts.strike(e, { x: b.x, y: b.y - 1.2, z: b.z }, 0.8, 0.18);
  }
  for (const id of ev.melted) {
    const b = sim.bellById(id);
    sound.melt();
    out.cameraTraumaAdd += 0.5;
    slow = calm ? 0.8 : 0.35;
    slowFor = 0.7;
    say('');
    sparks(b.x, b.y - 1.2, b.z + 0.4, 2);
  }
  if (ev.greatRang > 0) {
    sound.great(true);
    great.hit(0.8);
    out.cameraTraumaAdd += 0.7;
    slow = calm ? 0.8 : 0.3;
    slowFor = 0.8;
    const left = GREAT_CHAINS - ev.greatRang;
    if (left > 0) say(left === 1 ? 'One more!' : 'Two more', 3);
  }
  if (ev.tooCold) say('Not hot enough yet. Keep hitting it', 3);
  if (ev.wrong !== null) {
    sound.wrong();
    say('Follow the order at the top', 3);
  }
  if (sim.roughAt) {
    out.spikes.push({ ...sim.roughAt, strength: 0.5, deadCenter: false } as (typeof out.spikes)[number]);
    sim.roughAt = null;
  }
  if (ev.wave) {
    sound.wave();
    out.spikes.push({ x: sim.waveX, z: sim.waveZ, strength: 1.3, deadCenter: true } as (typeof out.spikes)[number]);
    out.cameraTraumaAdd += 0.6;
    state.triadShockwaveTimer = 1;
    state.triadShockwaveRadius = 0.3;
    const b = sim.bells()[0];
    if (b) {
      b.hitFlash = 1;
      b.angVel = 3;
    }
    float = 2.6;
  }
  for (const p of ev.powers) {
    sound.power();
    sparks(p.x, p.y, p.z, 1);
    if (p.id === 2) items.split(p.x, p.y, p.z);
  }
  if (ev.dipped) {
    sound.hiss(1);
    sound.splash(0.8);
    const { x, z } = ev.dipped;
    out.spikes.push({ x, z, strength: 0.5, deadCenter: false } as (typeof out.spikes)[number]);
    for (let i = 0; i < 9; i++) steam.puff(x, sim.level + 0.1, z, 0.7, 1.8, 0.35, 1.5);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      molten.pour({ x, y: sim.level + 0.5, z }, { x: x + Math.cos(a) * 1.5, y: sim.level, z: z + Math.sin(a) * 1.5 }, 0.04 + Math.random() * 0.05);
    }
  }
  if (ev.gilded !== null) {
    sound.gilded();
    out.cameraTraumaAdd += 0.25;
    cam.kick = 0.8;
    const e = state.enemies.find((o) => o.id === ev.gilded);
    if (e) sparks(e.x, 0.6, e.z, 2);
    say(`${TOYS[ev.gilded - 1]!.name}: ${TOYS[ev.gilded - 1]!.power.toLowerCase()}`, 2.2);
  }
  for (const s of ev.spawned) {
    sound.pop(state.enemies.length);
    out.spikes.push({ x: s.x, z: s.z, strength: 0.4, deadCenter: false } as (typeof out.spikes)[number]);
  }
  for (const c of ev.cooled) {
    const b = sim.bellById(c.bell);
    // Spray arcs up onto the metal and flashes off as steam
    for (let i = 0; i < Math.min(34, 10 + c.loss * 150); i++) {
      const t = 0.5 + Math.random() * 0.25;
      const tx = b.x + (Math.random() - 0.5) * 1.0;
      const ty = b.y - 1.5 + (Math.random() - 0.5) * 0.9;
      const tz = b.z + 0.3;
      const x = c.x + (Math.random() - 0.5) * 0.5;
      const z = c.z + (Math.random() - 0.5) * 0.5;
fluid?.add(x, 0.2, z, (tx - x) / t, (ty - 0.2) / t + 0.5 * GRAVITY * t, (tz - z) / t, 0.045 + Math.random() * 0.05, 0.3);
    }
    sprays.push({ bell: c.bell, left: 0.6, size: c.loss });
    if (!toldCool && c.loss > 0.04) {
      toldCool = true;
      say('Splashes cool the bell', 4);
    }
  }
  for (const w of ev.quenched) {
    sound.hiss(0.35);
    for (let i = 0; i < 4; i++) steam.puff(w.x, sim.level + 0.1, w.z, 0.7, 1.5, 0.4, 1.4);
  }
  for (const r of ev.rings) {
    if (r.bell === 3) {
      sound.great(false);
      great.hit(0.12);
    } else sound.ring(r.chain, r.speed);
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
    bestOfRun = Math.max(bestOfRun, r.chain);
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
  flushEvents();
}

let last = 0;
let acc = 0;
let time = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (resizeNeeded) {
    resizeNeeded = false;
    engine.resize(window.innerWidth, window.innerHeight);
    // A wide screen sees less sky, so the great bell hangs lower, further off and smaller
    const tall = window.innerWidth < window.innerHeight;
    Object.assign(greatAt, tall ? { y: 6.9, z: -5.2 } : { y: 5.85, z: -7.4 });
    greatScale = tall ? 1 : 0.62;
    Object.assign(sim.great, { y: greatAt.y - 0.4 + sim.great.ropeLength, z: greatAt.z + 0.5 });
    sim.halfWidth = window.innerWidth < window.innerHeight ? 1.9 : 9;
  }
  const real = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;

  // After the big wave the world slows while everything hangs up there, ripe for rapid fire
  float = sim.inAir() > 0 || sim.waveR > 0 ? float - real : 0;
  // Lightning buys you time to reach for the next one
  if (sim.links.length > 0 && !sim.firing) slow = Math.max(0.5, slow - real * 6);
  else if (float > 0 && float < 2.2) slow = Math.max(0.5, slow - real * 2.5);
  else if (slowFor > 0) slowFor -= real;
  else slow = Math.min(1, slow + real * 3.5);
  const dt = real * slow;
  time += dt;
  acc += dt;

  if (pointer.down) {
    const w = toWater(pointer.sx, pointer.sy);
    if (w) {
      pointer.x = w.x;
      pointer.z = w.z + FINGER_LEAD;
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
    if (ready) say(sim.waves === 0 ? 'The set is complete. Touch the water!' : 'Touch the water!');
    else if (hint.textContent?.endsWith('Touch the water!')) say(sim.isFinal() ? `Chain all ${sim.need} to ring it` : `Chain all ${sim.need} to melt the bell`, 5);
  }
  // No resetting a good run with a stray tap
  document.body.classList.toggle('busy', sim.inAir() > 0);
  callEl.classList.toggle('on', ready);
  if (ready) {
    const p = engine.projectWorldToScreen(0, 0.2, 0);
    callEl.style.transform = `translate(${p.x}px, ${p.y}px) scale(1.5, 0.9)`;
  }

  runFinale(real);
  runPour(real);
  if (titleFor > 0 && (titleFor -= real) <= 0) title.classList.remove('on');
  runForge(real, dt);
  const linked = sim.links.map((id) => state.enemies.find((e) => e.id === id)!);
  bolts.update(real, linked);
  // One marker per member of the set: coloured once it is here, bright once the water is charged, big while linked
  const hotTarget = sim.target();
  const about = sim.trait === 'plain' ? '' : BELLS[sim.trait].name;
  if (aboutEl.textContent !== about) aboutEl.textContent = about;
  document.body.classList.toggle('finish', sim.links.length >= sim.need && hotTarget >= 0 && sim.heat[hotTarget]! >= FINISH_FROM);
  for (let i = 0; i < MAX_ITEMS; i++) {
    const el = pips.children[i] as HTMLElement;
    el.classList.toggle('off', i >= sim.need);
    el.classList.toggle('here', i < state.enemies.length);
    el.classList.toggle('lit', i < sim.fires);
    const place = sim.complete() ? sim.order.indexOf(i + 1) : -1;
    if (el.style.order !== String(Math.max(0, place))) el.style.order = String(Math.max(0, place));
    el.classList.toggle('next', place >= 0 && sim.nextInOrder() === i + 1 && sim.complete());
    el.classList.toggle('gold', sim.gilded.has(i + 1));
    el.classList.toggle('linked', sim.links.includes(i + 1));
  }
  state.triadShockwaveTimer = Math.max(0, state.triadShockwaveTimer - dt);
  state.triadShockwaveRadius = sim.waveR > 0 ? sim.waveR * 1.2 : state.triadShockwaveRadius + dt * 8;
  if (sim.waveR > 0) state.triadShockwaveTimer = 1;

  // A ring on everything you can hit, closing as it falls towards the water
  state.enemies.forEach((e, i) => {
    const el = tapEls[i];
    if (!el) return;
    const on = !sim.showing && sim.tappable(e) && (e.vy < 5 || sim.links.length > 0);
    el.classList.toggle('on', on);
    if (!on) return;
    const p = engine.projectWorldToScreen(e.x, e.y, e.z);
    const left = (e.vy + Math.sqrt(e.vy * e.vy + 2 * GRAVITY * e.y)) / GRAVITY;
    el.classList.toggle('late', left < 0.5);
    el.classList.toggle('next', sim.nextInOrder() === e.id);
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
  if (gaze > 0) { top = Math.max(top, gaze); side = 0; }
  if (sim.isFinal()) top = Math.max(top, 2.6); // the great bell stays in view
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
  great.update(real, time, greatAt, greatScale);
  drawSwell();
  shed(dt);
  interp.render(state, acc / DT, (mix) => {
    items.update(state.enemies, (id) => sim.gilded.has(id), (id) => sim.isDry(id), (id) => sim.links.includes(id), dt, time);
    // The bell's bronze still glowing at the bottom of the pool
    if (sim.showing) items.lights.push({ x: 0, y: sim.level - 0.1, z: 0.4, color: bronze, power: 2.6 + 0.4 * Math.sin(time * 3) });
    engine.renderFrame(state, dt, time, 0, interp.prevWave, mix);
  });
}

// The way back to the start screen, where there is one
const menu = document.getElementById('menu') as HTMLAnchorElement;
menu.hidden = !/\/launch(\.html)?$/.test(window.location.pathname);
menu.addEventListener('click', (e) => {
  if (window.parent === window) return;
  e.preventDefault();
  sound.suspend(true);
  window.parent.postMessage('antinode-menu', '*');
});

async function boot(): Promise<void> {
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); // let "Filling the pool" paint
  await engine.init(state);
  hang();
  showTitle();
  if (round > 0 || peal.length > 0) {
    // Been here before
    lesson = LESSONS.length;
    say('');
  }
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
