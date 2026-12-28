# Game Design Document — **`ANTINODE`**

> **Version:** 1.0 (Derived from unanimously approved `ANTINODE` v2.1)  
> **Status:** Pending 4-Agent Council Ratification & User Confirmation  
> **Tagline:** *"Meet every wave at its crest."*  
> **Platform:** Desktop Web Browser (WebGL2 / Three.js + TypeScript + Web Audio API; zero external downloaded assets)

---

## 1. Core Vision & Design Pillars

`ANTINODE` is a photorealistic 3D real-time physics action game set inside a monumental, open-sky **Pantheon Hydraulic Observatory**. There are no guns, lasers, hitscan attacks, or dash buttons. **Constructive wave interference is your only weapon.**

### Four Non-Negotiable Pillars
1. **Physics *Is* the Control Scheme:** Every enemy launch, bell strike, bank-shot, and combo emerges honestly from a single authoritative damped 2D wave equation coupled with a decoupled analytical Rankine vortex entity.
2. **Instant 5-Second Fantasy, 500-Hour Mastery:** One drop of two bronze rim hammers meeting a brass stylus produces a jaw-dropping erupting **Rogue Spike** that hurls a 200-kg iron buoy straight into a swinging bronze cathedral bell — *BOOOONNNGGG!*
3. **Photorealistic Cinema, Zero Visual Noise:** Every surface obeys [3d-photorealism-guide.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/02-research/3d-photorealism-guide.md) — `AgX + Punchy` tone mapping, linear HDR `HalfFloatType` planar reflections, `N8AO` contact grounding, horological-grade bronze mechanisms, and **zero flat neon arcade HUD decals** cluttering the basin.
4. **Physical Tactility in Sight, Motion & Ear:** Harvests `SHEARLINE`'s horological bronze craft & stereo binaural modal timbre and `PLUMB`'s chain-mounted swinging bells, sparking clappers, dust plumes, `42 ms` hit-stop, and tension-singing resonance (`f ∝ √T`).

---

## 2. Revolutionary Control System Specification

### 2.1 Zero Pointer-Lock Ergonomic Input Architecture
- Cursor position is raycasted continuously onto the water plane `y = 0` (`THREE.Raycaster` / analytic plane intersection). **No Pointer Lock**, zero DPI drift, zero Wayland/macOS quirks, full mouse & laptop-trackpad parity.
- **Camera azimuth is locked strictly at `0°` (facing North `-Z`)** so the left-hand 2×2 key cluster aligns **1:1** with the four visible basin quadrants (`NW`, `NE`, `SW`, `SE`).
- Browser guardrails: `preventDefault()` on `RMB` `contextmenu`, `Space`, and chord keys; ignore `KeyboardEvent.repeat`; clear all active latches on `blur` / `visibilitychange`; **queue & flush** input events arriving during `28–42 ms` hit-stop frames (never drop a player release!).

### 2.2 Exact Input Mapping & Alternate Clusters

