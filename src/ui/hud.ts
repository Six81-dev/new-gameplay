/**
 * Minimal matte-obsidian-glass & brushed-bronze diegetic HUD, responsive safe-area
 * hammered-bronze mobile thumb arcs, adaptive zero-text onboarding, split Daily Seed
 * leaderboards (Desktop | Touch | All), Pause menu, and Pointer Feedback Ring.
 * Zero external CSS, zero external fonts/CDNs, zero neon arcade slabs.
 */

import type {
  GraphicsQuality,
  HudCallbacks,
  HudView,
  ProjectedBasinMetrics,
  TouchZoneHitbox,
} from '../contracts';
import type {
  InputDeviceKind,
  KeyCluster,
  LeaderboardEntry,
  MoodId,
  OcclusionPreset,
  SimState,
  TriadDegree,
} from '../sim/types';

type LeaderboardTab = 'desktop' | 'touch' | 'all';
type TouchZoneId = TouchZoneHitbox['id'];

const STYLE_ID = 'antinode-hud-styles';

const MOOD_LABELS: Record<MoodId, string> = {
  morning: 'Morning Oculus',
  noon: 'Noon Emerald',
  squall: 'Overcast Squall',
  twilight: 'Chiaroscuro Twilight',
};

const TRIAD_ORDER: readonly TriadDegree[] = ['I', 'IV', 'V'];

const GRAPHICS_QUALITY_ORDER: readonly GraphicsQuality[] = ['balanced', 'high', 'ultra'];

const GRAPHICS_QUALITY_PRESETS: ReadonlyArray<{ value: GraphicsQuality; label: string }> = [
  { value: 'balanced', label: 'Balanced' },
  { value: 'high', label: 'High' },
  { value: 'ultra', label: 'Ultra' },
];

const GRAPHICS_QUALITY_HINTS: Record<GraphicsQuality, string> = {
  balanced: '256px PBR · 1024 Shadows · IBL Water · 1.5× DPR',
  high: '512px PBR · 2048 Shadows · 16× N8AO · 2× DPR',
  ultra: '512px PBR · 2048+ Shadows · Mirror Water · Max DPR',
};

const GRAPHICS_QUALITY_LABELS: Record<GraphicsQuality, string> = {
  balanced: 'Balanced',
  high: 'High',
  ultra: 'Ultra',
};

const OCCLUSION_PRESETS: ReadonlyArray<{ value: OcclusionPreset; label: string }> = [
  { value: 0, label: '0%' },
  { value: 0.08, label: '8%' },
  { value: 0.11, label: '11%' },
  { value: 0.15, label: '15%' },
];

const STUDY_PRESETS: ReadonlyArray<{ id: 1 | 2 | 3; zoneId: TouchZoneId; label: string }> = [
  { id: 1, zoneId: 'STUDY_1', label: '1 · Swell' },
  { id: 2, zoneId: 'STUDY_2', label: '2 · Harmonic' },
  { id: 3, zoneId: 'STUDY_3', label: '3 · Chladni' },
];

