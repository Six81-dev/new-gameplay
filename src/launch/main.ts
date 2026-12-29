/**
 * src/launch/main.ts
 * The launch toy: press the water, let go, throw things at a bell. Opens straight into play.
 */

import * as THREE from 'three';
import { createRenderEngine } from '../rendering/renderEngine';
import { RenderInterpolator } from '../rendering/renderInterpolator';
import { createInitialSimState, getWaveField } from '../sim/stepSim';
import { WORLD_CONSTANTS } from '../sim/types';
import { GRAVITY, LaunchSim, makeBell, shotFor } from './launchSim';
import { LaunchSound } from './launchSound';

const DT = WORLD_CONSTANTS.FIXED_DT;
const DOTS = 26;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const hint = document.getElementById('hint')!;
const streakEl = document.getElementById('streak')!;
const muteBtn = document.getElementById('mute') as HTMLButtonElement;
const resetBtn = document.getElementById('reset') as HTMLButtonElement;
const veil = document.getElementById('veil')!;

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
const HIDE = /^(RimHammer_|BrassStylusRig|StylusFootprintRing|SanctuaryBrazier|FallenCorniceBlocks|CompassInlays|OculusSunShaft|DiegeticVortexRibbon|DiegeticTriadShockwave)/;

const dotGeo = new THREE.SphereGeometry(0.085, 12, 10);
const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.1, 1.6), transparent: true, opacity: 1, depthWrite: false });
const dots = new THREE.InstancedMesh(dotGeo, dotMat, DOTS * 4);
dots.frustumCulled = false;
dots.count = 0;

const engine = createRenderEngine(canvas, {
  pose,
  sky: { clouds: 0.75 },
  tweakMood(rig) {
    // Last light: sun low behind the bell, warm horizon under a deep blue sky
    rig.keyDirection.set(-0.62, 0.42, -0.66).normalize();
    rig.keyColor.set('#ffb070');
    rig.keyIntensity = 4.6;
    rig.fillColor.set('#7f9fe0');
    rig.fillIntensity = 0.95;
    rig.skyTopColor.set('#1d3a78');
    rig.skyHorizonColor.set('#ff9a5c');
    rig.fogColor.set('#c98a6a');
    rig.fogDensity = 0.007;
    rig.exposure = 1.16;
  },
  dress({ opaqueScene, waterVfxScene }) {
    const drop: THREE.Object3D[] = [];
    for (const scene of [opaqueScene, waterVfxScene]) scene.traverse((o) => { if (HIDE.test(o.name)) drop.push(o); });
    for (const o of drop) o.removeFromParent();
    waterVfxScene.add(dots);
  },
});

const state = createInitialSimState('trials', 1);
state.phase = 'playing';
state.mood = 'twilight';
state.onboarding.active = false;
state.bells = [makeBell(state.bells[0]!)];
const sim = new LaunchSim(state, getWaveField(state));
const sound = new LaunchSound();
const interp = new RenderInterpolator(WORLD_CONSTANTS.GRID_SIZE * WORLD_CONSTANTS.GRID_SIZE);

// ---- one finger, or the mouse
const pointer = { id: -1, down: false, sx: 0, sy: 0, x: 0, z: 0 };

function track(e: PointerEvent): void {
  pointer.sx = e.clientX;
  pointer.sy = e.clientY;
}
canvas.addEventListener('pointerdown', (e) => {
  if (pointer.down || e.button > 0) return;
  e.preventDefault();
  sound.unlock();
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
  if (e.pointerId !== pointer.id) return;
  sound.unlock(); // iOS only allows audio from the end of a touch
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
  sim.reset();
  interp.reset();
  engine.clearVfx();
});
document.addEventListener('visibilitychange', () => {
  sound.suspend(document.hidden);
  pointer.down = false;
  pointer.id = -1;
});

// ---- two lines of help, then silence
let lesson = 0;
function teach(next: number): void {
  if (next <= lesson) return;
  lesson = next;
  hint.textContent = lesson === 1 ? 'Now press the near side of one to throw it at the bell' : '';
  hint.classList.toggle('gone', lesson >= 2);
}

let resizeNeeded = true;
window.addEventListener('resize', () => { resizeNeeded = true; });
window.visualViewport?.addEventListener('resize', () => { resizeNeeded = true; });

let slow = 1;
let slowFor = 0;
let streakFor = 0;
const m = new THREE.Matrix4();

function drawAim(): void {
  let n = 0;
  if (sim.press.active) {
    const bell = state.bells[0]!;
    for (const e of state.enemies) {
      const s = shotFor(sim.press, e);
      if (!s) continue;
      const y0 = Math.max(e.y, 0.1);
      for (let i = 1; i <= DOTS; i++) {
        const t = i * 0.062;
        const y = y0 + s.vy * t - 0.5 * GRAVITY * t * t;
        const z = e.z + s.vz * t;
        if (y < 0.05 || z < bell.z - 0.2) break;
        const k = 1.15 - (i / DOTS) * 0.75;
        m.makeScale(k, k, k).setPosition(e.x + s.vx * t, y, z);
        dots.setMatrixAt(n++, m);
      }
    }
  }
  dots.count = n;
  dots.instanceMatrix.needsUpdate = true;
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
    if (hit > 0) teach(1);
  }
  for (const r of ev.rings) {
    sound.ring(r.streak, r.speed);
    for (const d of [-1, 0, 1]) {
      out.sparkBursts.push({ x: r.x + d * 0.2, y: r.y - 0.1, z: r.z + 0.5, dirX: d * 0.8, dirY: 0.5, dirZ: 0.9, intensity: 1.4, bellDegree: 'I' });
    }
    out.cameraTraumaAdd += 0.42;
    cam.kick = 1;
    slow = calm ? 1 : 0.28;
    slowFor = 0.42;
    teach(2);
    if (r.streak > 1) {
      const p = engine.projectWorldToScreen(r.x, r.y + 1.1, r.z);
      streakEl.textContent = `${r.streak} in a row`;
      streakEl.style.left = `${p.x}px`;
      streakEl.style.top = `${p.y}px`;
      streakEl.classList.add('on');
      streakFor = 1.5;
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
  }
  const real = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;

  if (slowFor > 0) slowFor -= real;
  else slow = Math.min(1, slow + real * 3.5);
  const dt = real * slow;
  time += dt;
  acc += dt;

  if (pointer.down) {
    const hit = engine.getScreenToWater(pointer.sx, pointer.sy);
    if (hit) {
      pointer.x = hit.x;
      pointer.z = hit.z;
    }
  }
  while (acc >= DT) {
    interp.capture(state);
    sim.step(DT, pointer.down, pointer.x, pointer.z);
    acc -= DT;
    handleEvents();
  }
  sound.setCharge(sim.press.active, sim.press.charge);

  // The engine's own marker shows where you are pressing and how full the charge is
  state.stylusX = sim.press.x;
  state.stylusZ = sim.press.z;
  state.stylusLift = sim.press.active ? 1 : 0;
  state.plungeChargeNorm = sim.press.charge;

  // Follow whatever is highest, but hold still while aiming
  let top = 0;
  let side = 0;
  for (const e of state.enemies) if (e.airborne && e.y > top) { top = e.y; side = e.x; }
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