| Hand / Input | Action | Physical & Mathematical Behavior |
|---|---|---|
| **Left: `Q / W / A / S`** *(alt presets: `I/O/K/L`, `U/I/J/K`)* | **4 Bronze Rim Hammers** (`NW, NE, SW, SE`) | **Single press** drops a spring-loaded bronze hammer onto its quadrant rim cusp, emitting a coherent circular wave ring with `0.62 s` cooldown per hammer. **Chorded pairs** (`Q+W` North, `A+S` South, `Q+A` West, `W+S` East) synchronize line fronts. **All 4 (`Q+W+A+S`)** fires an implosive radial convergence ring (*Cathedral Ring*). Hold does not auto-repeat. |
| **Right: Mouse Position (`x, z`)** | **Submerged Brass Stylus** | Smoothly damped critically-aligned stylus arm (`τ = 0.035 s`) glides inside the circular basin (`r ≤ 5.65 m`), carving a subtle low-amplitude cosmetic Kelvin wake (`≤ 12%` hammer amplitude so it never creates wave soup). |
| **Right: `LMB` (Hold → Release)** | **Plunge-Weight Charge & Drop** | Pressing `LMB` lifts the stylus vertically out of the water, casting an **optical diegetic footprint** (warm brass shadow penumbra + soft concentric ripple marker on `y = 0`). `holdTime` is clamped to **`[0.08, 0.50] s`**. Releasing slams the stylus down, injecting a phase-locked concentric impulse scaled smoothly by charge: `A_plunge = lerp(0.42, 1.05, normHold)` and footprint `R_plunge = lerp(0.32, 0.68, normHold) m`. |
| **Right: `RMB` (Drag → Release)** | **Analytical Rankine Vortex Stir & Fling** | Holding `RMB` and dragging spawns a **decoupled `VortexEntity`** (`Γ` circulation builds from swirl angular rate, decays gently `τ = 0.80 s`). When path curvature drops during a deliberate straight pull toward a bell/threat, the aim mode **transitions seamlessly from swirl-charge to straight linear vector-aim**, rendering a **curved optical surface foam/current ribbon** showing the exact launch path. Minimum swirl threshold (`Γ_min`) prevents accidental right-clicks from spawning ghost vortices. |
| **Left: `SPACE`** | **Localized Vacuum Crater Slam** | Injects a **strictly localized Gaussian/cosine phase-inversion kernel (`R_vac = 2.6 m`)** centered at the stylus: smoothly inverts **both `hCurr` and `hPrev`** via `f(r) = 1 - 2·w(r)` where `w(r) = 0.5·(1 + cos(π·r/2.6))` for `r ≤ 2.6 m` (zero ring discontinuity at boundary!), pulling surrounding heavy bodies violently inward into an implosion crest (`cooldown 3.2 s`). Preserves distant standing waves and alcove ricochets. |
| **Left: `SHIFT`** *(auto-mirrors to `Right Shift` on `I/O/K/L` & `U/I/J/K`)* | **Oil-Film Tension Overdrive** | Activated once earned **Resonance Charge ≥ 33%** (`4.0 s` max burst at `100%`). **`< 200 ms` tap** toggles Overdrive ON until re-tap or `0%`; **`> 200 ms` hold** runs strictly while held and preserves remaining charge on release. Releases an iridescent bronze oil slick raising wave speed **`c: 4.20 → 7.56 m/s (1.8×)`** and halving damping `γ` for blistering high-energy bell chains. |
| **Study-Only: `1 / 2 / 3`** *(and optional `Scroll`)* | **Harmonic Mode Presets** | **Disabled in Arcade / Endless / Boss Trials** to prevent 1-2-2 grip clashes. Available exclusively inside the optional 10-chamber **Precision Studies** (`1`: *Swell*, `2`: *Harmonic*, `3`: *Chladni*). |

### 2.3 Constructive Interference & Rogue Spike Transfer Functions
- **Wave Equation:** `∂²h/∂t² = c²∇²h − γ∂h/∂t`, `12.0 m` world span across **`128 × 128`** grid (`Δx = 0.09375 m`).
- **Adaptive CFL Stability:** `N_sub = max(2, 2·ceil(c·Δt / (2·0.48·Δx)))`:
  - Normal (`c = 4.20 m/s`, `Δt = 1/60 s`): `N_sub = 2`, **`r = 0.3733 ≤ 0.50`**.
  - Overdrive (`c = 7.56 m/s`): `N_sub = 4`, **`r = 0.3360 ≤ 0.50`**.
