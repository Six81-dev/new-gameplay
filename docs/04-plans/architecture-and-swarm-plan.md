# Technical Architecture & Phase 2 Swarm Execution Plan — **`ANTINODE`**

> **Version:** 1.0  
> **Status:** Pending 4-Agent Council Ratification & User Confirmation  
> **Performance Target:** Locked **60 FPS (`≤ 16.67 ms`)** on desktop GPUs (`~10.8–12.5 ms` nominal) and smooth 60 FPS with dynamic resolution scaling on modern integrated laptops  
> **Asset Constraint:** **100% Procedural** (zero external 3D models, zero CDN textures, zero audio files)

---

## 1. Tech Stack & Dependency Baseline

| Package | Version Band | Role |
|---|---|---|
| `vite` | `^6.x` | Dev server, HMR, production bundler |
| `typescript` | `^5.7+` | Strict typed simulation & rendering (`strict: true`, `noUncheckedIndexedAccess: true`) |
| `three` | `^0.174+` (`r170–r183+`) | WebGL2 renderer, `PMREMGenerator`, `MeshPhysicalMaterial`, `DataTexture`, `HalfFloatType` |
| `@types/three` | matching `three` | Type definitions |
| `postprocessing` (`pmndrs`) | `^6.36+` | Merged `EffectPass`, `BloomEffect` (`mipmapBlur`), `ToneMappingEffect (AGX)`, `SMAAEffect`, `ChromaticAberrationEffect`, `VignetteEffect`, `NoiseEffect` |
| `n8ao` | `^1.9+` | `N8AOPostPass` (`halfRes: true, gammaCorrection: false`) |
| `vitest` | `^3.x` | Pure Node headless unit tests for `src/sim/` determinism, CFL stability, Rankine vortex, and Daily Seed hashing |

---

## 2. Directory Structure & Clean Module Boundaries

