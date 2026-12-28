/**
 * src/ui/demoOverlay.ts
 * Cinema-grade matte obsidian-glass & brushed-bronze overlay for the
 * 7-Chapter Real-Time Animated Multi-Camera 3D Explainer / Demonstration Theater.
 *
 * Zero external assets, fonts, or CDNs. Reuses pooled SVG/DOM callout nodes per frame
 * and clamps + vertically de-overlaps projected 3D leader-line pills on Desktop & Mobile.
 */

import type { DemoCallout, DemoFrameView } from '../contracts';
import type { InputDeviceKind } from '../sim/types';

export interface DemoOverlayCallbacks {
  onPrev: () => void;
  onNext: () => void;
  onTogglePause: () => void;
  onSelectChapter: (index: number) => void;
  onPlayNow: () => void;
  onExit: () => void;
}

export interface DemoOverlayView {
  update: (
    view: DemoFrameView | null,
    projectWorldToScreen: (x: number, y: number, z: number) => { x: number; y: number; visible: boolean },
    device: InputDeviceKind,
  ) => void;
  dispose: () => void;
}

const STYLE_ID = 'antinode-demo-styles';
const MAX_CALLOUT_POOL = 6;

const DEMO_CSS = `
.antinode-demo-root {
  position: fixed;
  inset: 0;
  z-index: 45;
  pointer-events: none;
  color: #ece4d4;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  --an-d-bronze: #c69a5c;
  --an-d-bronze-bright: #e4be82;
  --an-d-obsidian: rgba(12, 15, 20, 0.72);
  --an-d-obsidian-solid: rgba(11, 14, 19, 0.84);
  --an-d-serif: Georgia, 'Times New Roman', serif;
  --an-d-safe-top: env(safe-area-inset-top, 0px);
  --an-d-safe-right: env(safe-area-inset-right, 0px);
  --an-d-safe-bottom: env(safe-area-inset-bottom, 0px);
  --an-d-safe-left: env(safe-area-inset-left, 0px);
}

.antinode-demo-root.hidden {
  display: none;
}

/* Top cinema letterbox accent & strip */
.antinode-demo-topbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: calc(12px + var(--an-d-safe-top)) calc(18px + var(--an-d-safe-right)) 14px calc(18px + var(--an-d-safe-left));
  background: linear-gradient(180deg, rgba(6, 8, 11, 0.78) 0%, rgba(6, 8, 11, 0.34) 68%, transparent 100%);
  pointer-events: none;
}

.antinode-demo-top-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.antinode-demo-counter {
  padding: 5px 10px;
  background: var(--an-d-obsidian);
  border: 1px solid rgba(198, 154, 92, 0.45);
  border-radius: 2px;
  font-size: 0.68rem;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.2em;
  color: var(--an-d-bronze-bright);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.antinode-demo-camlabel {
  padding: 5px 11px;
  background: rgba(12, 15, 20, 0.56);
  border: 1px solid rgba(236, 228, 212, 0.16);
  border-radius: 2px;
  font-size: 0.62rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: rgba(236, 228, 212, 0.88);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: min(360px, 52vw);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

.antinode-demo-slowmo {
  padding: 5px 10px;
  background: rgba(204, 134, 42, 0.22);
  border: 1px solid rgba(242, 192, 102, 0.82);
  border-radius: 2px;
  font-size: 0.6rem;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: #ffe3aa;
  animation: an-demo-pulse 1.1s ease-in-out infinite;
}

.antinode-demo-slowmo.hidden {
  display: none;
}

@keyframes an-demo-pulse {
  0%, 100% {
    opacity: 0.82;
    box-shadow: 0 0 0 rgba(242, 192, 102, 0.0);
  }
  50% {
    opacity: 1;
    box-shadow: 0 0 14px rgba(242, 192, 102, 0.45);
  }
}

.antinode-demo-btn {
  appearance: none;
  pointer-events: auto;
  cursor: pointer;
  border: 1px solid rgba(198, 154, 92, 0.48);
  background: var(--an-d-obsidian);
  color: #ece4d4;
  border-radius: 2px;
  padding: 7px 13px;
  font-family: inherit;
  font-size: 0.64rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  touch-action: manipulation;
  white-space: nowrap;
}

.antinode-demo-btn:hover,
.antinode-demo-btn:focus-visible {
  border-color: var(--an-d-bronze-bright);
  background: rgba(198, 154, 92, 0.22);
  color: #fff6e6;
  outline: none;
}

.antinode-demo-btn-primary {
  border-color: var(--an-d-bronze-bright);
  background: rgba(198, 154, 92, 0.24);
  color: #fff4df;
  font-weight: 600;
}

.antinode-demo-btn-quiet {
  border-color: rgba(236, 228, 212, 0.22);
  background: rgba(12, 15, 20, 0.5);
  color: rgba(236, 228, 212, 0.78);
}

.antinode-demo-btn-icon {
  padding: 7px 11px;
  min-width: 34px;
}

/* 3D World-Anchored SVG Leader Lines & Callout Pills */
.antinode-demo-svg {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  pointer-events: none;
  overflow: visible;
}

.antinode-demo-callout-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.antinode-demo-pill {
  position: fixed;
  top: 0;
  left: 0;
  max-width: 215px;
  padding: 6px 10px;
  background: var(--an-d-obsidian-solid);
  border: 1px solid rgba(198, 154, 92, 0.45);
  border-radius: 2px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  pointer-events: none;
  will-change: transform;
}

.antinode-demo-pill.emph {
  border-color: rgba(238, 198, 130, 0.92);
  box-shadow: 0 0 18px rgba(228, 190, 130, 0.22), 0 8px 24px rgba(0, 0, 0, 0.52);
}

.antinode-demo-pill-title {
  font-family: var(--an-d-serif);
  font-size: 0.74rem;
  letter-spacing: 0.04em;
  color: #f4ecdd;
  line-height: 1.2;
}

.antinode-demo-pill.emph .antinode-demo-pill-title {
  color: #fff3da;
}

.antinode-demo-pill-sub {
  margin-top: 2px;
  font-size: 0.58rem;
  letter-spacing: 0.08em;
  color: rgba(228, 190, 130, 0.82);
  line-height: 1.25;
}

/* Bottom cinema narration dock */
.antinode-demo-dock-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 18px calc(16px + var(--an-d-safe-right)) calc(14px + var(--an-d-safe-bottom)) calc(16px + var(--an-d-safe-left));
  background: linear-gradient(0deg, rgba(6, 8, 11, 0.86) 0%, rgba(6, 8, 11, 0.48) 70%, transparent 100%);
  pointer-events: none;
}

.antinode-demo-input-badge {
  padding: 5px 14px;
  background: rgba(198, 154, 92, 0.26);
  border: 1px solid rgba(242, 204, 136, 0.92);
  border-radius: 999px;
  font-size: 0.64rem;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: #fff4dd;
  box-shadow: 0 0 18px rgba(228, 190, 130, 0.34);
  animation: an-demo-badge-glow 0.95s ease-in-out infinite;
}

.antinode-demo-input-badge.hidden {
  display: none;
}

@keyframes an-demo-badge-glow {
  0%, 100% {
    transform: scale(1);
    box-shadow: 0 0 12px rgba(228, 190, 130, 0.26);
  }
  50% {
    transform: scale(1.03);
    box-shadow: 0 0 22px rgba(228, 190, 130, 0.52);
  }
}

.antinode-demo-dock {
  width: min(860px, 100%);
  background: var(--an-d-obsidian);
  border: 1px solid rgba(198, 154, 92, 0.38);
  border-radius: 3px;
  padding: 13px 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  pointer-events: auto;
}

.antinode-demo-copy-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.antinode-demo-copy {
  min-width: 0;
  flex: 1 1 auto;
}

.antinode-demo-heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
}

.antinode-demo-title {
  margin: 0;
  font-family: var(--an-d-serif);
  font-size: clamp(1rem, 2.2vw, 1.24rem);
  font-weight: 400;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #f4ecdd;
}

.antinode-demo-sub {
  font-family: var(--an-d-serif);
  font-style: italic;
  font-size: clamp(0.76rem, 1.5vw, 0.88rem);
  color: var(--an-d-bronze-bright);
}

.antinode-demo-desc {
  margin: 5px 0 0;
  font-size: clamp(0.7rem, 1.3vw, 0.79rem);
  line-height: 1.44;
  color: rgba(236, 228, 212, 0.84);
}

.antinode-demo-hint {
  margin-top: 6px;
  display: inline-block;
  padding: 3px 9px;
  border: 1px solid rgba(198, 154, 92, 0.28);
  border-radius: 2px;
  background: rgba(198, 154, 92, 0.08);
  font-size: 0.6rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(228, 190, 130, 0.9);
}

.antinode-demo-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: wrap;
  justify-content: flex-end;
}

/* 7 clickable chapter progress segments */
.antinode-demo-progress-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  width: 100%;
}

.antinode-demo-seg {
  appearance: none;
  background: transparent;
  border: 0;
  padding: 5px 0 2px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  text-align: left;
  touch-action: manipulation;
}

.antinode-demo-seg-track {
  position: relative;
  width: 100%;
  height: 3px;
  background: rgba(236, 228, 212, 0.16);
  border-radius: 2px;
  overflow: hidden;
}

.antinode-demo-seg-fill {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 0%;
  background: linear-gradient(90deg, #b88a4a, #f0cf93);
  border-radius: 2px;
  transition: width 0.06s linear;
}

.antinode-demo-seg.active .antinode-demo-seg-track {
  background: rgba(198, 154, 92, 0.28);
  height: 4px;
}

.antinode-demo-seg-label {
  font-size: 0.52rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgba(236, 228, 212, 0.42);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.antinode-demo-seg.active .antinode-demo-seg-label {
  color: var(--an-d-bronze-bright);
}

.antinode-demo-seg.done .antinode-demo-seg-label {
  color: rgba(236, 228, 212, 0.72);
}

@media (max-width: 720px) {
  .antinode-demo-copy-row {
    flex-direction: column;
    gap: 8px;
  }
  .antinode-demo-controls {
    width: 100%;
    justify-content: space-between;
    gap: 4px;
    flex-wrap: nowrap;
  }
  .antinode-demo-controls .antinode-demo-btn {
    padding: 6px 8px;
    font-size: 0.56rem;
    letter-spacing: 0.12em;
    min-width: 0;
  }
  .antinode-demo-seg-label {
    display: none;
  }
  .antinode-demo-dock {
    padding: 10px 11px 9px;
    gap: 7px;
  }
  .antinode-demo-pill {
    max-width: 162px;
    padding: 4px 8px;
  }
  .antinode-demo-pill-title {
    font-size: 0.66rem;
  }
  .antinode-demo-pill-sub {
    font-size: 0.52rem;
  }
  .antinode-demo-camlabel {
    max-width: 48vw;
    font-size: 0.54rem;
  }
}

@media (max-height: 520px) {
  .antinode-demo-desc {
    display: none;
  }
  .antinode-demo-dock {
    padding: 8px 12px;
    gap: 6px;
  }
  .antinode-demo-seg-label {
    display: none;
  }
}
`;