- **Output Soft-Clamp & Internal Anti-Hysteresis:** Internal height applies gentle cubic drag above `|h| > 1.8 m` (preventing runaway resonance during halved-damping Overdrive) and uploads shader height compressed via `h_out = 1.25 · tanh(h / 1.25)`.
- **Rogue Spike Detection Window (`45 cm / ±130 ms`):**
  - Triggered whenever local peak amplitude `|h| ≥ H_thresh` (`0.72` base units) **and** negative Laplacian `-∇²h` confirms focal crest curvature (`≥ κ_thresh`), OR when two distinct wave fronts cross within `±130 ms` (`~45 cm` radius).
  - **Smooth Nonlinear Steepening:** `boost = lerp(0.55, 1.38, smoothstep(0, 1, phaseAlignment))`. Even a `0.55×` edge-of-window spike **dramatically splashes and visibly flips/staggers an Armored Rammer** (instructive fun, zero dud whiffs!).
  - **Peak Magnetism (`18 cm`) & Bell Sector Aim-Cone Bias:** Within `45 cm`, the erupting crown-plume centers gently (`≤ 18 cm` pull) toward the nearest heavy enemy center of mass. Upward launches apply subtle ballistic trajectory bias (up to `±10°` toward the nearest overhead bell inside the launch hemisphere) so skillful directional spikes connect consistently into glorious clapper dongs.
- **Analytical Rankine Vortex Force (`VortexEntity`):**
  - Tangential velocity `v_θ(d) = (Γ / 2π) · (d / r_core²)` for `d < r_core`, and `(Γ / 2π) / d` for `d ≥ r_core` (continuous at `d = r_core`, zero singularity at `d = 0`).
  - Minor wake ring injected into the CPU wave field (`≤ 15%` hammer amplitude) + swirling surface foam mask so wave visuals and vortex capture stay unified.

### 2.4 Mobile & Touch Controls (Phone & Tablet — Full Spec in [mobile-controls-spec.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/03-design/mobile-controls-spec.md))
*"Conducting real water on glass"* — zero cluttered virtual D-pads covering the Pantheon basin. Seamless auto-switching on `pointerType` (`touch` ↔ `mouse`/keyboard, with **`500 ms` synthetic `mousemove` debounce** and **`pen = 0 px` exact offset**) feeds the **identical `128×128` CPU simulation** and `InputFrame` contract (extended with optional **`vacuumTarget: { x, z } | null`**):
- **4 Bronze Rim Hammers:** Safe-area peripheral bronze thumb-arc pads (`48–56 px`, slide-chords `≤ 110 ms`, `≤ 0.40 α` dark obsidian glass) + shrunk direct hammer hit zones (`≤ 26–28 px`, masked strictly `r > 5.45 m`, bezel-only/off in Portrait). Single `NW+SE` / `NE+SW` taps stay true 2-hammer diagonal chords; **Cathedral Ring** triggers via Twin-Thumb Bridge, etched Cathedral Seal, or `2×` opposing double-tap (`260 ms`).
- **Stylus Glide & Plunge (`LMB` equiv.):** Direct open-water touch with **proportional fingertip-occlusion offset** (`~11%` projected basin Z-height ≈ `24–32 px` / `1.3–1.6 m` north, presets `0/8/11/15%`, basin-bound `t_south` easing) and identical `holdTime ∈ [0.08, 0.50] s` clamp.
- **Native Swirl → Straight Aim Vortex (`RMB` equiv.):** `|ΣΔθ_signed| ≥ 160°` inside `480 ms` around rolling centroid (`r_swirl ∈ [0.06, 0.30]·D_basin`) → exits smoothly to straight optical ribbon (`κ < 0.020 rad/px` or `≥ 18 px / 100 ms`). Failed swirl (`90°–159°`) aborts to a soft `0.08 s` ripple; un-aimed lock release spawns a `~2.0 s` stationary vortex.
- **Localized `2.6 m` Vacuum Crater (`SPACE` equiv.):** Two-finger inward pinch (both pointers opposing `≥ 35 px/s`, `Δspan ≤ -36 px`, immediately tagged **`PINCH_DRAIN`** to prevent early-lift phantom plunges) **OR** safe-area `[VAC]` Tap Seal (`≥ 20 px` inert dead-zone from slide tracks in Landscape, highlighted equally with pinch in Portrait).
- **Oil-Film Overdrive (`SHIFT` equiv.):** Tap (`< 200 ms` toggle) / hold (`> 200 ms`) / upward flick on safe-area gilded `[OIL]` Reservoir (`≥ 33%`).
- **Adaptive Onboarding, Haptics & Fair Leaderboards:** Touch-detected zero-text ivory-brass (`≤ 0.45 α`) fingertip/swirl/pinch ghosts teaching *Tap crest vs. Hold → Lift*; Android `navigator.vibrate()` haptics + iOS visual pop parity (molten-bronze `50%/100%` collar flares + white-crest vortex snap glint); **split `Desktop | Touch | All` Daily Seed leaderboard tabs**.