```text
/home/antigravity/Six81-dev/new-gameplay/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── docs/                                # Complete Phase 1 design, research & consensus docs
└── src/
    ├── main.ts                          # Bootstrapping, DPR cap, resize, error boundary, compileAsync
    ├── sim/                             # PURE DOM-FREE / THREE-FREE DETERMINISTIC SIMULATION (Vitest target)
    │   ├── types.ts                     # FROZEN M0 contract: SimState, SimEvents, InputFrame, MoodId, EnemyType, BellState, WaveFieldView
    │   ├── prng.ts                      # Mulberry32 deterministic PRNG & Daily Seed hash
    │   ├── waveField.ts                 # 128×128 Float32Array wave PDE, adaptive CFL, tanh clamp, kernels
    │   ├── vortex.ts                    # Decoupled analytical Rankine VortexEntity & drag smoother
    │   ├── rogueSpike.ts                # Peak detector (45 cm / ±130 ms), magnetism, trajectory bias
    │   ├── entities.ts                  # Armored Rammer, Counter-Pinger, Chain-Mine Cluster, Tidal Boss
    │   ├── bells.ts                     # 1-DOF damped pendulum bells & I→IV→V Triad sequencer
    │   ├── scoring.ts                   # Style multiplier (1×–12×), grades (C–Ω), Brazier seals
    │   ├── waves.ts                     # 8 Sanctuary Trials, Endless spawner, 10 Precision Studies
    │   └── stepSim.ts                   # Fixed 1/60 s stepSim(state, input, dt) + hit-stop queue
    ├── controls/
    │   ├── inputManager.ts              # Unified PointerEvent router (mouse/pen/touch, 500 ms synth-mouse debounce, guards)
    │   ├── touchGestures.ts             # Pure DOM-free multi-touch FSM (swirl/pinch/PINCH_DRAIN/slide-chords/occlusion)
    │   └── onboarding.ts                # 30-second interactive zero-text onboarding (auto Desktop ↔ Touch glyphs)
    ├── materials/
    │   ├── noise.ts                     # Seamless periodic tileableNoise/FBM/Worley/DomainWarp/Sobel/ORM
    │   ├── pbrLibrary.ts                # GPU/Worker bake (< 400 ms) of slate, ivory, travertine, bronze, iron, oil
    │   └── envIbl.ts                    # Procedural linear HDR equirectangular → PMREMGenerator builder (4 moods)
    ├── geometry/
    │   ├── observatory.ts               # Parametric Pantheon basin, concave alcoves, block jitter, compass inlays
    │   ├── mechanisms.ts                # Horological rim hammers, stylus arm, horseshoe bells (y_top ≤ 4.65 m), brazier
    │   ├── enemies.ts                   # Beveled buoys (20–35 mm mobile chamfers), Counter-Pinger, Chain-Mine, Tidal Boss
    │   └── spikePool.ts                 # Pooled N=8 animated crown-plume meshes + 768 (384 mobile) Mie droplet buffer
    ├── rendering/
    │   ├── shaders/
    │   │   ├── water.glsl.ts            # Bicubic wave height, Beer-Lambert, planar UV warp, blendRNM capillaries, specular AA, caustics
    │   │   ├── crownPlume.glsl.ts       # Physically shaded premultiplied translucent plume w/ Mie rim (NEVER additive!)
    │   │   ├── optics.glsl.ts           # Volumetric oculus shaft & AgX Punchy CDL look shader
    │   │   └── diegetic.glsl.ts         # Optical LMB brass shadow penumbra & RMB foam/current ribbon
    │   ├── planarReflection.ts          # Half-res CSS-capped HalfFloatType HDR mirrored camera pass (Desktop)
    │   ├── postStack.ts                 # Two-layer Opaque→N8AO → Water/VFX → Bloom(1.30) → AgX+CDL → SMAA/Grain (multisampling: 0)
    │   └── renderEngine.ts              # Mood/tier switching, responsive aspect-fit camera, shadow (2048²/1024²), DRS, compileAsync, disposal
    ├── audio/
    │   ├── reverb.ts                    # Procedural Pantheon dome impulse-response ConvolverNode generator
    │   └── soundEngine.ts               # HRTF stereo modal bells (D2/G2/A2), iOS silent unlock, Android haptics, tension/sub-drop
    ├── ui/
    │   ├── hud.ts                       # Responsive matte glass HUD, safe-area bronze thumb arcs, Desktop|Touch|All leaderboard tabs
    │   └── debugHooks.ts                # Window QA hooks for 6-Shot Diagnostic + 5 Gameplay + 5 Mobile Audit captures
    └── __tests__/
        ├── waveField.test.ts            # CFL stability, 10k overdrive resonance, SPACE localized kernel
        ├── vortex.test.ts               # Rankine continuity at r_core, linear-aim transition
        ├── rogueSpike.test.ts           # ±130 ms / 45 cm steepening, magnetism, 0.55× Rammer stagger
        ├── touchGestures.test.ts        # 11 multi-touch FSM tests (zig-zag, pinch, PINCH_DRAIN, occlusion, 500 ms debounce)
        └── determinism.test.ts          # Daily Seed replay hash equality across 60/120/144 Hz dt feeds
```

---

## 3. Core Technical Contracts & Numerical Safeguards

1. **Zero-GC Authoritative Wave Upload (`waveField.ts` → `renderEngine.ts`):**
   - `128 × 128` grid (`Δx = 0.09375 m`, `12.0 m` span).
   - **100% Three-Free `src/sim/` Purity:** Packs `[h_clamped, ∂h/∂x, ∂h/∂z, max(0, -∇²h) * κ_norm]` into a pre-allocated **`Uint16Array` (`128 × 128 × 4 × 2 B = 131,072 B = 128.0 KiB`)** via a **zero-dependency inline IEEE-754 float32→float16 bit-packer** using scratch `Float32Array(1)` / `Uint32Array(1)` views — **never** importing `THREE.DataUtils.toHalfFloat` into `src/sim/`. A Vitest guard asserts zero `three`/`window`/`document` imports across `src/sim/*`. Cubic drag above `|h| > 1.8 m` **damps velocity smoothly** rather than hard-clipping `hCurr` (preventing checkerboard ringing at `Δx = 9.375 cm`).
   - Uploaded via `DataTexture` (`format: THREE.RGBAFormat, type: THREE.HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS/wrapT: ClampToEdgeWrapping`). *Zero optional `EXT_color_buffer_float` dependency — core WebGL2 everywhere.*
   - Fixed-timestep accumulator inside `main.ts` (`dt_fixed = 1/60 s`, clamping incoming frame `dt ≤ 0.05 s`) guarantees identical physics across 60, 120, and 144 Hz monitors.