const HUD_CSS = `
.antinode-hud {
  --an-safe-top: var(--safe-top, env(safe-area-inset-top, 0px));
  --an-safe-right: var(--safe-right, env(safe-area-inset-right, 0px));
  --an-safe-bottom: var(--safe-bottom, env(safe-area-inset-bottom, 0px));
  --an-safe-left: var(--safe-left, env(safe-area-inset-left, 0px));
  --an-bronze: #c69a5c;
  --an-bronze-bright: #e4be82;
  --an-bronze-hair: rgba(198, 154, 92, 0.5);
  --an-bronze-soft: rgba(198, 154, 92, 0.24);
  --an-obsidian: rgba(14, 17, 22, 0.48);
  --an-obsidian-pad: rgba(14, 17, 22, 0.36);
  --an-obsidian-modal: rgba(12, 15, 20, 0.82);
  --an-ivory: #ece4d4;
  --an-ivory-dim: rgba(236, 228, 212, 0.68);
  --an-amber: #e6b366;
  --an-vermilion: #b83a24;
  --an-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  --an-serif: 'Georgia', 'Times New Roman', serif;

  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 20;
  color: var(--an-ivory);
  font-family: var(--an-serif);
  -webkit-font-smoothing: antialiased;
  overflow: hidden;
}

.antinode-hud *,
.antinode-hud *::before,
.antinode-hud *::after {
  box-sizing: border-box;
}

.antinode-hidden {
  display: none !important;
}

/* ---- Glass Utility ---- */
.antinode-glass {
  background: var(--an-obsidian);
  border: 1px solid var(--an-bronze-hair);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

/* ---- Corner In-Game HUD ---- */
.antinode-topbar {
  position: absolute;
  top: max(14px, calc(var(--an-safe-top) + 10px));
  left: max(18px, var(--an-safe-left));
  right: max(18px, var(--an-safe-right));
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  pointer-events: none;
}

.antinode-corner-left {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 112px;
}

.antinode-score-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.antinode-score {
  font-family: var(--an-serif);
  font-size: clamp(1.35rem, 2.8vw, 1.85rem);
  font-weight: 400;
  letter-spacing: 0.06em;
  line-height: 1;
  color: var(--an-ivory);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.55);
}

.antinode-mult-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  background: var(--an-obsidian);
  border: 1px solid var(--an-bronze-hair);
  border-radius: 2px;
  font-family: var(--an-sans);
  font-size: 0.68rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--an-bronze-bright);
  font-variant-numeric: tabular-nums;
}

.antinode-grade {
  font-family: var(--an-serif);
  font-size: 0.78rem;
  color: var(--an-ivory);
  padding-left: 5px;
  border-left: 1px solid var(--an-bronze-soft);
}

.antinode-triad {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 3px 9px;
  width: fit-content;
  background: rgba(14, 17, 22, 0.38);
  border: 1px solid rgba(198, 154, 92, 0.28);
  border-radius: 999px;
}

.antinode-triad-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--an-serif);
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  color: rgba(236, 228, 212, 0.45);
  transition: color 0.2s ease;
}

.antinode-triad-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1px solid rgba(198, 154, 92, 0.48);
  background: transparent;
  transition: background-color 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

.antinode-triad-item.lit {
  color: var(--an-bronze-bright);
}

.antinode-triad-item.lit .antinode-triad-dot {
  background: var(--an-amber);
  border-color: var(--an-bronze-bright);
  box-shadow: 0 0 8px rgba(230, 179, 102, 0.55);
}

.antinode-triad-item.next .antinode-triad-dot {
  border-color: var(--an-bronze-bright);
  background: rgba(230, 179, 102, 0.28);
}

/* ---- Boss health + what to do next ---- */
.antinode-boss {
  position: absolute;
  top: calc(max(14px, var(--an-safe-top) + 10px) + 62px);
  left: 50%;
  transform: translateX(-50%);
  width: min(400px, 90vw);
  padding: 9px 14px 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  background: rgba(14, 17, 22, 0.66);
  border: 1px solid var(--an-bronze-hair);
  border-radius: 3px;
  text-align: center;
  pointer-events: none;
}

.antinode-boss-name {
  font-family: var(--an-serif);
  font-size: 0.86rem;
  letter-spacing: 0.14em;
  color: var(--an-ivory);
}

.antinode-boss-pips {
  display: flex;
  gap: 5px;
}

.antinode-boss-pip {
  width: 30px;
  height: 6px;
  border: 1px solid var(--an-bronze-hair);
  background: transparent;
}

.antinode-boss-pip.full {
  background: var(--an-amber);
}

.antinode-boss-pip.shield {
  background: #86acd0;
}

.antinode-boss-hint {
  font-family: var(--an-sans);
  font-size: 0.8rem;
  line-height: 1.35;
  color: rgba(236, 228, 212, 0.92);
}

@media (min-width: 760px) {
  .antinode-boss {
    top: max(14px, calc(var(--an-safe-top) + 10px));
  }
}

@media (max-height: 480px) {
  .antinode-boss {
    top: max(10px, calc(var(--an-safe-top) + 6px));
    left: 40%;
    width: min(300px, 35vw);
    padding: 6px 10px 7px;
    gap: 4px;
  }
  .antinode-boss-name {
    display: none;
  }
}

.antinode-corner-right {
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: auto;
}

.antinode-wave-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 10px;
  background: var(--an-obsidian);
  border: 1px solid var(--an-bronze-soft);
  border-radius: 2px;
  font-family: var(--an-sans);
  font-size: 0.64rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--an-ivory-dim);
  white-space: nowrap;
  pointer-events: none;
}

.antinode-wave-num {
  color: var(--an-ivory);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.antinode-wave-sep {
  color: rgba(198, 154, 92, 0.45);
}

.antinode-icon-btn {
  height: 30px;
  min-width: 30px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background: var(--an-obsidian);
  border: 1px solid var(--an-bronze-soft);
  border-radius: 2px;
  color: var(--an-ivory);
  font-family: var(--an-sans);
  font-size: 0.62rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease, color 0.16s ease;
  touch-action: manipulation;
}

.antinode-icon-btn:hover,
.antinode-icon-btn:focus-visible {
  border-color: var(--an-bronze);
  background: rgba(24, 29, 38, 0.68);
  outline: none;
}

.antinode-icon-btn svg {
  width: 14px;
  height: 14px;
  stroke: currentColor;
  fill: none;
  stroke-width: 1.5;
}

/* ---- Study Harmonic Preset Pills ---- */
.antinode-study-bar {
  position: absolute;
  top: max(14px, calc(var(--an-safe-top) + 10px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 6px;
  pointer-events: none;
}

.antinode-study-pill {
  padding: 5px 10px;
  background: rgba(14, 17, 22, 0.42);
  border: 1px solid var(--an-bronze-soft);
  border-radius: 2px;
  font-family: var(--an-sans);
  font-size: 0.6rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--an-ivory-dim);
  transition: border-color 0.18s ease, color 0.18s ease, background-color 0.18s ease;
}

.antinode-study-pill.active {
  border-color: var(--an-bronze-bright);
  color: var(--an-bronze-bright);
  background: rgba(198, 154, 92, 0.14);
}

/* ---- Bottom-Center Oil Hairline & 3 Brazier Seals ---- */
.antinode-bottom-hud {
  position: absolute;
  left: 50%;
  bottom: max(18px, calc(var(--an-safe-bottom) + 14px));
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  pointer-events: none;
}

.antinode-hud.antinode-touch-active.antinode-touch-landscape .antinode-bottom-hud {
  bottom: calc(var(--an-safe-bottom) + 78px);
}

.antinode-hud.antinode-touch-active.antinode-touch-portrait .antinode-bottom-hud {
  bottom: calc(var(--an-safe-bottom) + 216px);
}

.antinode-oil-track {
  position: relative;
  width: min(176px, 42vw);
  height: 3px;
  background: rgba(236, 228, 212, 0.14);
  overflow: visible;
}

.antinode-oil-threshold {
  position: absolute;
  left: 33%;
  top: -2px;
  width: 1px;
  height: 7px;
  background: rgba(236, 228, 212, 0.42);
}

.antinode-oil-fill {
  height: 100%;
  width: 0%;
  background: linear-gradient(90deg, #8c6a38, var(--an-bronze-bright));
  transition: width 0.08s linear;
}

.antinode-oil-track.ready .antinode-oil-fill {
  background: linear-gradient(90deg, var(--an-bronze), #f2d59b);
}

.antinode-oil-track.active .antinode-oil-fill {
  box-shadow: 0 0 8px rgba(228, 190, 130, 0.65);
}

.antinode-seals {
  display: flex;
  align-items: center;
  gap: 11px;
}

.antinode-seal-diamond {
  width: 9px;
  height: 9px;
  transform: rotate(45deg);
  border: 1px solid var(--an-bronze-hair);
  background: rgba(14, 17, 22, 0.4);
  transition: background-color 0.25s ease, border-color 0.25s ease, opacity 0.25s ease;
}

.antinode-seal-diamond.intact {
  background: linear-gradient(135deg, var(--an-bronze-bright), #946b34);
  border-color: #f0cf95;
  box-shadow: 0 0 6px rgba(198, 154, 92, 0.42);
}

.antinode-seal-diamond.lost {
  background: rgba(14, 17, 22, 0.28);
  border-color: rgba(184, 58, 36, 0.45);
  opacity: 0.45;
}

/* ---- Responsive Safe-Area Hammered-Bronze Mobile Controls ---- */
.antinode-touch-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* Shared obsidian hammered-bronze pad styling: <= 0.40 alpha, 0.55-0.70 idle opacity */
.antinode-pad {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--an-obsidian-pad);
  border: 1px solid rgba(198, 154, 92, 0.56);
  color: var(--an-ivory);
  opacity: 0.62;
  box-shadow: inset 0 1px 0 rgba(236, 228, 212, 0.14), inset 0 -1px 0 rgba(0, 0, 0, 0.35);
  transition: opacity 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;
  pointer-events: none;
}

.antinode-pad::after {
  content: '';
  position: absolute;
  inset: 3px;
  border: 1px solid rgba(198, 154, 92, 0.18);
  border-radius: inherit;
  pointer-events: none;
}

.antinode-pad.ready {
  opacity: 0.68;
  border-color: rgba(228, 190, 130, 0.68);
}

.antinode-pad.cooling {
  opacity: 0.55;
  border-color: rgba(198, 154, 92, 0.28);
}

.antinode-pad.active {
  opacity: 0.92;
  background: rgba(198, 154, 92, 0.22);
  border-color: var(--an-bronze-bright);
}

.antinode-pad-label {
  font-family: var(--an-serif);
  font-size: 0.68rem;
  letter-spacing: 0.16em;
  line-height: 1;
  color: var(--an-ivory);
}

.antinode-pad-sub {
  font-family: var(--an-sans);
  font-size: 0.5rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(228, 190, 130, 0.78);
  margin-top: 3px;
}

/* Hammer pads: 50x50 px */
.antinode-pad-hammer {
  width: 50px;
  height: 50px;
  border-radius: 12px;
}

/* Action seals ([OIL], [VAC]): 48x48 px */
.antinode-pad-seal {
  width: 48px;
  height: 48px;
  border-radius: 50%;
}

/* Etched Cathedral Seal diamond */
.antinode-pad-cathedral {
  width: 40px;
  height: 40px;
  border-radius: 6px;
  transform: rotate(45deg);
}

.antinode-pad-cathedral .antinode-pad-label {
  transform: rotate(-45deg);
  font-size: 0.56rem;
  letter-spacing: 0.1em;
}

/* Subtle Twin-Thumb Bridge */
.antinode-pad-bridge {
  width: 46px;
  height: 36px;
  border-radius: 8px;
  border-style: dashed;
  border-color: rgba(198, 154, 92, 0.44);
}

/* LANDSCAPE layout: flanking arcs + inward [OIL]/[VAC] with >=24px dead-zone & >=28px bottom clearance */
.antinode-touch-landscape .antinode-hammer-nw {
  left: max(24px, var(--an-safe-left));
  bottom: calc(var(--an-safe-bottom) + 102px);
}

.antinode-touch-landscape .antinode-hammer-sw {
  left: max(24px, var(--an-safe-left));
  bottom: calc(var(--an-safe-bottom) + 28px);
}

.antinode-touch-landscape .antinode-hammer-ne {
  right: max(24px, var(--an-safe-right));
  bottom: calc(var(--an-safe-bottom) + 102px);
}

.antinode-touch-landscape .antinode-hammer-se {
  right: max(24px, var(--an-safe-right));
  bottom: calc(var(--an-safe-bottom) + 28px);
}

/* Slide-chord rail cues strictly between NW/SW and NE/SE */
.antinode-slide-rail {
  position: absolute;
  width: 2px;
  height: 24px;
  background: linear-gradient(180deg, rgba(198, 154, 92, 0.12), rgba(198, 154, 92, 0.42), rgba(198, 154, 92, 0.12));
  pointer-events: none;
}

.antinode-touch-landscape .antinode-rail-left {
  left: calc(max(24px, var(--an-safe-left)) + 24px);
  bottom: calc(var(--an-safe-bottom) + 78px);
}

.antinode-touch-landscape .antinode-rail-right {
  right: calc(max(24px, var(--an-safe-right)) + 24px);
  bottom: calc(var(--an-safe-bottom) + 78px);
}

.antinode-touch-portrait .antinode-slide-rail {
  display: none;
}

/* Inward [OIL] & [VAC]: true 24 px inert dead-zone clear of 50 px hammer pads (24+50+24 = 98px) */
.antinode-touch-landscape .antinode-seal-oil {
  left: calc(max(24px, var(--an-safe-left)) + 98px);
  bottom: calc(var(--an-safe-bottom) + 28px);
}

.antinode-touch-landscape .antinode-seal-vac {
  right: calc(max(24px, var(--an-safe-right)) + 98px);
  bottom: calc(var(--an-safe-bottom) + 28px);
}

/* Centered etched Cathedral Seal on bottom bevel in Landscape */
.antinode-touch-landscape .antinode-pad-cathedral {
  left: 50%;
  margin-left: -20px;
  bottom: calc(var(--an-safe-bottom) + 28px);
}

.antinode-touch-landscape .antinode-pad-bridge {
  display: none;
}

/* PORTRAIT layout: Lower thumb fan below upper-mid water basin */
.antinode-touch-portrait .antinode-hammer-nw {
  left: max(24px, var(--an-safe-left));
  bottom: calc(var(--an-safe-bottom) + 122px);
}

.antinode-touch-portrait .antinode-hammer-sw {
  left: calc(max(24px, var(--an-safe-left)) + 20px);
  bottom: calc(var(--an-safe-bottom) + 42px);
}

.antinode-touch-portrait .antinode-hammer-ne {
  right: max(24px, var(--an-safe-right));
  bottom: calc(var(--an-safe-bottom) + 122px);
}

.antinode-touch-portrait .antinode-hammer-se {
  right: calc(max(24px, var(--an-safe-right)) + 20px);
  bottom: calc(var(--an-safe-bottom) + 42px);
}

.antinode-touch-portrait .antinode-seal-oil {
  left: 50%;
  transform: translateX(-56px);
  bottom: calc(var(--an-safe-bottom) + 124px);
}

.antinode-touch-portrait .antinode-seal-vac {
  left: 50%;
  transform: translateX(8px);
  bottom: calc(var(--an-safe-bottom) + 124px);
}

.antinode-touch-portrait .antinode-pad-bridge {
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(var(--an-safe-bottom) + 78px);
}

.antinode-touch-portrait .antinode-pad-cathedral {
  left: 50%;
  margin-left: -20px;
  bottom: calc(var(--an-safe-bottom) + 28px);
}

/* ---- Adaptive Zero-Text Onboarding Pill ---- */
.antinode-onboard {
  position: absolute;
  left: 50%;
  bottom: max(76px, calc(var(--an-safe-bottom) + 68px));
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  max-width: min(92vw, 440px);
  background: rgba(14, 17, 22, 0.38);
  border: 1px solid rgba(232, 225, 211, 0.42);
  border-radius: 999px;
  color: rgba(236, 228, 212, 0.9);
  font-family: var(--an-sans);
  font-size: 0.68rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  pointer-events: none;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.antinode-hud.antinode-touch-active.antinode-touch-portrait .antinode-onboard {
  bottom: calc(var(--an-safe-bottom) + 266px);
}

.antinode-hud.antinode-touch-active.antinode-touch-landscape .antinode-onboard {
  bottom: calc(var(--an-safe-bottom) + 126px);
}

.antinode-onboard-icon {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  stroke: rgba(232, 225, 211, 0.85);
  fill: none;
  stroke-width: 1.4;
}

.antinode-onboard-sep {
  opacity: 0.45;
  margin: 0 2px;
}

/* ---- Title Overlay (Over Live Sunlit Water) ---- */
.antinode-title-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: max(28px, calc(var(--an-safe-top) + 18px)) max(22px, var(--an-safe-left)) max(12px, calc(var(--an-safe-bottom) + 8px));
  background: radial-gradient(circle at 50% 44%, rgba(10, 12, 16, 0.06) 0%, rgba(10, 12, 16, 0.48) 100%);
  pointer-events: auto;
  transition: opacity 0.35s ease, visibility 0.35s ease;
}

.antinode-title-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  margin-top: min(2vh, 14px);
}

.antinode-title-word {
  margin: 0;
  font-family: var(--an-serif);
  font-size: clamp(2.4rem, 6.2vw, 4.4rem);
  font-weight: 400;
  letter-spacing: 0.34em;
  text-indent: 0.34em;
  color: #efe7d6;
  text-shadow: 0 6px 32px rgba(0, 0, 0, 0.58);
}

.antinode-title-rule {
  width: min(190px, 44vw);
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(198, 154, 92, 0.72), transparent);
}

.antinode-tagline {
  margin: 0;
  font-family: var(--an-serif);
  font-style: italic;
  font-size: clamp(0.88rem, 1.8vw, 1.08rem);
  letter-spacing: 0.06em;
  color: rgba(236, 228, 212, 0.82);
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.6);
}

.antinode-title-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  width: min(640px, 94vw);
}

.antinode-mode-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.antinode-btn {
  appearance: none;
  border: 1px solid var(--an-bronze-hair);
  background: var(--an-obsidian);
  color: var(--an-ivory);
  padding: 11px 20px;
  border-radius: 2px;
  font-family: var(--an-sans);
  font-size: 0.7rem;
  letter-spacing: 0.19em;
  text-transform: uppercase;
  cursor: pointer;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  transition: border-color 0.18s ease, background-color 0.18s ease, color 0.18s ease, transform 0.12s ease;
  touch-action: manipulation;
}

.antinode-btn:hover,
.antinode-btn:focus-visible {
  border-color: var(--an-bronze-bright);
  background: rgba(198, 154, 92, 0.16);
  color: #f6eedc;
  outline: none;
}

.antinode-btn:active {
  transform: translateY(1px);
}

.antinode-btn-primary {
  background: rgba(198, 154, 92, 0.18);
  border-color: var(--an-bronze-bright);
  color: #f5ebd7;
}

.antinode-btn-quiet {
  padding: 7px 14px;
  font-size: 0.62rem;
  letter-spacing: 0.2em;
  border-color: rgba(198, 154, 92, 0.34);
  background: rgba(14, 17, 22, 0.34);
  color: var(--an-ivory-dim);
}

.antinode-legend-pill {
  margin-top: 2px;
  padding: 6px 14px;
  background: rgba(14, 17, 22, 0.42);
  border: 1px solid rgba(198, 154, 92, 0.24);
  border-radius: 999px;
  font-family: var(--an-sans);
  font-size: 0.6rem;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: rgba(236, 228, 212, 0.72);
  text-align: center;
  line-height: 1.5;
}

.antinode-legend-pill b {
  color: var(--an-bronze-bright);
  font-weight: 600;
}

/* ---- Modal Backdrop & Card (Pause, Game Over, Victory, Leaderboard) ---- */
.antinode-modal-backdrop {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(18px, var(--an-safe-top)) max(18px, var(--an-safe-right)) max(18px, var(--an-safe-bottom)) max(18px, var(--an-safe-left));
  background: rgba(8, 10, 14, 0.56);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  pointer-events: auto;
  animation: an-fade-in 0.22s ease;
}

@keyframes an-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.antinode-card {
  width: min(460px, 94vw);
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px 26px;
  background: var(--an-obsidian-modal);
  border: 1px solid var(--an-bronze-hair);
  border-radius: 3px;
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.55);
  overflow-y: auto;
}

.antinode-card-title {
  margin: 0;
  font-family: var(--an-serif);
  font-size: 1.45rem;
  font-weight: 400;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  text-align: center;
  color: #f0e8d6;
}

.antinode-card-sub {
  margin: -10px 0 0 0;
  font-family: var(--an-sans);
  font-size: 0.64rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  text-align: center;
  color: var(--an-bronze);
}

.antinode-stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.antinode-stat-box {
  padding: 10px 12px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(198, 154, 92, 0.22);
  border-radius: 2px;
  text-align: center;
}

.antinode-stat-label {
  font-family: var(--an-sans);
  font-size: 0.56rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--an-ivory-dim);
  margin-bottom: 4px;
}

.antinode-stat-value {
  font-family: var(--an-serif);
  font-size: 1.25rem;
  color: var(--an-ivory);
  font-variant-numeric: tabular-nums;
}

.antinode-setting-group {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 8px;
  border-top: 1px solid rgba(198, 154, 92, 0.18);
}

.antinode-setting-label {
  font-family: var(--an-sans);
  font-size: 0.6rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--an-ivory-dim);
  text-align: center;
}

.antinode-setting-hint {
  font-family: var(--an-sans);
  font-size: 0.56rem;
  letter-spacing: 0.11em;
  color: rgba(228, 190, 130, 0.78);
  text-align: center;
  line-height: 1.35;
}

.antinode-seg-row {
  display: flex;
  justify-content: center;
  gap: 6px;
}

.antinode-seg-btn {
  flex: 1 1 0;
  padding: 7px 6px;
  background: rgba(14, 17, 22, 0.5);
  border: 1px solid rgba(198, 154, 92, 0.26);
  border-radius: 2px;
  font-family: var(--an-sans);
  font-size: 0.64rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--an-ivory-dim);
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}

.antinode-seg-btn.active {
  border-color: var(--an-bronze-bright);
  background: rgba(198, 154, 92, 0.2);
  color: #f6eedc;
}

.antinode-card-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 9px;
  padding-top: 6px;
}

/* ---- Split Desktop | Touch | All Leaderboard ---- */
.antinode-lb-tabs {
  display: flex;
  gap: 6px;
  border-bottom: 1px solid rgba(198, 154, 92, 0.22);
  padding-bottom: 10px;
}

.antinode-lb-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--an-sans);
  font-size: 0.7rem;
  font-variant-numeric: tabular-nums;
}

.antinode-lb-table th {
  text-align: left;
  font-size: 0.56rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--an-bronze);
  font-weight: 500;
  padding: 5px 6px 8px;
  border-bottom: 1px solid rgba(198, 154, 92, 0.18);
}

.antinode-lb-table td {
  padding: 7px 6px;
  color: var(--an-ivory);
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.antinode-lb-table td.dim {
  color: var(--an-ivory-dim);
  font-size: 0.62rem;
}

.antinode-lb-empty {
  padding: 22px 10px;
  text-align: center;
  font-family: var(--an-serif);
  font-style: italic;
  font-size: 0.88rem;
  color: var(--an-ivory-dim);
}

/* ---- Above-Finger Pointer Feedback Ring (iOS Parity) ---- */
.antinode-pointer-ring {
  position: fixed;
  top: 0;
  left: 0;
  width: 58px;
  height: 58px;
  margin-left: -29px;
  margin-top: -29px;
  border-radius: 50%;
  border: 1.5px solid rgba(228, 190, 130, 0.65);
  box-shadow: 0 0 12px rgba(228, 190, 130, 0.25);
  pointer-events: none;
  opacity: 0;
  will-change: transform, opacity;
  z-index: 30;
}

.antinode-pointer-ring.visible {
  opacity: 1;
}

.antinode-pointer-ring.vortex-locked {
  border-color: rgba(248, 245, 236, 0.94);
  box-shadow: 0 0 18px rgba(248, 245, 236, 0.52), inset 0 0 8px rgba(228, 190, 130, 0.45);
}

.antinode-pointer-ring.flare {
  animation: an-collar-flare 0.28s ease-out;
}

@keyframes an-collar-flare {
  0% {
    box-shadow: 0 0 4px rgba(242, 200, 118, 0.4), inset 0 0 0 rgba(242, 200, 118, 0.2);
    border-color: rgba(246, 218, 152, 0.98);
  }
  50% {
    box-shadow: 0 0 22px rgba(242, 200, 118, 0.85), inset 0 0 10px rgba(242, 200, 118, 0.42);
    border-color: #fff2cf;
  }
  100% {
    box-shadow: 0 0 12px rgba(228, 190, 130, 0.25);
    border-color: rgba(228, 190, 130, 0.65);
  }
}

.antinode-pointer-glint {
  position: absolute;
  top: -5px;
  left: 50%;
  width: 7px;
  height: 7px;
  margin-left: -3.5px;
  background: #fff9eb;
  transform: rotate(45deg);
  opacity: 0;
  transition: opacity 0.14s ease;
}

.antinode-pointer-ring.vortex-locked .antinode-pointer-glint {
  opacity: 1;
}

@media (max-width: 520px) {
  .antinode-wave-badge {
    font-size: 0.58rem;
    padding: 0 7px;
  }
  .antinode-wave-mood {
    display: none;
  }
  .antinode-wave-sep {
    display: none;
  }
}
`;