---

## 3. Interactive 30-Second First-Time Onboarding

Zero text walls or modal tutorials. The moment the player clicks **Play**, the Morning Oculus chamber opens directly into interactive water:

1. **Seconds 0–6 (Touch the Water):** Stylus gently ripples dark slate water under the mouse; one warm brass prompt glyph sits quietly beside the NW rim hammer: `[Q]`. Pressing `Q` drops the articulated bronze hammer with a deep hydraulic *THOOM* and booming concentric ring sweeping diagonally across the sunlit oculus shaft.
2. **Seconds 6–14 (First Rogue Spike):** As the `Q` wave crest slides toward a stationary **training iron buoy**, a delicate bronze water-shadow reticle pulses at the buoy's flank (`LMB`). Releasing `LMB` right as the crest arrives erupts a **towering 2.8 m Rogue Spike** + backlit droplet burst + **`28 ms` hit-stop**, blasting the buoy skyward straight into a **hanging bronze bell** — ***BOOOONNNGGG!*** sparks fly, dust shakes out of the oculus sunbeam.
3. **Seconds 14–22 (Opposite Pair + Localized Vacuum):** A prompt illuminates `[A] + [S]` then `[SPACE]`, letting the player pinch two buoys inward into a crashing vacuum implosion.
4. **Seconds 22–30 (Live Title Drop → Wave 1):** All 6 horseshoe bells chime a brief resolved D-major chord; the camera settles seamlessly into locked `0°` `35.1°` `vFOV` gameplay framing as the first **Armored Rammer** slides through the northern sluice arch.

---

## 4. Core Gameplay Loop, Enemies, Bells & Progression

### 4.1 Objective & Core Modes
- **Core Objective (Arcade Trials & Endless Resonance):** Defend the rugged 3-seal bronze **Sanctuary Brazier** seated at the southern rim recess by launching incoming aquatic threats into the **6 suspended bronze cathedral bells**, triggering sweeping dome-wide clears and chasing high-multiplier `I → IV → V` Triad Mega-Detonations.
- **No Fragile-Escort Babysitting in Core Modes:** Delicate blown-glass ampoule herding is strictly quarantined inside the optional 10-chamber **Precision Studies** puzzle mode.
- **Three Modes:**
  1. **Sanctuary Trials (8 Hand-Crafted Waves / 4 Lighting Moods):** Escalating combinations culminating in the **Tidal Boss Automaton** inside Chiaroscuro Twilight.
  2. **Endless Resonance & Daily Seed:** Deterministic `Mulberry32` seeded wave pacing + **Daily Seed Leaderboard** (local bests persisted cleanly with deterministic replay hash verification).
  3. **Precision Studies (10 Optional Acoustic Puzzles):** Showcase elliptical wall bank-shots, Chladni standing-wave traps, `1/2/3` harmonic presets, and optional glass-ampoule escort challenges.

### 4.2 Four Wave-Interactive Enemy Archetypes