interface CalloutPoolItem {
  pill: HTMLDivElement;
  titleEl: HTMLDivElement;
  subEl: HTMLDivElement;
  dotOuter: SVGCircleElement;
  dotInner: SVGCircleElement;
  line: SVGPolylineElement;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NS, tag);
}

export function createDemoOverlay(
  host: HTMLElement,
  callbacks: DemoOverlayCallbacks,
): DemoOverlayView {
  let styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  let ownsStyle = false;
  if (styleEl === null) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = DEMO_CSS;
    document.head.appendChild(styleEl);
    ownsStyle = true;
  }

  const root = document.createElement('div');
  root.className = 'antinode-demo-root hidden';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'ANTINODE Live Explainer Theater');

  root.innerHTML = `
    <svg class="antinode-demo-svg" data-demo="svg" aria-hidden="true"></svg>
    <div class="antinode-demo-callout-layer" data-demo="callouts"></div>

    <div class="antinode-demo-topbar">
      <div class="antinode-demo-top-left">
        <div class="antinode-demo-counter" data-demo="counter">01 / 07</div>
        <div class="antinode-demo-camlabel" data-demo="camLabel">ESTABLISHING SWEEP</div>
        <div class="antinode-demo-slowmo hidden" data-demo="slowMo">SLOW-MO</div>
      </div>
      <button type="button" class="antinode-demo-btn antinode-demo-btn-primary" data-demo="skipPlay">Skip → Play</button>
    </div>

    <div class="antinode-demo-dock-wrap">
      <div class="antinode-demo-input-badge hidden" data-demo="inputBadge"></div>
      <div class="antinode-demo-dock">
        <div class="antinode-demo-copy-row">
          <div class="antinode-demo-copy">
            <div class="antinode-demo-heading">
              <h2 class="antinode-demo-title" data-demo="title">The Observatory & Goal</h2>
              <span class="antinode-demo-sub" data-demo="sub">No guns. No dash. Only waves.</span>
            </div>
            <p class="antinode-demo-desc" data-demo="desc"></p>
            <div class="antinode-demo-hint" data-demo="hint"></div>
          </div>

          <div class="antinode-demo-controls">
            <button type="button" class="antinode-demo-btn antinode-demo-btn-icon" data-demo="prev" aria-label="Previous chapter">Prev</button>
            <button type="button" class="antinode-demo-btn antinode-demo-btn-icon" data-demo="pause" aria-label="Pause or resume demonstration">Pause</button>
            <button type="button" class="antinode-demo-btn antinode-demo-btn-icon" data-demo="next" aria-label="Next chapter">Next</button>
            <button type="button" class="antinode-demo-btn antinode-demo-btn-primary" data-demo="playNow">Play Now</button>
            <button type="button" class="antinode-demo-btn antinode-demo-btn-quiet" data-demo="exit">Exit</button>
          </div>
        </div>

        <div class="antinode-demo-progress-row" data-demo="progressRow"></div>
      </div>
    </div>
  `;

  host.appendChild(root);

  const q = <T extends Element>(sel: string): T => {
    const el = root.querySelector(sel);
    if (!el) throw new Error(`DemoOverlay missing element: ${sel}`);
    return el as T;
  };

  const svgEl = q<SVGSVGElement>('[data-demo="svg"]');
  const calloutLayer = q<HTMLDivElement>('[data-demo="callouts"]');
  const counterEl = q<HTMLDivElement>('[data-demo="counter"]');
  const camLabelEl = q<HTMLDivElement>('[data-demo="camLabel"]');
  const slowMoEl = q<HTMLDivElement>('[data-demo="slowMo"]');
  const inputBadgeEl = q<HTMLDivElement>('[data-demo="inputBadge"]');
  const titleEl = q<HTMLHeadingElement>('[data-demo="title"]');
  const subEl = q<HTMLSpanElement>('[data-demo="sub"]');
  const descEl = q<HTMLParagraphElement>('[data-demo="desc"]');
  const hintEl = q<HTMLDivElement>('[data-demo="hint"]');
  const pauseBtn = q<HTMLButtonElement>('[data-demo="pause"]');
  const progressRow = q<HTMLDivElement>('[data-demo="progressRow"]');

  // Pre-allocate pooled 3D leader-line callouts
  const pool: CalloutPoolItem[] = [];
  for (let i = 0; i < MAX_CALLOUT_POOL; i++) {
    const line = createSvgEl('polyline');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke-width', '1.25');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('stroke-linejoin', 'round');
    line.style.display = 'none';
    svgEl.appendChild(line);

    const dotOuter = createSvgEl('circle');
    dotOuter.setAttribute('r', '5.5');
    dotOuter.setAttribute('fill', 'rgba(12, 15, 20, 0.55)');
    dotOuter.setAttribute('stroke-width', '1.3');
    dotOuter.style.display = 'none';
    svgEl.appendChild(dotOuter);

    const dotInner = createSvgEl('circle');
    dotInner.setAttribute('r', '2.1');
    dotInner.style.display = 'none';
    svgEl.appendChild(dotInner);

    const pill = document.createElement('div');
    pill.className = 'antinode-demo-pill';
    pill.style.display = 'none';
    const pTitle = document.createElement('div');
    pTitle.className = 'antinode-demo-pill-title';
    const pSub = document.createElement('div');
    pSub.className = 'antinode-demo-pill-sub';
    pill.appendChild(pTitle);
    pill.appendChild(pSub);
    calloutLayer.appendChild(pill);

    pool.push({ pill, titleEl: pTitle, subEl: pSub, dotOuter, dotInner, line });
  }

  let segBtns: HTMLButtonElement[] = [];
  let segFills: HTMLDivElement[] = [];
  let chaptersBuiltCount = 0;
  let currentlyActive = false;

  // Cached text values to minimize DOM writes
  let lastCounter = '';
  let lastCam = '';
  let lastSlowMo = false;
  let lastBadge = '';
  let lastTitle = '';
  let lastSub = '';
  let lastDesc = '';
  let lastHint = '';
  let lastPaused = false;

  const buildProgressSegments = (chapters: Array<{ title: string }>): void => {
    if (chapters.length === chaptersBuiltCount) return;
    chaptersBuiltCount = chapters.length;
    progressRow.innerHTML = '';
    progressRow.style.gridTemplateColumns = `repeat(${Math.max(1, chapters.length)}, 1fr)`;
    segBtns = [];
    segFills = [];
    chapters.forEach((ch, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'antinode-demo-seg';
      btn.dataset.chapter = String(idx);
      btn.setAttribute('aria-label', `Chapter ${idx + 1}: ${ch.title}`);

      const track = document.createElement('div');
      track.className = 'antinode-demo-seg-track';
      const fill = document.createElement('div');
      fill.className = 'antinode-demo-seg-fill';
      track.appendChild(fill);

      const lbl = document.createElement('span');
      lbl.className = 'antinode-demo-seg-label';
      const short = ch.title.replace(/^The\s+/i, '').split('&')[0]?.trim() ?? ch.title;
      lbl.textContent = `${idx + 1}. ${short}`;

      btn.appendChild(track);
      btn.appendChild(lbl);
      progressRow.appendChild(btn);
      segBtns.push(btn);
      segFills.push(fill);
    });
  };

  const handleClick = (ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const btn = target.closest<HTMLElement>('[data-demo]');
    if (btn) {
      const role = btn.dataset.demo;
      if (role === 'prev') {
        callbacks.onPrev();
        return;
      }
      if (role === 'next') {
        callbacks.onNext();
        return;
      }
      if (role === 'pause') {
        callbacks.onTogglePause();
        return;
      }
      if (role === 'playNow' || role === 'skipPlay') {
        callbacks.onPlayNow();
        return;
      }
      if (role === 'exit') {
        callbacks.onExit();
        return;
      }
    }

    const seg = target.closest<HTMLElement>('[data-chapter]');
    if (seg) {
      const idx = Number(seg.dataset.chapter);
      if (Number.isFinite(idx)) {
        callbacks.onSelectChapter(idx);
      }
    }
  };

  const handleKeyDown = (ev: KeyboardEvent): void => {
    if (!currentlyActive) return;
    if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      callbacks.onPrev();
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      callbacks.onNext();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      callbacks.onExit();
    } else if (ev.key === ' ') {
      const activeTag = document.activeElement?.tagName;
      if (activeTag !== 'BUTTON' && activeTag !== 'A') {
        ev.preventDefault();
        callbacks.onTogglePause();
      }
    }
  };

  root.addEventListener('click', handleClick);
  window.addEventListener('keydown', handleKeyDown);

  interface ProjectedCalloutLayout {
    item: DemoCallout;
    ax: number;
    ay: number;
    px: number;
    py: number;
    w: number;
    h: number;
    side: -1 | 1;
  }

  function hideCalloutItem(slot: CalloutPoolItem): void {
    slot.pill.style.display = 'none';
    slot.line.style.display = 'none';
    slot.dotOuter.style.display = 'none';
    slot.dotInner.style.display = 'none';
  }

  function updateCallouts(
    callouts: DemoCallout[],
    project: (x: number, y: number, z: number) => { x: number; y: number; visible: boolean },
  ): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const compact = vw < 720;
    const marginX = 14;
    const topbarEl = root.querySelector('.antinode-demo-topbar') as HTMLElement | null;
    const dockEl = root.querySelector('.antinode-demo-dock') as HTMLElement | null;
    const topRect = topbarEl ? topbarEl.getBoundingClientRect() : null;
    const dockRect = dockEl ? dockEl.getBoundingClientRect() : null;
    const badgeVisible = !inputBadgeEl.classList.contains('hidden');
    const badgeRect = badgeVisible ? inputBadgeEl.getBoundingClientRect() : null;

    const fallbackTop = compact ? 64 : 68;
    const topSafe = topRect && topRect.bottom > 0 ? Math.max(fallbackTop, Math.ceil(topRect.bottom + 12)) : fallbackTop;

    let rawBottom = compact ? vh - 250 : vh - 232;
    if (dockRect && dockRect.top > 0) {
      rawBottom = Math.min(rawBottom, Math.floor(dockRect.top - 14));
    }
    if (badgeRect && badgeRect.top > 0) {
      rawBottom = Math.min(rawBottom, Math.floor(badgeRect.top - 14));
    }
    const bottomSafe = Math.max(topSafe + 90, rawBottom);
    const estW = compact ? 156 : 196;
    const estH = compact ? 42 : 48;
    const gapY = 10;

    const layouts: ProjectedCalloutLayout[] = [];
    const count = Math.min(MAX_CALLOUT_POOL, callouts.length);

    for (let i = 0; i < count; i++) {
      const item = callouts[i];
      if (!item) continue;
      const p = project(item.worldPos[0], item.worldPos[1], item.worldPos[2]);
      if (!p.visible) continue;
      if (p.x < -80 || p.x > vw + 80 || p.y < -80 || p.y > vh + 80) continue;

      const side: -1 | 1 = p.x > vw * 0.54 ? -1 : 1;
      const offsetX = compact ? 30 : 48;
      const offsetY = compact ? -42 : -48;
      let px = side === 1 ? p.x + offsetX : p.x - offsetX - estW;
      let py = p.y + offsetY;

      px = Math.max(marginX, Math.min(vw - marginX - estW, px));
      py = Math.max(topSafe, Math.min(bottomSafe - estH, py));

      layouts.push({
        item,
        ax: Math.max(6, Math.min(vw - 6, p.x)),
        ay: Math.max(6, Math.min(vh - 6, p.y)),
        px,
        py,
        w: estW,
        h: estH,
        side,
      });
    }

    // Simple vertical de-overlap pass so callout pills never collide
    layouts.sort((a, b) => a.py - b.py);
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < layouts.length; i++) {
        const prev = layouts[i - 1]!;
        const curr = layouts[i]!;
        const xOverlap = !(curr.px + curr.w + 8 < prev.px || prev.px + prev.w + 8 < curr.px);
        const yOverlap = curr.py < prev.py + prev.h + gapY;
        if (xOverlap && yOverlap) {
          const push = prev.py + prev.h + gapY - curr.py;
          prev.py = Math.max(topSafe, prev.py - push * 0.4);
          curr.py = Math.min(bottomSafe - curr.h, prev.py + prev.h + gapY);
        }
      }
    }

    // Render active layouts into pool
    for (let i = 0; i < MAX_CALLOUT_POOL; i++) {
      const slot = pool[i]!;
      const lay = layouts[i];
      if (!lay) {
        hideCalloutItem(slot);
        continue;
      }

      const emph = lay.item.emphasize === true;
      const stroke = emph ? 'rgba(242, 204, 136, 0.94)' : 'rgba(198, 154, 92, 0.72)';
      const dotFill = emph ? '#ffe6b0' : '#d6b073';

      slot.pill.style.display = 'block';
      slot.pill.classList.toggle('emph', emph);
      slot.titleEl.textContent = lay.item.text;
      if (lay.item.subtext) {
        slot.subEl.textContent = lay.item.subtext;
        slot.subEl.style.display = 'block';
      } else {
        slot.subEl.style.display = 'none';
      }
      slot.pill.style.transform = `translate3d(${Math.round(lay.px)}px, ${Math.round(lay.py)}px, 0)`;

      // Measure actual rendered height/width for crisp line termination
      const pillAnchorX = lay.side === 1 ? lay.px : lay.px + Math.min(lay.w, slot.pill.offsetWidth || lay.w);
      const pillAnchorY = lay.py + (slot.pill.offsetHeight || lay.h) * 0.5;
      const elbowX = lay.ax + (pillAnchorX - lay.ax) * 0.42;

      slot.line.setAttribute('stroke', stroke);
      slot.line.setAttribute(
        'points',
        `${lay.ax.toFixed(1)},${lay.ay.toFixed(1)} ${elbowX.toFixed(1)},${pillAnchorY.toFixed(1)} ${pillAnchorX.toFixed(1)},${pillAnchorY.toFixed(1)}`,
      );
      slot.line.style.display = '';

      slot.dotOuter.setAttribute('cx', lay.ax.toFixed(1));
      slot.dotOuter.setAttribute('cy', lay.ay.toFixed(1));
      slot.dotOuter.setAttribute('stroke', stroke);
      slot.dotOuter.style.display = '';

      slot.dotInner.setAttribute('cx', lay.ax.toFixed(1));
      slot.dotInner.setAttribute('cy', lay.ay.toFixed(1));
      slot.dotInner.setAttribute('fill', dotFill);
      slot.dotInner.style.display = '';
    }
  }

  return {
    update(view, projectWorldToScreen, device): void {
      const show = view !== null && view.active;
      if (show !== currentlyActive) {
        currentlyActive = show;
        root.classList.toggle('hidden', !show);
      }
      if (!show || view === null) {
        for (let i = 0; i < MAX_CALLOUT_POOL; i++) {
          hideCalloutItem(pool[i]!);
        }
        return;
      }

      buildProgressSegments(view.chapters);

      const counterText = `${String(view.chapterIndex + 1).padStart(2, '0')} / ${String(view.chapterCount).padStart(2, '0')}`;
      if (counterText !== lastCounter) {
        lastCounter = counterText;
        counterEl.textContent = counterText;
      }
      if (view.cameraLabel !== lastCam) {
        lastCam = view.cameraLabel;
        camLabelEl.textContent = view.cameraLabel;
      }
      if (view.slowMoActive !== lastSlowMo) {
        lastSlowMo = view.slowMoActive;
        slowMoEl.classList.toggle('hidden', !view.slowMoActive);
      }
      const badge = view.activeInputBadge ?? '';
      if (badge !== lastBadge) {
        lastBadge = badge;
        if (badge === '') {
          inputBadgeEl.classList.add('hidden');
        } else {
          inputBadgeEl.textContent = badge;
          inputBadgeEl.classList.remove('hidden');
        }
      }
      if (view.title !== lastTitle) {
        lastTitle = view.title;
        titleEl.textContent = view.title;
      }
      if (view.subtitle !== lastSub) {
        lastSub = view.subtitle;
        subEl.textContent = view.subtitle;
      }
      if (view.description !== lastDesc) {
        lastDesc = view.description;
        descEl.textContent = view.description;
      }
      const hint = device === 'desktop' ? view.controlHintDesktop : view.controlHintTouch;
      if (hint !== lastHint) {
        lastHint = hint;
        hintEl.textContent = hint;
      }
      if (view.paused !== lastPaused) {
        lastPaused = view.paused;
        pauseBtn.textContent = view.paused ? 'Play' : 'Pause';
      }

      for (let i = 0; i < segBtns.length; i++) {
        const seg = segBtns[i]!;
        const fill = segFills[i]!;
        const isActive = i === view.chapterIndex;
        const isDone = i < view.chapterIndex;
        seg.classList.toggle('active', isActive);
        seg.classList.toggle('done', isDone);
        const pct = isDone ? 100 : isActive ? Math.max(0, Math.min(100, view.chapterProgress * 100)) : 0;
        fill.style.width = `${pct.toFixed(1)}%`;
      }

      updateCallouts(view.callouts, projectWorldToScreen);
    },

    dispose(): void {
      root.removeEventListener('click', handleClick);
      window.removeEventListener('keydown', handleKeyDown);
      root.remove();
      if (ownsStyle && styleEl !== null) {
        styleEl.remove();
      }
    },
  };
}