2. **True Two-Layer Post-`N8AO` Water Rendering & Non-Feedback `opaqueCopyRT` (`postStack.ts`, Gate `C6` `[BLOCK]`):**
   - **Pass A:** Renders opaque Pantheon geometry + underwater slate + buoys/hammers/bells → `N8AOPostPass (halfRes: true, gammaCorrection: false)` composites contact AO into the opaque HDR buffer.
   - **Snapshot Blit (`opaqueCopyRT`):** Immediately copies/blits Pass A's AO-grounded HDR color (and preserves its `DepthTexture`) into a dedicated **`opaqueCopyRT`**, preventing WebGL2 `GL_INVALID_OPERATION` framebuffer feedback loops (Gate `C6`).
   - **Pass B:** Water Surface, Crown-Plumes (`6a`, premultiplied/alpha-blended translucent — **never additive!**), and Additive Sparks/Shafts/Dust (`6b`) bind `opaqueCopyRT.texture` + `opaqueDepthTex` for refraction & soft-depth fade while rendering into the composer's active HDR target with **`depthTest: true, depthWrite: false`** (ensuring water/sparks never draw over foreground columns!).
   - **Pass C (Merged `EffectPass` — Linear HDR → Display-Linear → Single Final sRGB Encode):** Runs **after** Pass B so `> 1.30` clapper sparks & `> 1.6×` crests bloom cleanly:
     `BloomEffect (mipmapBlur: true, luminanceThreshold: 1.30, luminanceSmoothing: 0.20, linear HDR)` **→** `ToneMappingEffect (AGX)` *(outputs display-linear inside `pmndrs/postprocessing`!)* **→** custom `AgX Punchy CDL` (`pow(c, 1.35)` + Rec. 709 sat `1.20–1.35`, applied in display-linear space) **→** `SMAAEffect` + `CA (≤ 0.0016)` + `Vignette (0.22–0.48)` + luminance-weighted monochromatic `Film Grain (0.015–0.040 perceptual, tuned for linear-to-sRGB response)` **→** single final sRGB output encode.
3. **Planar Reflection Resolution Cap & Fallback:**
   - `w = Math.min(960, Math.floor(cssW * 0.5))`, `h = Math.min(540, Math.floor(cssH * 0.5))`, `THREE.HalfFloatType`, linear color space, **zero tone mapping**.
   - Auto-falls back to geometry-baked interior+bell HDR `PMREM` if frame time exceeds `16.0 ms` persistently (Low tier / constrained laptops).