| Archetype | Physical Mass / Silhouette | Wave Behavior & Counterplay |
|---|---|---|
| **1. Armored Rammer** | `200 kg` cast-iron torpedo hull, `1.5–4 mm` machined chamfers, oxidized rust shoulders, matte/satin vermilion `#b83a24` nose band | Drives steadily along radial lanes toward the Sanctuary Brazier. Single Rogue Spike launches it violently toward overhead bells; **`0.55×` near-miss spikes still stagger & spin it sideways**. |
| **2. Counter-Pinger** | Tripod brass-and-iron bell buoy with spinning escapement cap | Emits telegraphed **anti-phase canceling rings** that flatten incoming single hammer waves. Counter via **localized `SPACE` vacuum implosion**, **elliptical wall bank-shot**, or **dual-chord hammer sandwich**. |
| **3. Chain-Mine Cluster** | 3 iron sphere mines tethered by short slack brass links | Floating hazard drifting inward. Caught inside an **`RMB` Rankine Vortex**, the 3 mines whip together into a **spinning physical bola** — fling straight into a bell or boss to trigger cascading underwater detonation! |
| **4. Tidal Boss Automaton** | Monumental bronze-and-obsidian clockwork lighthouse turret anchored beneath the oculus | Rotates **wave-deflecting bronze shield shutters** and fires slow radial tidal surges. Crack its 3 shutter hinges by ringing the **`I → IV → V` Triad** (or bank-shooting spikes behind its rotating arc), then launch a charged `RMB` Chain-Mine bola into its exposed core. |

### 4.3 Swinging Cathedral Bells & `I → IV → V` Triad Mega-Detonation (`PLUMB` Synthesis)
- **Sightline-Safe Horseshoe Staging:** The **6 suspended bronze cathedral bells** hang around the **northern and flanking `210°–260°` perimeter arc** (zero south-side bells/chains between camera and SW/SE water!).
- **Physical 1-DOF Pendulums:** Each bell hangs on heavy iron chain links, swinging physically when struck (`θ'' = -(g/L)·sin(θ) - b·θ'`), throwing **HDR clapper sparks (`emissive > 1.3`)** and **loosening backlit dust plumes** out of the oculus shafts.
- **Triad Sequence (`D2 [I] → G2 [IV] → A2 [V]`):**
  - Two flanking bells carry each harmonic tone (`I`, `IV`, `V`).
  - **Diegetic Next-Chord Telegraph:** The next target chord bell(s) softly glow with **warm pulsing amber strike-rim lantern reflection + gentle sympathetic pendulum sway** (zero floating HUD arrows).
  - Completing `I → IV → V` within the **`6.5 s` resonance window** triggers a **Triad Mega-Detonation**: `42 ms` hit-stop, sweeping gilded radial shockwave clearing/staggering the entire basin, **+30% Oil-Film Resonance Charge**, and instant `D-major` cathedral resolution!
- **Scoring & Style Rank (`1×–12×`, Grades `C → B → A → S → SS → Ω`):**
  - Rewards aggressive offensive chaining: Rogue Spike Launch (`+150`), Dead-Center Overdrive (`+300`), Bank-Shot Wall Bounce (`+400`), Chain-Mine Bola Bell Hit (`+600`), Triad Mega-Detonation (`+1,500`), Aerial Bell-to-Bell Ricochet (`+900`), Brazier Seal Intact Bonus.

### 4.4 Failure State & Fast Recovery
- Reaching the Sanctuary Brazier consumes 1 of **3 glowing bronze brazier seals** with a dramatic boiling steam burst, loud iron *CLANG*, camera trauma impulse, and `1.5 s` shockwave pushing remaining threats to **`distanceToBrazier ≥ 3.8 m`** (clamped inward toward the northern basin center — never pushing southern enemies back onto the Brazier!).
- Losing all 3 seals triggers a quick `< 0.5 s` restart option with immediate wave summary (Score, Max Style Grade, Best Triad Chain, Daily Seed Hash).