function svgIconSpeaker(muted: boolean): string {
  if (muted) {
    return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M9 5L5 8H2v4h3l4 3V5z"/><line x1="13" y1="8" x2="18" y2="12"/><line x1="18" y1="8" x2="13" y2="12"/></svg>`;
  }
  return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M9 5L5 8H2v4h3l4 3V5z"/><path d="M12.8 7.6a3.5 3.5 0 0 1 0 4.8"/><path d="M15.4 5.2a7 7 0 0 1 0 9.6"/></svg>`;
}

const SVG_ICON_PAUSE = `<svg viewBox="0 0 20 20" aria-hidden="true"><line x1="7" y1="5" x2="7" y2="15"/><line x1="13" y1="5" x2="13" y2="15"/></svg>`;

function onboardingSvg(kind: 'hammer' | 'plunge' | 'swirl' | 'pinch'): string {
  if (kind === 'hammer') {
    return `<svg class="antinode-onboard-icon" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="5"/><circle cx="14" cy="14" r="10" stroke-dasharray="3 3"/></svg>`;
  }
  if (kind === 'plunge') {
    return `<svg class="antinode-onboard-icon" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="4"/><path d="M14 4v5M14 19v5M4 14h5M19 14h5"/></svg>`;
  }
  if (kind === 'swirl') {
    return `<svg class="antinode-onboard-icon" viewBox="0 0 28 28" aria-hidden="true"><path d="M21 14a7 7 0 1 1-3.2-5.9"/><path d="M17 5l4.2 1.2L20 10.4"/></svg>`;
  }
  return `<svg class="antinode-onboard-icon" viewBox="0 0 28 28" aria-hidden="true"><circle cx="6" cy="14" r="2.2"/><circle cx="22" cy="14" r="2.2"/><path d="M9.5 14h3.5M18.5 14H15"/><path d="M11.2 11.8L13.2 14l-2 2.2M16.8 11.8L14.8 14l2 2.2"/></svg>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatHash(hash: number): string {
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function createHud(root: HTMLElement, callbacks: HudCallbacks): HudView {
  let styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  let ownsStyle = false;
  if (styleEl === null) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = HUD_CSS;
    document.head.appendChild(styleEl);
    ownsStyle = true;
  }

  const container = document.createElement('div');
  container.className = 'antinode-hud';
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', 'ANTINODE HUD');
  root.appendChild(container);

  // ---- Build DOM Structure ----
  container.innerHTML = `
    <div class="antinode-topbar" data-el="topbar">
      <div class="antinode-corner-left">
        <div class="antinode-score-row">
          <div class="antinode-score" data-el="score">0</div>
          <div class="antinode-mult-pill">
            <span data-el="mult">1×</span>
            <span class="antinode-grade" data-el="grade">C</span>
          </div>
        </div>
        <div class="antinode-triad" data-el="triad" aria-label="Triad resonance">
          ${TRIAD_ORDER.map(
            (deg, i) =>
              `<span class="antinode-triad-item${i === 0 ? ' next' : ''}" data-deg="${deg}"><span class="antinode-triad-dot"></span>${deg}</span>`,
          ).join('')}
        </div>
      </div>

      <div class="antinode-corner-right">
        <div class="antinode-wave-badge">
          <span class="antinode-wave-num" data-el="wave">W1</span>
          <span class="antinode-wave-sep">·</span>
          <span class="antinode-wave-mood" data-el="mood">Morning Oculus</span>
        </div>
        <button type="button" class="antinode-icon-btn" data-el="clusterBtn" title="Cycle key cluster">QWAS</button>
        <button type="button" class="antinode-icon-btn" data-el="demoBtn" title="Live Explainer Demo" aria-label="Watch live explainer demo">?</button>
        <button type="button" class="antinode-icon-btn" data-el="muteBtn" aria-label="Toggle mute">${svgIconSpeaker(false)}</button>
        <button type="button" class="antinode-icon-btn" data-el="pauseBtn" aria-label="Pause">${SVG_ICON_PAUSE}</button>
      </div>
    </div>

    <div class="antinode-study-bar antinode-hidden" data-el="studyBar">
      ${STUDY_PRESETS.map(
        (p) => `<div class="antinode-study-pill" data-zone="${p.zoneId}" data-study="${p.id}">${p.label}</div>`,
      ).join('')}
    </div>

    <div class="antinode-bottom-hud" data-el="bottomHud">
      <div class="antinode-oil-track" data-el="oilTrack" aria-label="Oil-film resonance charge">
        <div class="antinode-oil-threshold"></div>
        <div class="antinode-oil-fill" data-el="oilFill"></div>
      </div>
      <div class="antinode-seals" data-el="seals" aria-label="Brazier seals">
        <div class="antinode-seal-diamond intact"></div>
        <div class="antinode-seal-diamond intact"></div>
        <div class="antinode-seal-diamond intact"></div>
      </div>
    </div>

    <div class="antinode-touch-layer antinode-hidden" data-el="touchLayer" aria-hidden="true">
      <div class="antinode-pad antinode-pad-hammer antinode-hammer-nw ready" data-zone="NW">
        <span class="antinode-pad-label">NW</span>
      </div>
      <div class="antinode-pad antinode-pad-hammer antinode-hammer-sw ready" data-zone="SW">
        <span class="antinode-pad-label">SW</span>
      </div>
      <div class="antinode-slide-rail antinode-rail-left"></div>

      <div class="antinode-pad antinode-pad-hammer antinode-hammer-ne ready" data-zone="NE">
        <span class="antinode-pad-label">NE</span>
      </div>
      <div class="antinode-pad antinode-pad-hammer antinode-hammer-se ready" data-zone="SE">
        <span class="antinode-pad-label">SE</span>
      </div>
      <div class="antinode-slide-rail antinode-rail-right"></div>

      <div class="antinode-pad antinode-pad-seal antinode-seal-oil" data-zone="OIL">
        <span class="antinode-pad-label">OIL</span>
        <span class="antinode-pad-sub" data-el="oilPct">0%</span>
      </div>
      <div class="antinode-pad antinode-pad-seal antinode-seal-vac ready" data-zone="VAC">
        <span class="antinode-pad-label">VAC</span>
        <span class="antinode-pad-sub" data-el="vacCd">RDY</span>
      </div>
      <div class="antinode-pad antinode-pad-bridge" data-zone="BRIDGE_ALL">
        <span class="antinode-pad-label">RING</span>
      </div>
      <div class="antinode-pad antinode-pad-cathedral" data-zone="CATHEDRAL_SEAL">
        <span class="antinode-pad-label">ALL</span>
      </div>
    </div>

    <div class="antinode-boss antinode-hidden" data-el="boss" role="status">
      <div class="antinode-boss-name">Tidal Automaton</div>
      <div class="antinode-boss-pips" data-el="bossPips"></div>
      <div class="antinode-boss-hint" data-el="bossHint"></div>
    </div>

    <div class="antinode-onboard antinode-hidden" data-el="onboard"></div>

    <div class="antinode-title-overlay antinode-hidden" data-el="titleOverlay">
      <div class="antinode-title-head">
        <h1 class="antinode-title-word">ANTINODE</h1>
        <div class="antinode-title-rule"></div>
        <p class="antinode-tagline">Meet every wave at its crest.</p>
      </div>

      <div class="antinode-title-actions">
        <div class="antinode-mode-row">
          <button type="button" class="antinode-btn antinode-btn-primary" data-mode="trials">Sanctuary Trials</button>
          <button type="button" class="antinode-btn" data-mode="endless">Endless / Daily Seed</button>
          <button type="button" class="antinode-btn" data-mode="studies">Precision Studies</button>
        </div>
        <div class="antinode-mode-row">
          <button type="button" class="antinode-btn antinode-btn-quiet" data-action="demo" style="border-color:rgba(228,190,130,0.68);color:#f3e6ca;">Watch Live Demo</button>
          <button type="button" class="antinode-btn antinode-btn-quiet" data-action="cycleQuality" data-el="titleQualityBtn">Quality: Balanced</button>
          <a class="antinode-btn antinode-btn-quiet" href="./index.html" data-el="menuLink" style="text-decoration:none;border-color:rgba(228,190,130,0.68);color:#f3e6ca;">Main menu</a>
          <button type="button" class="antinode-btn antinode-btn-quiet" data-action="leaderboard">Leaderboard</button>
        </div>
        <div class="antinode-legend-pill">
          <b>Q W A S</b> Hammers · <b>LMB</b> Plunge · <b>RMB</b> Swirl · <b>Space</b> Vacuum · <b>Shift</b> Oil
          <br />
          <b>Touch:</b> Pads · Hold → Lift · Swirl → Aim · Pinch / [VAC]
        </div>
      </div>
    </div>

    <div class="antinode-modal-backdrop antinode-hidden" data-el="pauseOverlay">
      <div class="antinode-card" role="dialog" aria-modal="true" aria-label="Paused">
        <h2 class="antinode-card-title">Paused</h2>
        <p class="antinode-card-sub" data-el="pauseSub">Wave 1 · Morning Oculus</p>

        <div class="antinode-setting-group">
          <div class="antinode-setting-label">Graphics Quality</div>
          <div class="antinode-seg-row" data-el="qualityRow">
            ${GRAPHICS_QUALITY_PRESETS.map(
              (q) => `<button type="button" class="antinode-seg-btn" data-quality="${q.value}">${q.label}</button>`,
            ).join('')}
          </div>
          <div class="antinode-setting-hint" data-el="qualityHint">${GRAPHICS_QUALITY_HINTS.balanced}</div>
        </div>

        <div class="antinode-setting-group">
          <div class="antinode-setting-label">Camera Motion</div>
          <div class="antinode-seg-row">
            <button type="button" class="antinode-seg-btn" data-cam="full">Full</button>
            <button type="button" class="antinode-seg-btn" data-cam="subtle">Subtle</button>
            <button type="button" class="antinode-seg-btn" data-cam="off">Off</button>
          </div>
        </div>

        <div class="antinode-setting-group">
          <div class="antinode-setting-label">Action Shots</div>
          <div class="antinode-seg-row">
            <button type="button" class="antinode-seg-btn" data-shots="on">On</button>
            <button type="button" class="antinode-seg-btn" data-shots="off">Off</button>
          </div>
        </div>

        <div class="antinode-setting-group">
          <div class="antinode-setting-label">Touch Occlusion Offset</div>
          <div class="antinode-seg-row" data-el="occRow">
            ${OCCLUSION_PRESETS.map(
              (o) => `<button type="button" class="antinode-seg-btn" data-occ="${o.value}">${o.label}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="antinode-setting-group">
          <div class="antinode-setting-label">Touch Vortex Input</div>
          <div class="antinode-seg-row">
            <button type="button" class="antinode-seg-btn" data-el="vortexSwirlBtn">Swirl Gesture</button>
            <button type="button" class="antinode-seg-btn" data-el="vortexModBtn">Modifier Hold</button>
          </div>
        </div>

        <div class="antinode-card-actions">
          <button type="button" class="antinode-btn antinode-btn-primary" data-action="resume">Resume</button>
          <a class="antinode-btn" href="./index.html" data-el="menuLink" style="text-decoration:none;">Main menu</a>
          <button type="button" class="antinode-btn" data-action="demo">How It Works · Live Demo</button>
          <button type="button" class="antinode-btn" data-action="restart">Restart</button>
          <button type="button" class="antinode-btn antinode-btn-quiet" data-action="leaderboard">Leaderboard</button>
        </div>
      </div>
    </div>

    <div class="antinode-modal-backdrop antinode-hidden" data-el="endOverlay">
      <div class="antinode-card" role="dialog" aria-modal="true" aria-label="Run summary">
        <h2 class="antinode-card-title" data-el="endTitle">Seals Extinguished</h2>
        <p class="antinode-card-sub" data-el="endSub">Daily Seed Summary</p>

        <div class="antinode-stat-grid">
          <div class="antinode-stat-box">
            <div class="antinode-stat-label">Score</div>
            <div class="antinode-stat-value" data-el="endScore">0</div>
          </div>
          <div class="antinode-stat-box">
            <div class="antinode-stat-label">Max Grade</div>
            <div class="antinode-stat-value" data-el="endGrade">C</div>
          </div>
          <div class="antinode-stat-box">
            <div class="antinode-stat-label">Wave / Best Triad</div>
            <div class="antinode-stat-value" data-el="endWave">1 · 0</div>
          </div>
          <div class="antinode-stat-box">
            <div class="antinode-stat-label">Seed Hash</div>
            <div class="antinode-stat-value" data-el="endHash">00000000</div>
          </div>
        </div>

        <div class="antinode-card-actions">
          <button type="button" class="antinode-btn antinode-btn-primary" data-action="restart">Play Again</button>
          <a class="antinode-btn" href="./index.html" data-el="menuLink" style="text-decoration:none;">Main menu</a>
          <button type="button" class="antinode-btn" data-action="leaderboard">Leaderboard</button>
        </div>
      </div>
    </div>

    <div class="antinode-modal-backdrop antinode-hidden" data-el="lbOverlay">
      <div class="antinode-card" role="dialog" aria-modal="true" aria-label="Daily Seed Leaderboard">
        <h2 class="antinode-card-title">Daily Seed</h2>
        <p class="antinode-card-sub">Split Leaderboard</p>

        <div class="antinode-lb-tabs" role="tablist">
          <button type="button" class="antinode-seg-btn" role="tab" data-lb-tab="desktop">Desktop</button>
          <button type="button" class="antinode-seg-btn" role="tab" data-lb-tab="touch">Touch</button>
          <button type="button" class="antinode-seg-btn" role="tab" data-lb-tab="all">All</button>
        </div>

        <div data-el="lbBody"></div>

        <div class="antinode-card-actions">
          <button type="button" class="antinode-btn" data-action="closeLb">Close</button>
        </div>
      </div>
    </div>

    <div class="antinode-pointer-ring" data-el="pointerRing">
      <div class="antinode-pointer-glint"></div>
    </div>
  `;

  // ---- Query Element Refs ----
  const q = <T extends HTMLElement>(sel: string): T => {
    const el = container.querySelector(sel);
    if (el === null) throw new Error(`ANTINODE HUD missing element: ${sel}`);
    return el as T;
  };

  const topbar = q<HTMLElement>('[data-el="topbar"]');
  const scoreEl = q<HTMLElement>('[data-el="score"]');
  const multEl = q<HTMLElement>('[data-el="mult"]');
  const gradeEl = q<HTMLElement>('[data-el="grade"]');
  const triadEl = q<HTMLElement>('[data-el="triad"]');
  const bossEl = q<HTMLElement>('[data-el="boss"]');
  const bossPips = q<HTMLElement>('[data-el="bossPips"]');
  const bossHint = q<HTMLElement>('[data-el="bossHint"]');
  let lastBossKey = '';
  const waveEl = q<HTMLElement>('[data-el="wave"]');
  const moodEl = q<HTMLElement>('[data-el="mood"]');
  const clusterBtn = q<HTMLButtonElement>('[data-el="clusterBtn"]');
  const muteBtn = q<HTMLButtonElement>('[data-el="muteBtn"]');
  const studyBar = q<HTMLElement>('[data-el="studyBar"]');
  const bottomHud = q<HTMLElement>('[data-el="bottomHud"]');
  const oilTrack = q<HTMLElement>('[data-el="oilTrack"]');
  const oilFill = q<HTMLElement>('[data-el="oilFill"]');
  const sealsEl = q<HTMLElement>('[data-el="seals"]');
  const touchLayer = q<HTMLElement>('[data-el="touchLayer"]');
  const oilPctEl = q<HTMLElement>('[data-el="oilPct"]');
  const vacCdEl = q<HTMLElement>('[data-el="vacCd"]');
  const onboardEl = q<HTMLElement>('[data-el="onboard"]');
  const titleOverlay = q<HTMLElement>('[data-el="titleOverlay"]');
  const titleQualityBtn = q<HTMLButtonElement>('[data-el="titleQualityBtn"]');
  const pauseOverlay = q<HTMLElement>('[data-el="pauseOverlay"]');
  const pauseSubEl = q<HTMLElement>('[data-el="pauseSub"]');
  const qualityHintEl = q<HTMLElement>('[data-el="qualityHint"]');
  const vortexSwirlBtn = q<HTMLButtonElement>('[data-el="vortexSwirlBtn"]');
  const vortexModBtn = q<HTMLButtonElement>('[data-el="vortexModBtn"]');
  const endOverlay = q<HTMLElement>('[data-el="endOverlay"]');
  const endTitleEl = q<HTMLElement>('[data-el="endTitle"]');
  const endSubEl = q<HTMLElement>('[data-el="endSub"]');
  const endScoreEl = q<HTMLElement>('[data-el="endScore"]');
  const endGradeEl = q<HTMLElement>('[data-el="endGrade"]');
  const endWaveEl = q<HTMLElement>('[data-el="endWave"]');
  const endHashEl = q<HTMLElement>('[data-el="endHash"]');
  const lbOverlay = q<HTMLElement>('[data-el="lbOverlay"]');
  const lbBody = q<HTMLElement>('[data-el="lbBody"]');
  const pointerRing = q<HTMLElement>('[data-el="pointerRing"]');

  const triadItems = Array.from(triadEl.querySelectorAll<HTMLElement>('.antinode-triad-item'));
  const sealDiamonds = Array.from(sealsEl.querySelectorAll<HTMLElement>('.antinode-seal-diamond'));
  const studyPills = Array.from(studyBar.querySelectorAll<HTMLElement>('.antinode-study-pill'));
  const qualityBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-quality]'));
  const occBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-occ]'));
  const lbTabBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-lb-tab]'));

  const zoneNodes = new Map<TouchZoneId, HTMLElement>();
  container.querySelectorAll<HTMLElement>('[data-zone]').forEach((el) => {
    const id = el.dataset.zone as TouchZoneId | undefined;
    if (id !== undefined) zoneNodes.set(id, el);
  });

  // ---- Internal UI State ----
  let overlayVisible = true;
  let demoHidden = false;
  let lbOpen = false;
  let lbTab: LeaderboardTab = 'desktop';
  let lbTabInitialized = false;
  let cachedLeaderboard: LeaderboardEntry[] = [];
  let lastLbRenderKey = '';

  let lastScore = -1;
  let lastMult = -1;
  let lastGrade = '';
  let lastTriad = -1;
  let lastWave = -1;
  let lastMood = '';
  let lastCluster = '';
  let lastMuted: boolean | null = null;
  let lastSeals = -1;
  let lastOilPct = -1;
  let lastOilReady: boolean | null = null;
  let lastOilActive: boolean | null = null;
  let lastVacText = '';
  let lastStudyPreset = -1;
  let lastOnboardKey = '';
  let lastOccPreset: OcclusionPreset | null = null;
  let lastGraphicsQuality: GraphicsQuality | null = null;
  let lastVortexMode: boolean | null = null;
  let lastPhaseKey = '';
  let lastTouchShown = false;
  let lastPortrait: boolean | null = null;

  let prevChargeForFlare = 0;
  let flareTimeoutId: number | null = null;

  // ---- Viewport orientation sync ----
  function syncOrientation(): boolean {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const portrait = w < h;
    if (portrait !== lastPortrait) {
      lastPortrait = portrait;
      container.classList.toggle('antinode-touch-portrait', portrait);
      container.classList.toggle('antinode-touch-landscape', !portrait);
    }
    return portrait;
  }
  syncOrientation();
  const handleResize = (): void => {
    syncOrientation();
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);

  // ---- Leaderboard Rendering ----
  function renderLeaderboard(): void {
    const filtered =
      lbTab === 'all'
        ? cachedLeaderboard
        : cachedLeaderboard.filter((entry) => entry.device === lbTab);

    const key = `${lbTab}|${filtered.length}|${filtered
      .slice(0, 12)
      .map((e) => `${e.score}:${e.hash}`)
      .join(',')}`;
    if (key === lastLbRenderKey) return;
    lastLbRenderKey = key;

    for (let i = 0; i < lbTabBtns.length; i++) {
      const btn = lbTabBtns[i];
      if (btn === undefined) continue;
      btn.classList.toggle('active', btn.dataset.lbTab === lbTab);
    }

    if (filtered.length === 0) {
      const tabLabel = lbTab === 'all' ? 'any device' : lbTab;
      lbBody.innerHTML = `<div class="antinode-lb-empty">No ${escapeHtml(tabLabel)} runs recorded yet for this sanctuary.</div>`;
      return;
    }

    const sorted = filtered.slice().sort((a, b) => b.score - a.score).slice(0, 12);
    const rows = sorted
      .map(
        (entry, idx) => `
          <tr>
            <td class="dim">${idx + 1}</td>
            <td>${entry.score.toLocaleString()}</td>
            <td>${escapeHtml(entry.grade)}</td>
            <td class="dim">W${entry.wave}</td>
            <td class="dim">${entry.device === 'touch' ? 'Touch' : 'Desktop'}</td>
            <td class="dim">${escapeHtml(entry.hash.slice(0, 8))}</td>
          </tr>
        `,
      )
      .join('');

    lbBody.innerHTML = `
      <table class="antinode-lb-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Score</th>
            <th>Grade</th>
            <th>Wave</th>
            <th>Input</th>
            <th>Hash</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  function openLeaderboard(defaultDevice: InputDeviceKind): void {
    lbOpen = true;
    if (!lbTabInitialized) {
      lbTab = defaultDevice === 'desktop' ? 'desktop' : 'touch';
      lbTabInitialized = true;
    }
    lbOverlay.classList.remove('antinode-hidden');
    renderLeaderboard();
    callbacks.onOpenLeaderboard();
  }

  function closeLeaderboard(): void {
    lbOpen = false;
    lbOverlay.classList.add('antinode-hidden');
  }

  // ---- Wire Interactive Events ----
  const handleClick = (ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (target === null) return;

    const modeBtn = target.closest<HTMLElement>('[data-mode]');
    if (modeBtn !== null) {
      const mode = modeBtn.dataset.mode;
      if (mode === 'trials' || mode === 'endless' || mode === 'studies') {
        closeLeaderboard();
        callbacks.onStartMode(mode);
      }
      return;
    }

    const actionBtn = target.closest<HTMLElement>('[data-action]');
    if (actionBtn !== null) {
      const action = actionBtn.dataset.action;
      if (action === 'resume') {
        closeLeaderboard();
        callbacks.onTogglePause();
      } else if (action === 'restart') {
        closeLeaderboard();
        callbacks.onRestart();
      } else if (action === 'demo') {
        closeLeaderboard();
        callbacks.onStartDemo();
      } else if (action === 'cycleQuality') {
        const cur = callbacks.getGraphicsQuality?.() ?? lastGraphicsQuality ?? 'balanced';
        const idx = GRAPHICS_QUALITY_ORDER.indexOf(cur);
        const next = GRAPHICS_QUALITY_ORDER[(idx + 1) % GRAPHICS_QUALITY_ORDER.length] ?? 'balanced';
        callbacks.onSelectGraphicsQuality?.(next);
      } else if (action === 'leaderboard') {
        openLeaderboard(lastTouchShown ? 'touch' : 'desktop');
      } else if (action === 'closeLb') {
        closeLeaderboard();
      }
      return;
    }

    const qualityBtn = target.closest<HTMLElement>('[data-quality]');
    if (qualityBtn !== null) {
      const val = qualityBtn.dataset.quality;
      if (val === 'balanced' || val === 'high' || val === 'ultra') {
        callbacks.onSelectGraphicsQuality?.(val);
      }
      return;
    }

    const occBtn = target.closest<HTMLElement>('[data-occ]');
    if (occBtn !== null) {
      const val = Number(occBtn.dataset.occ);
      if (val === 0 || val === 0.08 || val === 0.11 || val === 0.15) {
        callbacks.onSelectOcclusionPreset(val);
      }
      return;
    }

    const camBtn = target.closest<HTMLElement>('[data-cam]');
    if (camBtn !== null) {
      const val = camBtn.dataset.cam;
      if (val === 'full' || val === 'subtle' || val === 'off') {
        callbacks.onSelectCameraMotion(val);
        syncCameraButtons();
      }
      return;
    }

    const shotsBtn = target.closest<HTMLElement>('[data-shots]');
    if (shotsBtn !== null) {
      callbacks.onSelectActionShots(shotsBtn.dataset.shots === 'on');
      syncCameraButtons();
      return;
    }

    const lbTabBtn = target.closest<HTMLElement>('[data-lb-tab]');
    if (lbTabBtn !== null) {
      const t = lbTabBtn.dataset.lbTab;
      if (t === 'desktop' || t === 'touch' || t === 'all') {
        lbTab = t;
        renderLeaderboard();
      }
      return;
    }

    if (target.closest('[data-el="clusterBtn"]') !== null) {
      callbacks.onCycleKeyCluster();
      return;
    }
    if (target.closest('[data-el="demoBtn"]') !== null) {
      closeLeaderboard();
      callbacks.onStartDemo();
      return;
    }
    if (target.closest('[data-el="muteBtn"]') !== null) {
      callbacks.onToggleMute();
      return;
    }
    if (target.closest('[data-el="pauseBtn"]') !== null) {
      callbacks.onTogglePause();
      return;
    }
    if (target.closest('[data-el="vortexSwirlBtn"]') !== null && lastVortexMode === true) {
      callbacks.onToggleVortexMode();
      return;
    }
    if (target.closest('[data-el="vortexModBtn"]') !== null && lastVortexMode === false) {
      callbacks.onToggleVortexMode();
    }
  };
  container.addEventListener('click', handleClick);

  function syncCameraButtons(): void {
    const current = callbacks.getCameraMotion();
    container.querySelectorAll<HTMLElement>('[data-cam]').forEach((b) => {
      const active = b.dataset.cam === current;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    // Close-ups follow the camera setting: with motion off they never play
    const shotsOn = callbacks.getActionShots() && current !== 'off';
    container.querySelectorAll<HTMLButtonElement>('[data-shots]').forEach((b) => {
      const active = (b.dataset.shots === 'on') === shotsOn;
      b.disabled = current === 'off';
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }
  syncCameraButtons();

  // ---- Onboarding Renderer ----
  function updateOnboarding(state: SimState, isTouch: boolean, portrait: boolean): void {
    const show = overlayVisible && state.phase === 'onboarding' && state.onboarding.active;
    if (!show) {
      if (lastOnboardKey !== '') {
        lastOnboardKey = '';
        onboardEl.classList.add('antinode-hidden');
      }
      return;
    }

    const step = state.onboarding.step;
    const key = `${step}|${isTouch ? 'T' : 'D'}|${portrait ? 'P' : 'L'}`;
    if (key === lastOnboardKey) return;
    lastOnboardKey = key;

    onboardEl.classList.remove('antinode-hidden');
    if (step === 0) {
      onboardEl.innerHTML = isTouch
        ? `${onboardingSvg('hammer')}<span>Tap NW bronze pad</span>`
        : `${onboardingSvg('hammer')}<span>Press Q · Ring the NW hammer</span>`;
    } else if (step === 1) {
      onboardEl.innerHTML = isTouch
        ? `${onboardingSvg('plunge')}<span>Tap crest<span class="antinode-onboard-sep">vs.</span>Hold → Lift</span>`
        : `${onboardingSvg('plunge')}<span>Hold LMB · Release on the crest</span>`;
    } else if (step === 2) {
      if (isTouch) {
        onboardEl.innerHTML = portrait
          ? `${onboardingSvg('pinch')}<span>Tap [VAC] or Pinch</span><span class="antinode-onboard-sep">·</span>${onboardingSvg('swirl')}<span>Swirl → Aim</span>`
          : `${onboardingSvg('swirl')}<span>Swirl → Aim</span><span class="antinode-onboard-sep">·</span>${onboardingSvg('pinch')}<span>Pinch / [VAC]</span>`;
      } else {
        onboardEl.innerHTML = `${onboardingSvg('plunge')}<span>A + S</span><span class="antinode-onboard-sep">·</span>${onboardingSvg('pinch')}<span>Space Vacuum</span>`;
      }
    } else {
      onboardEl.innerHTML = `${onboardingSvg('hammer')}<span>Resonance Ready</span>`;
    }
  }

  function updateBoss(state: SimState, isTouch: boolean): void {
    const boss = state.phase === 'playing' ? state.enemies.find((e) => e.alive && e.type === 'boss') : undefined;
    const shutters = boss ? boss.bossShuttersBroken.filter((b) => !b).length : 0;
    const key = boss ? `${boss.hp}|${shutters}|${isTouch}` : '';
    if (key === lastBossKey) return;
    lastBossKey = key;
    bossEl.classList.toggle('antinode-hidden', !boss);
    if (!boss) return;
    // Shutters sit on the last pips, so they visibly go first
    bossPips.innerHTML = Array.from({ length: boss.maxHp }, (_, i) => {
      const cls = i >= boss.hp ? '' : i >= boss.hp - shutters ? ' full shield' : ' full';
      return `<span class="antinode-boss-pip${cls}"></span>`;
    }).join('');
    bossPips.setAttribute('aria-label', `${boss.hp} of ${boss.maxHp} health`);
    const spike = isTouch ? 'Hold beside it and lift' : 'Hold and release beside it';
    bossHint.textContent =
      shutters > 0
        ? `${spike} on a crest to raise a spike. Each hit breaks a shutter (${shutters} left).`
        : 'Core exposed! Spikes, launched enemies, flung mines or a I, IV, V triad all finish it.';
  }

  function triggerCollarFlare(): void {
    pointerRing.classList.remove('flare');
    // Force clean animation restart
    void pointerRing.offsetWidth;
    pointerRing.classList.add('flare');
    if (flareTimeoutId !== null) window.clearTimeout(flareTimeoutId);
    flareTimeoutId = window.setTimeout(() => {
      pointerRing.classList.remove('flare');
      flareTimeoutId = null;
    }, 300);
  }

  return {
    root: container,

    update(
      state: SimState,
      device: InputDeviceKind,
      keyCluster: KeyCluster,
      muted: boolean,
      occlusionPreset: OcclusionPreset,
      vortexModifierMode: boolean,
      _projected: ProjectedBasinMetrics,
      leaderboard: LeaderboardEntry[],
      forceTouchPreview?: boolean,
    ): void {
      const isTouch = device !== 'desktop' || forceTouchPreview === true;
      const portrait = syncOrientation();
      cachedLeaderboard = leaderboard;

      if (isTouch !== lastTouchShown) {
        lastTouchShown = isTouch;
        container.classList.toggle('antinode-touch-active', isTouch);
        clusterBtn.classList.toggle('antinode-hidden', isTouch);
      }

      if (demoHidden) {
        return;
      }

      // Phase overlay toggles
      const inPlay = state.phase === 'playing' || state.phase === 'onboarding';
      const showTouchPads = isTouch && (inPlay || state.phase === 'paused');
      touchLayer.classList.toggle('antinode-hidden', !showTouchPads);
      topbar.classList.toggle('antinode-hidden', state.phase === 'title');
      bottomHud.classList.toggle('antinode-hidden', state.phase === 'title' || state.phase === 'gameover' || state.phase === 'victory');

      const showStudies = state.mode === 'studies' && state.phase !== 'title';
      studyBar.classList.toggle('antinode-hidden', !showStudies);

      const phaseKey = `${state.phase}|${overlayVisible ? 1 : 0}|${lbOpen ? 1 : 0}`;
      if (phaseKey !== lastPhaseKey) {
        lastPhaseKey = phaseKey;
        titleOverlay.classList.toggle('antinode-hidden', !(overlayVisible && state.phase === 'title' && !lbOpen));
        pauseOverlay.classList.toggle('antinode-hidden', !(overlayVisible && state.phase === 'paused' && !lbOpen));
        endOverlay.classList.toggle(
          'antinode-hidden',
          !(overlayVisible && (state.phase === 'gameover' || state.phase === 'victory') && !lbOpen),
        );
      }

      // Top-left Score / Multiplier / Grade / Triad
      if (state.score !== lastScore) {
        lastScore = state.score;
        scoreEl.textContent = state.score.toLocaleString();
      }
      if (state.styleMultiplier !== lastMult) {
        lastMult = state.styleMultiplier;
        multEl.textContent = `${state.styleMultiplier}×`;
      }
      if (state.styleGrade !== lastGrade) {
        lastGrade = state.styleGrade;
        gradeEl.textContent = state.styleGrade;
      }
      if (state.triadProgress !== lastTriad) {
        lastTriad = state.triadProgress;
        for (let i = 0; i < triadItems.length; i++) {
          const item = triadItems[i];
          if (item === undefined) continue;
          const lit = i < state.triadProgress;
          const next = i === state.triadProgress;
          item.classList.toggle('lit', lit);
          item.classList.toggle('next', next);
        }
      }

      // Top-right Wave / Mood / Cluster / Mute
      if (state.wave !== lastWave) {
        lastWave = state.wave;
        waveEl.textContent = state.mode === 'studies' ? `S${state.wave}` : `W${state.wave}`;
      }
      if (state.mood !== lastMood) {
        lastMood = state.mood;
        moodEl.textContent = MOOD_LABELS[state.mood];
      }
      if (keyCluster !== lastCluster) {
        lastCluster = keyCluster;
        clusterBtn.textContent = keyCluster;
      }
      if (muted !== lastMuted) {
        lastMuted = muted;
        muteBtn.innerHTML = svgIconSpeaker(muted);
      }

      // Studies harmonic preset highlight
      if (showStudies && state.harmonicPreset !== lastStudyPreset) {
        lastStudyPreset = state.harmonicPreset;
        for (let i = 0; i < studyPills.length; i++) {
          const pill = studyPills[i];
          if (pill === undefined) continue;
          pill.classList.toggle('active', Number(pill.dataset.study) === state.harmonicPreset);
        }
      }

      // Bottom-center Oil charge bar & 3 Brazier Seals
      const oilPct = Math.round(Math.max(0, Math.min(1, state.overdriveCharge)) * 100);
      const oilReady = state.overdriveCharge >= 0.33;
      if (oilPct !== lastOilPct) {
        lastOilPct = oilPct;
        oilFill.style.width = `${oilPct}%`;
        oilPctEl.textContent = `${oilPct}%`;
      }
      if (oilReady !== lastOilReady) {
        lastOilReady = oilReady;
        oilTrack.classList.toggle('ready', oilReady);
        const oilPad = zoneNodes.get('OIL');
        oilPad?.classList.toggle('ready', oilReady);
        oilPad?.classList.toggle('cooling', !oilReady);
      }
      if (state.overdriveActive !== lastOilActive) {
        lastOilActive = state.overdriveActive;
        oilTrack.classList.toggle('active', state.overdriveActive);
        zoneNodes.get('OIL')?.classList.toggle('active', state.overdriveActive);
      }

      if (state.seals !== lastSeals) {
        lastSeals = state.seals;
        for (let i = 0; i < sealDiamonds.length; i++) {
          const d = sealDiamonds[i];
          if (d === undefined) continue;
          const intact = i < state.seals;
          d.classList.toggle('intact', intact);
          d.classList.toggle('lost', !intact);
        }
      }

      // Mobile hammer cooldown & vacuum readiness visual states
      if (showTouchPads) {
        const corners: readonly ('NW' | 'NE' | 'SW' | 'SE')[] = ['NW', 'NE', 'SW', 'SE'];
        let allReady = true;
        for (let i = 0; i < corners.length; i++) {
          const c = corners[i];
          if (c === undefined) continue;
          const hs = state.hammers[c];
          const ready = hs.cooldown <= 0.001;
          if (!ready) allReady = false;
          const pad = zoneNodes.get(c);
          if (pad !== undefined) {
            pad.classList.toggle('ready', ready);
            pad.classList.toggle('cooling', !ready);
            pad.classList.toggle('active', hs.strikeAnim > 0.35);
          }
        }
        const vacReady = state.vacuumCooldown <= 0.001;
        const vacText = vacReady ? 'RDY' : `${state.vacuumCooldown.toFixed(1)}s`;
        if (vacText !== lastVacText) {
          lastVacText = vacText;
          vacCdEl.textContent = vacText;
        }
        const vacPad = zoneNodes.get('VAC');
        vacPad?.classList.toggle('ready', vacReady);
        vacPad?.classList.toggle('cooling', !vacReady);
        zoneNodes.get('CATHEDRAL_SEAL')?.classList.toggle('ready', allReady);
        zoneNodes.get('BRIDGE_ALL')?.classList.toggle('ready', allReady);
      }

      // Pause settings state
      if (state.phase === 'paused') {
        pauseSubEl.textContent = `Wave ${state.wave} · ${MOOD_LABELS[state.mood]}`;
      }
      const curQuality = callbacks.getGraphicsQuality?.() ?? 'balanced';
      if (curQuality !== lastGraphicsQuality) {
        lastGraphicsQuality = curQuality;
        for (let i = 0; i < qualityBtns.length; i++) {
          const b = qualityBtns[i];
          if (b === undefined) continue;
          b.classList.toggle('active', b.dataset.quality === curQuality);
        }
        qualityHintEl.textContent = GRAPHICS_QUALITY_HINTS[curQuality];
        titleQualityBtn.textContent = `Quality: ${GRAPHICS_QUALITY_LABELS[curQuality]}`;
      }
      if (occlusionPreset !== lastOccPreset) {
        lastOccPreset = occlusionPreset;
        for (let i = 0; i < occBtns.length; i++) {
          const b = occBtns[i];
          if (b === undefined) continue;
          b.classList.toggle('active', Number(b.dataset.occ) === occlusionPreset);
        }
      }
      if (vortexModifierMode !== lastVortexMode) {
        lastVortexMode = vortexModifierMode;
        vortexSwirlBtn.classList.toggle('active', !vortexModifierMode);
        vortexModBtn.classList.toggle('active', vortexModifierMode);
      }

      // End-of-run summary
      if (state.phase === 'gameover' || state.phase === 'victory') {
        endTitleEl.textContent = state.phase === 'victory' ? 'Sanctuary Resounded' : 'Seals Extinguished';
        endSubEl.textContent =
          state.mode === 'endless'
            ? `Daily Seed #${state.seed >>> 0}`
            : state.mode === 'studies'
              ? 'Precision Study Complete'
              : 'Sanctuary Trials Summary';
        endScoreEl.textContent = state.score.toLocaleString();
        endGradeEl.textContent = state.styleGrade;
        endWaveEl.textContent = `${state.wave} · ${state.bestTriadChain}`;
        endHashEl.textContent = formatHash(state.stateHash);
      }

      if (lbOpen) {
        renderLeaderboard();
      }

      updateOnboarding(state, isTouch, portrait);
      updateBoss(state, isTouch);
    },

    getTouchZones(): TouchZoneHitbox[] {
      const zones: TouchZoneHitbox[] = [];
      zoneNodes.forEach((el, id) => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        zones.push({
          id,
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          cx,
          cy,
          radius: Math.max(rect.width, rect.height) * 0.5,
        });
      });
      return zones;
    },

    showPhaseOverlay(visible: boolean): void {
      overlayVisible = visible;
      if (!visible) {
        titleOverlay.classList.add('antinode-hidden');
        pauseOverlay.classList.add('antinode-hidden');
        endOverlay.classList.add('antinode-hidden');
        onboardEl.classList.add('antinode-hidden');
        lastOnboardKey = '';
      }
      lastPhaseKey = '';
    },

    setDemoHidden(hidden: boolean): void {
      demoHidden = hidden;
      container.classList.toggle('antinode-hidden', hidden);
      if (hidden) {
        closeLeaderboard();
        topbar.classList.add('antinode-hidden');
        bottomHud.classList.add('antinode-hidden');
        touchLayer.classList.add('antinode-hidden');
        studyBar.classList.add('antinode-hidden');
        titleOverlay.classList.add('antinode-hidden');
        pauseOverlay.classList.add('antinode-hidden');
        endOverlay.classList.add('antinode-hidden');
        onboardEl.classList.add('antinode-hidden');
        pointerRing.classList.remove('visible', 'vortex-locked');
        lastOnboardKey = '';
      }
      lastPhaseKey = '';
    },

    setPointerFeedback(
      x: number,
      y: number,
      active: boolean,
      chargeNorm: number,
      vortexLocked: boolean,
    ): void {
      const show = active || vortexLocked;
      if (!show) {
        pointerRing.classList.remove('visible', 'vortex-locked');
        prevChargeForFlare = 0;
        return;
      }

      const clamped = Math.max(0, Math.min(1, chargeNorm));
      const scale = vortexLocked ? 1.08 : 0.72 + clamped * 0.54;
      pointerRing.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      pointerRing.classList.add('visible');
      pointerRing.classList.toggle('vortex-locked', vortexLocked);

      // Subtle molten-bronze collar ring flare at 50% and 100% plunge charge milestones
      const crossedHalf = prevChargeForFlare < 0.5 && clamped >= 0.5;
      const crossedFull = prevChargeForFlare < 0.995 && clamped >= 0.995;
      if (crossedHalf || crossedFull) {
        triggerCollarFlare();
      }
      prevChargeForFlare = clamped;
    },

    dispose(): void {
      if (flareTimeoutId !== null) {
        window.clearTimeout(flareTimeoutId);
        flareTimeoutId = null;
      }
      container.removeEventListener('click', handleClick);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      container.remove();
      if (ownsStyle && styleEl !== null) {
        styleEl.remove();
      }
      zoneNodes.clear();
    },
  };
}