4. **Strict One-Way Import DAG & Shared Contracts:**
   - **`src/sim/types.ts` (Frozen in M0):** Exports `SimState`, `SimEvents`, **`InputFrame` (incl. `vacuumTarget: { x: number; z: number } | null` for mobile pinch midpoint parity!)**, `MoodId`, `EnemyType`, `BellState`, and `WaveFieldView`.
   - **Zero Role 4 ↔ Role 2 circular import:** `src/geometry/spikePool.ts` builds pure `BufferGeometry` + `InstancedMesh` attributes/update methods only; custom `ShaderMaterial` (`crownPlume.glsl.ts`) is injected by `src/rendering/renderEngine.ts`.
   - **Mandatory `uv1` & Tangent Contract:** `src/geometry/*` populates `geometry.setAttribute('uv1', geometry.attributes.uv)` on every mesh receiving an `aoMap` (Gate `C5`) and validates non-degenerate UVs / computes tangents (with pole fallback) on radial brushed bronze hubs.
   - **Shared PBR Cache & Disposal:** `src/materials/pbrLibrary.ts` exports `bakePbrLibrary(renderer)` using a **single shared texture cache across all 4 moods** (staying `≤ 220 MB` desktop / **`≤ 96 MB` mobile VRAM**), and `envIbl.ts` immediately `.dispose()`s each source equirectangular `DataTexture` and `PMREMGenerator` after baking (with **`waterMesh.visible = false`** during geometry-baked `PMREM` passes).
   - **`debugHooks.ts` ↔ `renderEngine.ts` Controller Interface:** Frozen minimal API exposed by Role 2 and consumed by Role 5's `src/ui/debugHooks.ts`: `setMood(id)`, `setCameraShot(shotId)`, `setAoDebug(enabled)`, `setPlanarReflectionEnabled(enabled)`, `triggerFreezeFrame(ms)`, `getFrameStats()`, `getMemoryBaseline()`.
5. **DPR, Bake, WebKit Safety & Disposal Discipline (Gates `C1–C7`, `P1–P2`):**
   - Desktop: `DPR ≤ 2.0`, DRS down to `1.0` above `15.8 ms`. Mobile: `DPR ≤ 1.5`, DRS down to `1.0`.
   - **`EffectComposer` `multisampling: 0`**, `EXT_color_buffer_float` boot check for `HalfFloatType` `opaqueCopyRT`, `n8ao` DRS ladder (`halfRes: true → disabled / baked aoMap`, no `quarterRes` flag).
   - Procedural textures baked via GPU fullscreen shader quads (`< 2 ms` per `1024²`) or Web Worker offscreen canvas (`< 400 ms` total startup).
   - `index.html`: `viewport-fit=cover`, `position: fixed; inset: 0; overflow: hidden;`, `touch-action: none`, `user-select: none`, `-webkit-touch-callout: none`, `overscroll-behavior: none`, `env(safe-area-inset-*)`, `visualViewport` + `80 ms` debounced `orientationchange`.
   - `await renderer.compileAsync(scene, camera)` runs before hiding the loading curtain (Gate `C7`).
   - Strict `dispose()` routine cleans geometries, materials, textures, RTs, `opaqueCopyRT`, and Web Audio nodes on unmount/HMR.
6. **16.67 ms Frame Budget Breakdown (Desktop / Laptop / Mobile Tier):**

| Stage | Desktop (`1024²` PBR, `2048²` sh.) | Integrated Laptop | Mobile Tier (`512²` PBR, `1024²` sh., `PMREM`, `≤ 96 MB` VRAM) |
|---|---|---|---|
| `src/sim/` + float16 pack + input/FSM | `0.85 ms` | `1.40 ms` | `1.50 ms` |
| Shadow Map (`18 m` frustum) | `1.20 ms` (`0.0088 m/tx`) | `1.80 ms` | `1.40 ms` (`0.0176 m/tx`, passes `L6`!) |
| HDR Reflection | `1.50 ms` (planar RT) | `PMREM fallback` | `0.00 ms` (baked HDR `PMREM`) |
| Opaque + `N8AO` (`halfRes`) + `opaqueCopyRT` | `3.80 ms` | `5.20 ms` | `5.10 ms` (auto-off → baked `aoMap` on DRS) |
| Water + Translucent Plumes + Sparks/Shafts | `2.60 ms` | `3.80 ms` | `3.80 ms` (`384` droplets) |
| `Bloom(1.30)` → `AgX+CDL` → `sRGB` → `SMAA/FXAA` + Grain | `1.30 ms` | `1.90 ms` | `2.00 ms` (CA skipped) |
| **Total** | **`~11.25 ms` (32% free)** | **`~14.10 ms`** | **`~13.80 ms` (locked 60 FPS target)** |

---

## 4. Phase 2 Development Swarm Roster & Non-Overlapping File Ownership