---

## 5. Photorealistic Visual Direction & Material Map

Every choice maps directly to [3d-photorealism-guide.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/02-research/3d-photorealism-guide.md):

### 5.1 Camera Optics, Responsive Aspect-Fit & Framing
- **Desktop (`1280×720+`):** Elevated `45°` pitch, **azimuth locked `0°` facing North `-Z`**, `32 mm` full-frame horizontal match on `16:9` → **`vFOV = 35.11°`**, `d = 21.0 m` (Gate `G2`: `27°–53°`).
- **Phone Landscape (`844×390`):** `vFOV = 38.0°`, `pitch = 45°`, `d = 21.6 m` (generous flanking stone margins for thumb arcs).
- **Phone Portrait (`390×844`):** `vFOV = 52.0°`, `pitch = 48°`, `d = 33.5 m`, `target.z = +1.40 m` (`14.6%` horizontal clearance past outer `6.45 m` hammer yokes; upper-mid basin above lower thumb fan). Paired with **mobile-readable `20–35 mm` stepped buoy bevels** & `≥ 0.25 m` matte vermilion collars for crisp distant readability.
- **Northern Bell Top Ceiling:** **`y_bell_top ≤ 4.7–4.8 m`** (target `≤ 4.65 m`) so swinging bells/yokes never clip Desktop or Landscape top frustum edges.
- **Depth Range:** `camera.near = 0.1 m, far = 120.0 m` (`1200:1`, well inside Guide §5.2 `≤ 4000:1`).
- **Subtle Physical Camera Life:** Critically damped rotational trauma on bell strikes & Triad Mega-Detonations + imperceptible breathing sway (`≤ 0.012 m`, zero motion sickness, zero disruption to cursor/touch raycast precision).

### 5.2 Four Distinct Lighting & Weather Moods (Zero Sterile Symmetry)

| Mood / Trials | Key Light & EV Contrast | Atmosphere & Sky IBL | Architectural Variant |
|---|---|---|---|
| **1. Morning Oculus** *(Waves 1–2)* | `38°` warm golden shaft (`4200 K`), cool sky bounce (`8200 K`), `~4:1` EV | Delicate dust motes across shaft, crisp morning haze | Circular colonnade w/ subtle travertine spalling |
| **2. High-Noon Emerald** *(Waves 3–4)* | High-angle crisp white sun (`5600 K`), vivid shallow turquoise Beer-Lambert absorption | Brighter oculus caustics (`< 25%` crest luma), crystal clarity | Concave **elliptical** focusing alcoves + bronze sluice gates |
| **3. Overcast Squall** *(Waves 5–6)* | Diffused cool slate skylight (`7000 K`), subtle soft shadows, `~2.5:1` EV | Ambient rain dimples strictly **`< 8%` crest contrast**, wet glistening travertine (`r → 0.05`) | Broken roofless ruin arches + fallen cornice blocks |
| **4. Chiaroscuro Twilight** *(Waves 7–8 + Boss)* | Cool cobalt storm oculus (`9500 K`) vs warm `2600 K` perimeter **fire braziers** (`decay = 2`, `~8:1` EV) | Deep shadow troughs **lifted ≥ `0.02–0.06` sRGB** (Gate `L5`), **brazier water glints clamped `< 1.15` linear** (never triggering `1.30` Bloom!) | Sunken outer colonnade piers + lit bronze torch sconces |

### 5.3 Procedural PBR Material Library (`MeshPhysicalMaterial`, Zero External Assets)

All texture sets are generated procedurally on startup via WebGL2 shader/Worker quads (`≤ 1024²` hero / `512²` micro-overlays, **`< 400 ms` total bake**): **Albedo** (`SRGBColorSpace`), **Packed ORM** (`NoColorSpace`, `R=AO, G=Roughness, B=Metalness`, **with `roughness: 1.0, metalness: 1.0` per Gate `C2`**), **`uv1` bound for `aoMap` (Gate `C5`)**, and **Sobel `+Y`-up Normal** maps.

