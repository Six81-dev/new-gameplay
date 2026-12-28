# Visual Quality, Build & Playability QA Audit — **`ANTINODE`**

> **Status:** **PASSED — Playable Build Complete & Verified (Desktop + Phone/Touch)**  
> **Date:** 2026-12-28  
> **Reference Standard:** [3d-photorealism-guide.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/02-research/3d-photorealism-guide.md) (`[BLOCK]` Gates `C1–C7`, `L1–L7`, `M1–M3`, `G1–G4`, `O1–O2`, `P1–P2`)

---

## 1. Automated Verification Summary

| Check | Command | Result | Details |
|---|---|---|---|
| **Type Safety** | `npx tsc --noEmit` | **PASS (0 errors)** | Strict mode (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`) |
| **Unit & Determinism Tests** | `npx vitest run` | **PASS (5/5 files, 28/28 tests)** | `waveField` (6, incl. 10,000 overdrive frames & zero-DOM guard), `vortex` (3), `rogueSpike` (5, incl. `0.55×` Rammer stagger & `distanceToBrazier ≥ 3.8 m`), `touchGestures` (11 v1.1 FSM cases), `determinism` (3, 60/120/144 Hz Daily Seed replay hash equality & Triad detonation) |
| **Production Bundle** | `npm run build` | **PASS (2.11 s)** | `dist/index.html` `4.52 kB`, `index` `277.74 kB` (`85.36 kB` gz), `postfx` `303.91 kB` (`151.78 kB` gz), `three` `521.96 kB` (`133.03 kB` gz) |
| **Console / Page / WebGL Errors** | Playwright Headless Chrome + WebGL2 | **0 Errors** | `CONSOLE_ERRORS: []`, `PAGE_ERRORS: []` (verified inline SVG favicon eliminated `/favicon.ico` 404/403) |

---

## 2. Telemetry & Startup Performance

- **Software WebGL2 (`SwiftShader`, `1280×720` Desktop Tier):** `frameMs: 13.1 ms`, `simMs: 1.7 ms`, `41.3 FPS` (comfortably below `16.67 ms` desktop target even before hardware GPU acceleration!), `planarReflectionActive: true`, `n8aoEnabled: true`, `textures: 76`, `geometries: 138`, `programs: 19`.
- **Procedural PBR Bake (`pbrLibrary.ts`):** High tier **`233–255 ms`** (`< 400 ms` budget!), Mobile tier **`75–77 ms`**.
- **Material & Geometry Audits:**
  - `1,507` beveled meshes, **`0` missing `uv1`** (Gate `C5` pass), **`0` NaN vertices**.
  - Gate `C1` (colorSpace purity): **`0` failures** across all 15 materials.
  - Gate `C2` (`roughness === 1.0`, `metalness === 1.0` with ORM bound): **`0` failures**.
  - Gate `M2` (slate linear luminance): `avg = 0.0413`, `max = 0.0479`, `pureBlack = 0`, `specularIntensity = 0.1` (`F₀ ≈ 0.004`).
  - Northern bell ceiling: `maxBellY = 4.63 m ≤ 4.65 m` (pass).
  - Hammer outer housing: `maxHammerR = 6.3446 m ≤ 6.45 m` (pass).
  - Armored Rammer mobile collar: `0.30 m ≥ 0.25 m` matte vermilion `#b83a24` (pass).
  - Shadow density (`23 m` frustum): **`0.0112 m/texel`** desktop (`2048²`) / **`0.0225 m/texel`** mobile (`1024²`) — both strictly pass Gate `L6 ≤ 0.025 m/texel`.

---

## 3. Live Interactive Playtest

Verified interactively on the running Vite dev server (`http://localhost:5173`):
- Title overlay renders cleanly over live sunlit Pantheon water with all mode buttons (**Sanctuary Trials**, **Endless / Daily Seed**, **Precision Studies**, **Leaderboard**).
- Clicking **Sanctuary Trials**, pressing **`Q`, `W`, `A`, `S`**, and holding **`LMB` (`350 ms`)** over the center water executed live wave-interference launches and updated HUD cleanly: **`0 · 1× · C` → `1,650 · 2× · B` → `5,100 · 3× · B` → `7,200 · 4× · A`**.
- Pause menu verified with **Touch Occlusion Offset (`0% / 8% / 11% / 15%`)**, **Touch Vortex Input (`Swirl Gesture / Modifier Hold`)**, and **Resume / Restart / Leaderboard**.

---

## 4. 14-Shot Visual Audit & AAA Polish Pass

Initial capture inspected **14 real WebGL2 screenshots** (`Title`, `Hero 3/4 Morning`, `Grazing Fresnel`, `Contact Close-Up`, `Twilight Shadow Fill`, `Twilight Gameplay`, `Overcast Squall`, `High-Noon Emerald`, `N8AO Debug`, `Gameplay Action`, `Desktop Rec. 709 Grayscale`, `Mobile Landscape 844×390`, `Mobile Portrait 390×844`, and `Mobile Portrait Rec. 709 Grayscale`), catching **7 high-impact visual & layout improvements**:

| # | Defect Found (v1 Capture) | Root-Cause Fix Applied | v2 Verification Status |
|---|---|---|---|
| **1** | **Mobile Landscape (`844×390`) touch pads stacked top-left** over Score | Fixed `lastPortrait: boolean | null = null` initialization bug in [hud.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/ui/hud.ts) & widened Landscape `[OIL]`/`[VAC]` inward offset to `+98px` (true `24 px` inert dead-zone clear of `50 px` hammer pads!) | **VERIFIED** (`12_mobile_landscape.png` — crisp flanking bronze thumb arcs & unobstructed basin!) |
| **2** | **Title overlay legend slightly overlapped Sanctuary Brazier** | Tightened title vertical padding and button stack spacing in [hud.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/ui/hud.ts) | **VERIFIED** (`01_title_morning.png` — balanced hierarchy, brazier clearer) |
| **3** | **Flat beige outer courtyard floor** beyond basin rim | Extended `apronGeo` to `R = 24.5 m` with crisp metric UVs + added concentric sunken dark-slate paving bands & 12 radial ashlar stone joint bars in [observatory.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/geometry/observatory.ts) | **VERIFIED** (`01`, `02`, `06`, `12`, `13` — monumental courtyard depth!) |
| **4** | **Open dark rectangular arch ends** on `244°` horseshoe colonnade | Added sculpted beveled travertine terminal cornice capstones at both ends (`θ = ±122°`) in [observatory.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/geometry/observatory.ts) | **VERIFIED** (`01`, `02`, `06` — clean masonry termination!) |
| **5** | **Slight hammer plate overhang & deep bronze pits** in macro close-up | Seated `basePlate` flush (`y = 0.346 m`, `z = +0.14 m`) in [mechanisms.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/geometry/mechanisms.ts) & reduced `bronzeCast` Worley pit/Sobel strength ~45% in [pbrLibrary.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/materials/pbrLibrary.ts) | **VERIFIED** (`04_contact_closeup.png` — fine sand-cast patina & crisp bevel glints!) |
| **6** | **Too many rim ghost spikes & milky wave foam** | Restricted auto-spikes inside `r ≤ 4.75 m` (`≤ 3` active, `1.65 m` spacing) in [rogueSpike.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/sim/rogueSpike.ts) & tightened `crestFoam` strictly to breaking peaks in [water.glsl.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/rendering/shaders/water.glsl.ts) | **VERIFIED** (`02`, `06`, `10` — dramatic single-tower Rogue Spikes & crystal-clear obsidian-slate water!) |
| **7** | **Subtle Portrait shadow cutoff seam & soft AO** | Expanded shadow frustum `9.0 → 11.5 m` (`23 m` span, still `≤ 0.0225 m/tx` mobile!) in [renderEngine.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/rendering/renderEngine.ts), boosted `N8AO` (`aoRadius: 1.15, intensity: 2.45`) in [postStack.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/rendering/postStack.ts), enriched Morning Oculus EV (`key 5.6 / fill 0.78 / shaft 0.34`) in [envIbl.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/materials/envIbl.ts) | **VERIFIED** (`09_ao_debug.png`, `13_mobile_portrait.png` — zero shadow cutoff seam, crisp contact AO!) |

---

## 5. Gate Verdict

- **Visual Quality Gates (`C1–C7`, `L1–L7`, `M1–M3`, `G1–G4`, `O1–O2`, `P1–P2`):** **PASS**
- **Gameplay & Multi-Touch Parity (Desktop + Phone Landscape + Phone Portrait):** **PASS**
- **Console / WebGL2 Cleanliness:** **0 errors, 0 page exceptions**
- **Ready for live play & sharing.**

---

## 6. Live 3D Multi-Camera Explainer / Demo Theater Audit

Added a real-time, in-engine **7-Chapter Animated Multi-Camera 3D Explainer / Demonstration Theater** (`src/demo/explainerDirector.ts`, `src/ui/demoOverlay.ts`) driving `ANTINODE`'s actual `128×128` wave physics, alternate animated camera rails (`27°–53°` FOV inside Gate `G2`), slow-motion impact emphasis, SVG 3D world-anchored leader-line callouts, live input badges, and clickable chapter progress bar.

### Automated Verification
- **`npx tsc --noEmit`:** **PASS (0 errors)**
- **`npx vitest run`:** **PASS (6/6 files, 30/30 tests)** — added [explainerDirector.test.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/__tests__/explainerDirector.test.ts) verifying all 7 chapters step through real `stepSim()` with zero NaNs, FOV strictly inside `[27°, 53°]`, real physics triggers (hammers, Rogue Spike, bell hits & Triad, vortex, vacuum crater, overdrive, Cathedral Ring), wrap-around navigation, pause freeze, touch/desktop hint parity, and clean `stop()`.
- **`npm run build`:** **PASS (2.15 s)**
- **Playwright Headless Chrome WebGL2 Audit (`00`–`08`):** `CONSOLE_ERRORS: []`, `PAGE_ERRORS: []`, `TITLE_RESTORED_AFTER_EXIT: True`, `TOPBAR_DEMO_BTN_VISIBLE: True`.

### Captures Inspected (`1280×720` Desktop + `390×844` Mobile Portrait)
1. `00_title_with_demo_btn.png` — Title Screen with brushed-bronze **Watch Live Demo** entry beside **Leaderboard** (Sanctuary Brazier framing preserved).
2. `01_ch1_overview.png` — High establishing sweep & Sanctuary push-in with clean leader lines to *Cathedral Bells*, *Armored Rammer*, and *Sanctuary Brazier*.
3. `02_ch2_macro_hammer.png` — Low macro close-up on NW spring-loaded bronze rim hammer & expanding wave spray.
4. `03_ch3_rogue_spike_slowmo.png` — Grazing water-level shot during `0.30×` slow-motion Rogue Spike cresting.
5. `04_ch4_bells_triad.png` — Low upward cathedral bell arc catching swinging Bell V (`A2`) and clapper during `I → IV → V` Triad completion.
6. `05_ch5_vortex_bola.png` — 45° Rankine vortex tracking shot with optical current ribbon callout over noon basin.
7. `06_ch6_vacuum_crater.png` — Side-angle rainy squall `2.6 m` localized Vacuum Crater implosion around the brass stylus.
8. `07_ch7_twilight_overdrive.png` — Chiaroscuro Twilight finale showing `1.8×` Oil-Film Overdrive reflections and two launched rammers.
9. `08_mobile_portrait_ch3_spike.png` — Mobile Portrait (`390×844`) Chapter 3 slow-motion launch with all 5 transport buttons on one clean row and zero callout overlap.

### Explainer Polish Fixes Applied & Re-Verified
- **Cross-chapter wave & plume isolation:** Exported `clearWaveField(state)` in [stepSim.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/sim/stepSim.ts), added `clear()` on `SpikePoolRig` in [spikePool.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/geometry/spikePool.ts), exposed `clearVfx()` / `stepVfx()` in [renderEngine.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/rendering/renderEngine.ts), and reset VFX on every chapter change / auto-advance in [main.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/main.ts) (plus stepping VFX inside `advanceDemo`). Eliminated leftover fluted crown plumes across chapters.
- **Dynamic live callout safe bounds:** Updated [demoOverlay.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/ui/demoOverlay.ts) to measure live bounding rects of `.antinode-demo-topbar`, `.antinode-demo-dock`, and visible `.antinode-demo-input-badge` so leader-line pills never clip chrome on Desktop or Mobile Portrait.
- **Single-row compact Mobile Portrait controls:** Tightened `< 720 px` button padding/gaps in [demoOverlay.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/ui/demoOverlay.ts) so `PREV`, `PAUSE`, `NEXT`, `PLAY NOW`, and `EXIT` align cleanly on one row at `390 px` width.
- **Camera, velocity & button contrast polish:** Pulled Ch 1 camera slightly south/higher so the Sanctuary Brazier stays clear above the dock, raised Ch 2 macro angle, tuned Ch 3 launch `vy` (`9.2 → 6.8`) so the airborne Rammer frames heroically under the bells, adjusted Ch 7 *Twilight Reflections* anchor onto the oil-film sheen, and brightened the Title Screen **Watch Live Demo** border in [hud.ts](file:///home/antigravity/Six81-dev/new-gameplay/src/ui/hud.ts).