Once the user confirms Phase 2, launch these 6 specialized agents with **strictly disjoint file ownership** so parallel edits never collide:

| Swarm Role | Owned Files / Directories | Core Deliverable |
|---|---|---|
| **1. Simulation & Controls Engineer** | `src/sim/*`, `src/controls/*`, `src/__tests__/*` | Frozen `types.ts` (incl. `vacuumTarget`), `128×128` wave PDE + inline float16 packer, Rankine vortex, Rogue Spike detector, 4 enemies, bells, Triad/scoring, `inputManager.ts` (desktop + `500 ms` synth-mouse debounce + `try/catch setPointerCapture`), pure DOM-free **`touchGestures.ts`** FSM, passing Vitest suite (incl. `touchGestures.test.ts` + zero-DOM import guard) |
| **2. Rendering & Post-FX Lead** | `src/rendering/*`, `src/main.ts`, `index.html`, `vite.config.ts`, `package.json`, `tsconfig.json` | Two-layer WebGL2 renderer w/ `HalfFloatType` `opaqueCopyRT`, `multisampling: 0`, planar reflection + `PMREM` mobile tier, responsive Landscape/Portrait aspect-fit camera, `1024²/2048²` shadows, `index.html` touch/safe-area CSS, `Bloom(1.30)` → `AgX+CDL` → `sRGB` → `SMAA/FXAA` + Grain, DRS, `compileAsync`, debug controller interface |
| **3. Procedural PBR & Lighting Artist** | `src/materials/*` | Single-cache tileable noise/Sobel/ORM baker (`< 400 ms`, `1024²` desktop / `512²` mobile tiers), calibrated material library (`C2`/`C5`, slate `0.035–0.055`, radial brass `anisotropyMap`), 4-mood HDR `PMREMGenerator` IBL rigs (`waterMesh.visible = false`) w/ immediate disposal |
| **4. Procedural Geometry & Props Artist** | `src/geometry/*` | Beveled Pantheon basin & 4 alcove layouts w/ block jitter, horological rim hammers/stylus, horseshoe bells (**`y_bell_top ≤ 4.65 m`**), 4 beveled enemy rigs (**`20–35 mm` mobile chamfers & `≥ 0.25 m` matte vermilion collar**), pure-geometry pooled crown-plume & `768`/`384` droplet FX (`uv1` + validated tangents everywhere) |
| **5. Spatial Audio & Diegetic UI Engineer** | `src/audio/*`, `src/ui/*` | Procedural dome reverb, HRTF stereo modal bells (`D2/G2/A2`), iOS first-gesture silent unlock + `audioSession.type = 'playback'`, Android `navigator.vibrate()` haptics + iOS visual pop cues, responsive matte glass HUD, safe-area bronze thumb arcs (`≤ 0.40 α`), `Desktop \| Touch \| All` leaderboards, `debugHooks.ts` |
| **6. QA, Playtest & Visual Auditor** | Read-only code audit + live browser screenshot inspection (`docs/05-qa/visual-audit.md`) | Runs `tsc --noEmit`, `vitest run`, `vite build`, live desktop + mobile emulation playtesting + **all 6 Guide §8.4 Technical Diagnostic Shots + 5 Gameplay Shots + 5 Mobile Audit Shots**, enforces `[BLOCK]` gates before release |

---

## 5. Milestone Execution Sequence