| Surface / Prop | Physical Calibration & Key Shader Features |
|---|---|
| **Submerged Basin Slate** | Linear albedo **`0.035–0.055`** (`#32363c–#3f444b` sRGB, zero AgX crush), `F₀ ≈ 0.004` underwater dielectric Fresnel, matte roughness `0.78–0.92`, macro/meso slab seams. |
| **Ivory / Limestone Compass Inlays** | `#bfb7a8` / `#8e8575` sRGB (below `#e9e9e9` ceiling), subtle worn roughness `0.55–0.80`, concentric wave-scale rings aiding spatial timing. |
| **Basin Water Surface** | Beer-Lambert depth tint + analytical floor refraction + **HDR `HalfFloatType` planar reflection** (`F₀ = 0.02` water / `0.04` oil-film, clamped wave-slope distortion) + **dual-octave scrolling capillary normals (`blendRNM()`)** + **Kaplanyan-Hill specular AA** + restrained **`SHIFT` iridescence (`0.25–0.42` Fresnel sheen)**. |
| **Horological Rim Hammers & Stylus (`SHEARLINE` Synthesis)** | Cast bronze + **radial lathe-brushed `anisotropyMap`** hubs (validated tangents, UV-normal fallback at poles), chamfered `1.5–4 mm` bevels, riveted iron yokes, helical `TubeGeometry` springs, greased cams w/ oil beads (`clearcoat: 1.0`), oxidized verdigris crevices (`1 - AO`). |
| **Swinging Cathedral Bells (`PLUMB` Synthesis)** | Heavy dark aged bronze (`#5a4a34` sRGB) with **soot-darkened skirt cavities** and gleaming **bright-polished bare bronze strike rims** (`r: 0.14–0.22`) catching warm amber chord reflections & clapper spark hits. |
| **Travertine Columns & Walls** | Warm porous limestone with Worley pitting, `10–35 mm` chipped edge bevels, tide-line wetness darkening (`r: 0.85 → 0.05` near water!), deterministic block jitter (zero sterile symmetry, Gate `G4`). |
| **Enemy Iron Buoys** | Dark cast iron (`F₀` metallic), `1.5–4 mm` machined bevel glints, rust shoulders, **matte/satin vermilion enamel bands (`#b83a24`, zero neon)** ensuring effortless Rec. 709 grayscale figure-ground separation. |

### 5.4 Ordered Rendering & Post-Processing Pipeline (Strict Guide §3.7 / §6.2 Order)
`renderer.toneMapping = THREE.NoToneMapping` (Gate `C3`) inside **`pmndrs/postprocessing`**:
1. **Directional Shadow Map Pass:** Single `2048²` `PCFShadowMap` (`18 m` frustum → **`0.0088 m/texel`**, Gate `L6`).
2. **HDR Planar Reflection Pass:** CSS-capped `min(960, cssW*0.5) × min(540, cssH*0.5)`, **`THREE.HalfFloatType`**, linear, **zero tone mapping** (geometry-baked `PMREM` fallback on Low tier).
3. **Layer A — Opaque Scene + Underwater Slate Pass (`HalfFloatType`):** Columns, bells, hammers, buoys, slate inlays → **`N8AOPostPass` (`halfRes: true, gammaCorrection: false`)**. Captures AO-grounded color/depth textures so shoreline water is **never** darkened (Gate `O1`).
4. **Layer B — Water Surface Pass:** Post-`N8AO`, bicubic-upsampled `128×128` wave `RGBA16F` heightfield (`tanh` clamped `≤ 1.25 m`), Beer-Lambert refraction, chromatic caustics anchored inside oculus (`< 25%` crest luma).
5. **Layer C — Split VFX Passes:**
   - **6a. Physically Shaded Translucent VFX:** Pooled Rogue Spike crown-plumes & breaking water sheets (**premultiplied/alpha-blended lit translucent shader** w/ Fresnel + Mie forward-scatter rim + key/sky bounce — **never additive!**), surface foam streaks, and optical `RMB` current ribbon.
   - **6b. Emissive / Additive VFX:** Hot clapper sparks (`emissive > 1.3`), Fresnel/depth-faded volumetric oculus shafts, and sunlit backlit dust motes (`Mie pow(..., 4.0)`).
6. **Merged Linear-HDR → Display `EffectPass`:**
   `BloomEffect (mipmapBlur: true, luminanceThreshold: 1.30, luminanceSmoothing: 0.20, linear HDR)` **→** `ToneMappingEffect (AGX) + AgX Punchy CDL (power: 1.35, sat: 1.20–1.35)` **→** `sRGB Output` **→** `SMAAEffect` **+** `ChromaticAberration (≤ 0.0016 radial)` **+** `Vignette (0.22–0.48)` **+** luminance-weighted monochromatic `Film Grain (0.015–0.040)`.

---

## 6. Diegetic UI, Minimal HUD & Procedural Spatial Audio (`Web Audio API`)

### 6.1 Zero-Clutter Diegetic UI
- **Playfield:** **Zero floating health bars, zero neon rings, zero arrow cones.**
  - `LMB` charge/footprint = warm brass shadow penumbra + subtle optical water-refraction ring.
  - `RMB` vortex aim = curved surface foam/current ribbon.
  - Next `I → IV → V` bell = pulsing warm amber strike-rim reflection + gentle sympathetic sway.
  - `SHIFT` readiness = gilded oil reservoir level glowing warmly on the stylus rim arm.
- **Minimal Corner HUD (Translucent Matte Typographic Glass):** Top-left Score + Style Multiplier (`1×–12×` / Grade glyph) + Triad dots (`I • IV • V`); top-right Wave / Mood / Audio Mute / Key-Preset icon (`Q/W/A/S`); bottom-center ultra-thin Oil-Film Charge hairline & 3 small bronze Seal diamonds.

### 6.2 Procedural Spatial Binaural Foley (`SHEARLINE` & `PLUMB` Synthesis)
100% synthesized via Web Audio API (`StereoPannerNode` / `PannerNode` HRTF + custom algorithmic cathedral impulse-response `ConvolverNode`, zero MP3/WAV fetches):
- **Rim Hammers (`Q/W/A/S`):** Distinct stereo position + pitched bronze modal thump (fundamental + slightly inharmonic overtones) + mechanical ratchet-spring recoil click + splash transient.
- **Pre-Peak Tension Singing (`PLUMB` Synthesis):** Quiet rising metallic/harmonic bow hum (`f ∝ √T`) as converging waves steepen toward Rogue Spike peak — giving elite players an auditory trigger instinct.
- **Rogue Spike Eruption:** Crisp sub-bass hydraulic punch (`42–60 Hz` sine pitch-drop) + bandpass-filtered white-noise crest roar + glistening micro-droplet patter (`highpass` micro-impulses).
- **Swinging Cathedral Bells (`D2 [I]`, `G2 [IV]`, `A2 [V]`):** Authentic multi-partial struck-bell additive synthesis (hum, prime, tierce, quint, nominal partials with decaying beat detune), pitch-modulated slightly by pendulum swing Doppler, metallic clapper *TINK* spark burst, and grand `D-major` cathedral bloom on Triad completion!
- **Stylus & Oil-Film:** Filtered liquid drag hiss scaling with stylus speed; glassy high-Q resonant sweep when toggling `SHIFT` Overdrive.
- **Enemy Cues:** Armored Rammer low-rumble bow wake; Counter-Pinger metallic sonar *ping*; Chain-Mine clinking iron links speeding up during `RMB` spin.