1. **Milestone 0 — Scaffold, Peer-Compat Check & Frozen Contracts:** Initialize `package.json`, `vite.config.ts`, `tsconfig.json`, mobile-hardened `index.html`; run `npm install` peer-dependency sanity check for `n8ao@^1.9` + `three@^0.174+` + `postprocessing@^6.36+`; author & freeze **`src/sim/types.ts`** (incl. `vacuumTarget`). Confirm `npm run build` & `vitest` run cleanly.
2. **Milestone 1 — Pure Sim + Greybox Control Feel Verification (Desktop + Touch, w/ Temp Audio Stub):** Land `src/sim/`, `src/controls/` (incl. `touchGestures.ts`), `src/__tests__/` alongside simple lit greybox meshes + a ~30-line temporary sine/noise bell+splash audio stub. Prioritize Waves 1–8 core loop before optional Precision Studies. **Gate:** 100% passing Vitest suite (CFL, 10k overdrive ticks, Rankine continuity, `0.55×` Rammer stagger, 11 `touchGestures` cases, zero-DOM import guard, determinism hash) AND verify both Desktop (`Q/W/A/S` + `LMB/RMB/SPACE/SHIFT`) and Mobile Touch emulation feel exhilarating.
3. **Milestone 2 — Procedural PBR, Lighting & Full Hero Geometry:** Land `src/materials/` (`1024²`/`512²` tiers) + `src/geometry/` (all 4 moods, horological bronze mechanisms, horseshoe bells `y_top ≤ 4.65 m`, 4 enemies w/ mobile-readable `20–35 mm` chamfers, pooled crown-plumes). **Gate:** Startup bake `< 400 ms`, `C2`/`C5` hygiene check, zero external fetches.
4. **Milestone 3 — Two-Layer Rendering, Optics & Audio/UI Integration:** Land `src/rendering/` (responsive Portrait/Landscape fitter, Mobile GPU Tier, `opaqueCopyRT`) + `src/audio/` (iOS unlock, Android haptics) + `src/ui/` (safe-area bronze arcs, `Desktop | Touch | All` leaderboards, adaptive onboarding). **Gate:** Locked 60 FPS target, clean console zero WebGL errors (`GL_INVALID_OPERATION` free).
5. **Milestone 4 — Mandatory Browser QA & AAA Photorealism Audit (Desktop + Mobile):** Browser subagent captures **6 mandatory Guide §8.4 diagnostic shots** + **5 gameplay shots** + **5 mobile emulation audit shots** (Landscape `844×390`, Portrait `390×844`, Portrait Rec. 709 grayscale, safe-area thumb arcs, touch onboarding). Fix any failed `[BLOCK]` gate or readability flaw, re-capture, and sign off in `docs/05-qa/visual-audit.md`.

---

## 6. Verification & Testing Matrix

- **Type Safety:** `npx tsc --noEmit` (zero errors under `strict: true`).
- **Deterministic Unit Tests:** `npx vitest run` covering wave CFL stability, 10,000-tick Overdrive resonance decay, `SPACE` boundary smoothness, Rankine continuity at `r_core`, `±130 ms / 45 cm` Rogue Spike steepening & `0.55×` Rammer stagger, `I → IV → V` Triad window, **all 11 `touchGestures.ts` multi-touch FSM cases**, zero-DOM import guard, and Daily Seed replay hashes across 60/120/144 Hz feeds.
- **Production Bundle:** `npm run build` verifying zero missing assets and clean chunk sizing.
- **Live Browser Verification (16 Captures Total):**
  - *6 Technical Diagnostic Shots (Guide §8.4):* (1) Hero `3/4` (`32 mm`, `vFOV 35.1°`, `0°` azimuth), (2) Grazing Fresnel `10–20°`, (3) Floor/Prop Contact `0.5–1.0 m`, (4) Shadow-Side Fill (Mood 4 Twilight), (5) High-Luminance Specular/AgX Clip, (6) `N8AO` Debug (`displayMode: 'AO'`).
  - *5 Gameplay Verification Shots:* Peak Rogue Spike + crown-plume, `RMB` Vortex + optical ribbon, Bell Hit-Stop + sparks/dust, Rec. 709 Grayscale contrast pass, Overcast Squall rain/reflection parity (plus `PMREM` fallback toggle).
  - *5 Mobile Emulation Audit Shots (`mobile-controls-spec.md` §7.2):* Landscape `844×390` framing + safe-area arcs, Portrait `390×844` framing (`vFOV 52°`, `d = 33.5 m`), Portrait active swirl/plunge occlusion preview, Touch adaptive onboarding glyphs, and **Portrait `390×844` Rec. 709 Grayscale Buoy Readability Check**.
