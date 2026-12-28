# `ANTINODE` v2 — Definitive Redesigned Concept Specification

> **Status:** Round 2 Council Redesign — **Sole Advancing Concept** (unanimous #1 pick of all 4 Round 1 critics).  
> **Retired Standalone Concepts:** `CANT`, `SHEARLINE`, and `PLUMB` are permanently dropped as standalone games. Their strongest mechanical, material, and audio breakthroughs are synthesized directly into `ANTINODE` v2 (horological-grade bronze mechanisms + binaural modal audio from `SHEARLINE`; true chain-mounted swinging bells, dust plumes, hit-stop, and tension-singing resonance from `PLUMB`).  
> **Platform & Stack:** Standard PC Desktop (mouse + keyboard only; zero Pointer-Lock, zero VR/webcam/mic). Built in Three.js + TypeScript + Vite + custom GLSL + Web Audio API using 100% procedural PBR textures, procedural HDR IBL, parametric beveled geometry, and procedural modal synthesis.

---

## 1. Identity & One-Line Hook

* **Title:** **ANTINODE**
* **Tagline:** *"Meet every wave at its crest."*
* **One-Line Hook:** Conduct a sunlit, mirror-dark Pantheon water basin using an adjacent 2×2 cluster of bronze rim hammers (`Q/W/A/S`) and a mouse-driven submerged brass stylus — colliding moving ripples and alcove ricochets into towering constructive-interference **Rogue Spikes** that hurl heavy armored automata skyward into swinging, sparking bronze cathedral bells.
* **Core Fantasy & Emotional Pitch:** You are not a turret, wizard, or ship captain. You are the **acoustic conductor of a monumental living hydraulic instrument**. Every victory feels like discovering a hidden law of physics in your hands: two glowing rings cross beneath a charging iron rammer, your plunge drops right on the crest, the water *screams* up into a backlit silver crown, and a 200-kg buoy hammers a suspended bronze bell into a chest-rattling **I → IV → V triad mega-detonation**.

---

## 2. The Control Scheme & Ergonomic Engineering

### 2.1 Exact Finger-by-Finger Input Map (Zero Pointer-Lock, Standard Cursor Raycast onto `y = 0`)

| Physical Input | Finger | In-World Mechanism | Action & Feel Behavior |
|---|---|---|---|
| **`Q / W / A / S`** *(toggleable alt: `I / O / K / L` or `U / I / J / K`)* | Left Ring / Middle / Index (natural 2×2 cluster) | **4 Rim-Mounted Bronze Tuning Hammers** (`Q`=NW, `W`=NE, `A`=SW, `S`=SE) | **Hold** to oscillate the hammer continuously (clean concentric wave train); **Release** on the beat to launch a crisp solitary wave packet. Adjacent cardinal chords (`Q+W` North, `A+S` South, `Q+A` West, `W+S` East) and diagonals (`Q+S`, `W+A`) match the 4 screen-space quadrants unambiguously with zero skipped keys. |
| **Mouse Position / Velocity** | Right Hand | **Submerged Brass Tuning Stylus** | Raycasted smoothly onto the `y = 0` basin plane (no Pointer-Lock). Carves subtle low-amplitude Kelvin wakes and capillary shimmer; never blocks camera or fights aim. |
| **`LMB` (Hold → Release)** | Right Index | **Stylus Plunge-Drop (Impulse Ring)** | Hold raises the brass bob out of the water (`holdTime` clamped to **`[0.08, 0.50] s`**), revealing a grounded **warm brass shadow penumbra + optical water-refraction height/footprint ring** (strictly physical/optical diegetic cues — zero flat emissive cyan/neon vector decals). Release plunges it cleanly down! |
| **`RMB` (Hold + Drag/Swirl → Release)** | Right Middle | **Rankine Vortex Stir & Tangential Fling** | Swirling while held spawns a decoupled **analytical Rankine vortex** that captures nearby threats/mines in a foaming swirl. Displays a **curved diegetic surface foam/current ribbon** showing the exact launch vector (`140 ms` smoothed angular velocity; optical water-foam cue, zero neon decal). Release fires the spinning vortex tangentially across the basin! |
| **`SPACE` (Tap)** | Left Thumb | **Localized Vacuum Crater (Phase Inversion)** | Triggers a **strictly localized Gaussian/cosine phase-inversion kernel** (`R_vac = 2.6 m`, smoothly fading to `0` at boundary) centered on the stylus, smoothly inverting **both `hCurr` and `hPrev`** inside the kernel so velocity continuity stays clean. Violently pulls nearby threats inward to collide in mid-basin without nuking standing waves or alcove bank-shots elsewhere! |
| **`SHIFT` (Tap-Latch / Hold)** | Left Pinky *(auto-mirrors to **`Right Shift`** for `I/O/K/L` & `U/I/J/K`)* | **Oil-Film Tension Overdrive** *(earned charge)* | Consumes earned resonance charge (`< 200 ms` tap latches overdrive on/off; `> 200 ms` hold releases on key-up) to deploy a restrained iridescent oil sheen (`0.25–0.42` Fresnel glaze) across the basin, raising wave speed `c` by **`1.8×`** and halving damping so waves whip into razor-fast double-ricochet alcove bank shots! |
| **`1 / 2 / 3`** *(Precision Studies ONLY)* | Left Hand | **Harmonic Mode Presets** | *Disabled/automated during frantic Arcade & Trial combat* (wavelengths automatically tuned to hammer vs. stylus vs. stage geometry). Inside optional **Precision Study** puzzles only: `1` = Tidal Swell, `2` = Standard Harmonic, `3` = Chladni Fine Grid (optional scroll-wheel binding also allowed strictly inside Precision Studies). |

### 2.2 Ergonomics, Timing Windows & Input Safety Guardrails
* **Locked Screen-to-Quadrant Alignment:** Camera azimuth is permanently locked at **`0°` (straight North, facing `-Z`)** so `Q/W/A/S` maps 1:1 to screen NW/NE/SW/SE corners without mental rotation.
* **No Live `Scroll` Fighting in Combat:** Scroll wheel is **decoupled completely from active Arcade/Trial combat** so players never risk losing `LMB`/`RMB` posture or accidentally scrambling wave physics mid-fight. Wavelength profiles are baked automatically into each tool and arena (broader low-frequency momentum from rim hammers, sharper intercept rings from stylus plunges, stage-specific acoustic decay per Pantheon basin).
* **Widened Sweet-Spot & Smooth Nonlinear Peak Magnetism:**
  * Rogue Spike constructive convergence window widened from `18 cm / 60 ms` to **`45 cm` radius / `±130 ms` phase window**.
  * **No all-or-nothing whiffing:** Phase accuracy smoothly scales nonlinear spike steepening (`boost = lerp(0.55, 1.38, smoothstep(0, 1, accuracy))`). Even `0.55×` near-miss spikes still erupt with a dramatic splash and stagger/knockback Rammers; dead-center hits trigger maximum vertical launch speed, golden shimmer crests, and extra triad combo charge!
  * Subtle **peak magnetism** gently biases the emerging antinode peak up to `~18 cm` toward the nearest heavy enemy center strictly inside that `45 cm` detection footprint so skillful reads *feel* magnetic and generous rather than pedantic.
* **Stabilized `RMB` Vortex Fling:** Release direction is computed from a rolling **`140 ms` weighted angular velocity + drag tangent buffer** (never raw 16 ms cursor jitter). While `RMB` is held, a graceful **optical surface foam/current ribbon** etched directly into the swirling water previews the exact outgoing fling vector *before* you release.
* **Hit-Stop Input Preservation:** All keyboard/mouse edge events arriving during `28–42 ms` hit-stop windows are buffered cleanly inside the fixed-step **input queue** and executed immediately on the first post-freeze tick — zero dropped taps.
* **Browser & Laptop Safety Guardrails:**
  * `e.preventDefault()` registered on `contextmenu` (for `RMB`), `Space`, and bound chord keys.
  * OS keyboard auto-repeat suppressed strictly (`if (e.repeat) return;`).
  * Automatic active hammer release, charge reset, and `LMB`/`RMB` latch clearance on `window.blur` and `document.visibilitychange`.
  * Built-in settings toggle switches `Q/W/A/S` to alternate 2×2 clusters (`I/O/K/L`, `U/I/J/K`) — automatically mirroring `SHIFT` overdrive to **`Right Shift`** — to bypass cheap laptop keyboard matrix blocking on 3-key combinations.

---

## 3. Core Gameplay Loop, Wave-Interactive Enemies & Retention

### 3.1 Mode Structure (Zero Fragile-Escort Babysitting in Core Modes)
1. **Arcade Trials (Core Campaign — 8 Escalating Basins across 4 Lighting Moods):** Pure high-octane **offensive wave combat, bell-chain juggles, and multi-kill dome clears**. Protect the massive **central bronze Sanctuary Brazier** (rugged physical anvil ring with 3 lit flame seals — survives casual ripples easily, only cracked by direct heavy Rammer/Mine impacts). Beat escalating timed sluice-waves with Style Rank grading (`C` → `B` → `A` → `S` → `Ω`).
2. **Endless Resonance & Daily Seed Leaderboard:** Deterministic seeded sluice wave director (`Mulberry32` PRNG + shareable replay hash) tracking **Score**, **Peak Style Multiplier (`1×–12×`)**, **Triad Clears**, and **Fastest Boss Phase**. Zero RNG unfairness — every player gets the exact same daily wave sequence!
3. **Precision Studies (Optional Puzzle Collection — 10 Hand-Crafted Chambers):** The **sole home** for fragile blown-glass ampoule herding and `1/2/3` harmonic wavelength switching. Relaxed, contemplative acoustic challenges (e.g., *sink 3 bells in exact chord order using only 2 alcove bank-shots*, or *herd 2 delicate amber oil ampoules across calm Chladni nodal pockets*). Never forces escort frustration onto core combat players!

### 3.2 Four Distinct Wave-Interactive Enemy Archetypes

| Archetype | Silhouette & Material Read (Rec. 709 Compliant) | Wave Physics Behavior | High-Skill Counter / Bell-Juggle Synergy |
|---|---|---|---|
| **1. Armored Rammer** | Heavy dark cast-iron torpedo-buoy with machined steel bevel nose (`2–4 mm` glint), rust shoulders, and matte/satin vermilion enamel collar (`#b83a24`). | High mass & deep draft — plows straight through casual single ripples toward the central sanctuary brazier. | **Constructive Rogue Spike** flips and launches it cleanly skyward straight into a hanging bell, or **bank-shot alcove convergence** snaps it sideways into a second Rammer for a double-kill! |
| **2. Counter-Pinger** | Tall fluted oxidized-bronze tuning sentry topped by a slow-bobbing ivory ceramic dome ring. | Emits periodic **anti-phase cancelling pulses** every `2.6 s` that flatten nearby wave crests. Telegraphs with a deep downward gong dip and receding dark water ring (`0.6 s` lead-in). | Time a **`SPACE` localized vacuum crater** during its recovery dip to yank it off-beat, swirl it out of position with `RMB` vortex, or strike its blind side via a **`SHIFT` double-bounced alcove reflection**! |
| **3. Chain-Mine Cluster** | Three tethered black-iron spiky floating globes joined by drooping catenary bronze chains with weathered brass shackles. | Physically coupled as a 3-body constraint chain — lifting or pushing one violently tugs its siblings along behind it. | High-payoff **floating bola!** Catch one globe in an **`RMB` vortex fling** to whip the entire swinging triple-chain across incoming Rammers, or drop a central Rogue Spike to burst all three into a cascading bronze air-detonation! |
| **4. Tidal Boss Automaton** | Colossal multi-segmented horological astrolabe-dredge (layered beveled brass armor skirts, counter-rotating helical piston oars, central glowing tungsten core). | Enters through the north sluice gate, sweeps rotating **wave-deflecting curved brass shields**, and periodically floods radial tidal surges from its perimeter skirts. | Strip shield cadence by reading open arc gaps, route **concave alcove Rogue Spikes** beneath its exposed stern core, or trigger a **I → IV → V Triad Bell Mega-Detonation** to stun the entire automaton and expose all three core pins simultaneously! |

### 3.3 Bell-Chain Triad Scoring, `SHIFT` Overdrive & Escalating Juice (`PLUMB` + `SHEARLINE` Synthesis)
* **True Chain-Mounted Swinging Bronze Bells (`PLUMB` Synthesis):** Six monumental aged-bronze cathedral bells are staged around a **visible northern/flanking horseshoe (`~210°–260°`)** — ensuring near-side south bells *never* occlude the SW/SE water quadrants — hung on articulated riveted iron yokes and multi-link chains. Each bell runs a crisp **1-DOF damped physical pendulum** (`θ̈ = -(g/L)sin(θ) - bθ̇ + τ_impact`), swinging violently when struck, throwing **sparking clapper embers**, rattling **dust plumes loose through the oculus sun-shafts**, and broadcasting radiating golden wave rings directly back into the water below! Rogue Spike launches include a **subtle upward ballistic aim-cone bias** toward the nearest bell in their departure sector so well-placed spikes reliably reward thrilling airborne bell strikes.
* **Harmonic Chord Progression (`I → IV → V` Triad Mega-Detonation):** Bells are tuned into rich consonant pairs across the horseshoe (e.g., `D2 [I]` → `G2 [IV]` → `A2 [V]`, with octave shimmer bells flanking):
  * Ringing **any bell** drops a concentric wave shockwave, adds `+1` Style Multiplier, briefly lights its strike rim warm amber, and cues the **next chord bell** with a physical **pulsing strike-rim reflection and faint sympathetic sway**!
  * Ringing **`I` → `IV` → `V` within the `6.5 s` resonance window** ignites a **Triad Mega-Detonation**: all 6 bells toll in a sweeping orchestral chord, a towering dome-wide golden standing wave sweeps cleanly across the basin clearing Rammers & Mines, **hits `42 ms` crisp hit-stop** + **`42–60 Hz` sub-bass drop**, and explodes into backlit mist!
* **`SHIFT` Oil-Film Tension Overdrive (Earned Charge Economy):**
  * Single unified **Resonance Ring Gauge** etched diegetically around the central bronze brazier rim (`0 → 100%`).
  * Filled by: Clean Rogue Spike (`+16%`), Dead-Center Peak Hit (`+26%`), Bell Strike (`+20%`), Multi-Kill (`+30%`). Passive slow decay only after `5 s` idle.
  * Tapping (`< 200 ms` latch) or holding `SHIFT` when `≥ 33%` charged unleashes **Oil-Film Overdrive** (draining `25%/sec`, capped at `4.0 s` continuous burst): wave speed boosts **`1.8×`**, damping halves so crisp glassy ricochets bounce cleanly off two consecutive stone alcoves, and an understated **aged-petrol Fresnel iridescence (`0.25–0.42`)** sweeps outward from the rim.
* **Impact Juice & Binaural Audio (`SHEARLINE` + `PLUMB` Synthesis):**
  * **`42 ms` Hit-Stop** on bell-clapper impacts & Triad detonations (`28 ms` on dead-center Rogue Spike launches — zero nauseating camera roll, subtle damped micro-impulse only; **player inputs queued cleanly across hit-stop** so zero presses drop).
  * **Tension-Singing Resonance (`f ∝ √T`):** As two+ high-energy crests converge inside `45 cm`, a subtle glassy bronze harmonic hum sweeps upward in pitch right before peak rupture — teaching timing straight into your nervous system!
  * **Directional Stereo Timbre:** Every rim hammer (`Q/W/A/S`) and perimeter bell carries its own distinct **binaural `StereoPannerNode` placement and modal overtone profile** (NW = warm bronze baritone, NE = bright brass tenor, SW = hollow copper bell, SE = dry iron chime), enabling elite players to *read convergence intersections by ear alone*.

### 3.4 First 30 Seconds (Instant Onboarding Aha Moment)
* **0–6 s:** Elevated `32 mm` ¾ establishing view reveals a breathless, sunlit Pantheon stone basin under an amber oculus shaft. Gently swirling dust motes, shimmering dark-slate tiles, real planar reflections of swinging bronze bells overhead. Sliding your mouse drags the gleaming brass stylus, carving subtle low-amplitude wakes.
* **6–15 s:** One rim hammer (`Q`) pulses subtly warm brass. Holding `Q` swings the riveted NW bronze hammer down into the water with a velvet resonant *BLOOMPH* — a bright silver crescent glides cleanly toward the basin center and bounces off the far alcove wall.
* **15–28 s:** A heavy matte-vermilion **Armored Rammer** splashes through the sluiceway. Both `Q` and `W` glint gently; pressing both fires two crisp arcs curving toward each other right under the Rammer. A **physical golden caustic focus glint** blooms directly on the floor beneath the crossing crests, a tension hum climbs (`f ∝ √T`), and your grounded stylus shadow reticle signals `LMB` release! **CRACK—SPLASH!** A sculpted breaking crown-plume erupts `1.3 m` + `2.8 m` backlit droplet jet, launching the 200-kg iron buoy cleanly into the north-east **Swinging Cathedral Bell!** `42 ms` hit-stop, clapper sparks, loosened dust plumes exploding across the sun-shaft, booming **D2 bronze toll** echoing off wet marble. Zero tutorial paragraphs. Pure electric obsession.

---

## 4. Photorealistic 3D Setting, Visual Hierarchy & Material Craft

### 4.1 Camera Optics & Real Architectural Reflections
* **Hero Framing:** Elevated **`45°` ¾ architectural diorama angle** (allowed range `42°–48°`), **camera azimuth locked at `0°` (straight North, facing `-Z`)**, using a **`32 mm` full-frame equivalent lens on 16:9 (`vFOV = 35.1°`, `hFOV = 58.7°`)** and **`camera.near = 0.1, far = 120`** (`1200:1` depth ratio) — cleanly inside Gate `G2` (`33°–42°` vFOV) with zero fisheye warp on peripheral columns or bells!
* **Half-Res `HalfFloatType` Linear HDR Planar Reflection Pass (`≤ 1.5 ms` GPU Budget):**
  * Clip-plane mirrored reflection camera renders into a **`WebGLRenderTarget` capped at `min(960, cssWidth * 0.5) × min(540, cssHeight * 0.5)`**, **`THREE.HalfFloatType`**, **linear color space, zero tone mapping** (matching the main linear HDR pass!) containing the Pantheon dome ring, fluted travertine columns, bronze rim hammers, swinging chain bells, sky oculus, and glowing braziers.
  * Sampled with wave-slope `(∂h/∂x, ∂h/∂z)` + capillary normal UV distortion **clamped cleanly against underwater edge clipping**, and blended analytically via Schlick Fresnel (`F₀ = 0.02` water, `F₀ = 0.04` oil-film overdrive) over the refracted underwater floor.
  * **Low-Tier Graceful Fallback:** Tier switches cleanly to a **geometry-baked parallax-corrected HDR `PMREM` cubemap** captured once per stage mood inside the actual Pantheon interior + bell geometry — zero black mirror fallback!

### 4.2 Strict Wave-Soup Prevention & Grayscale Figure-Ground Readability Lock
* **Underwater Slate Floor Albedo (AgX-Safe — Zero Black Crush):**
  * Base carved slate tiles: **`0.035–0.055` linear albedo** (`#32363c`–`#3f444b` sRGB) with subtle damp roughness (`0.35–0.58`), bevel mortar seams, and deterministic block-height micro-jitter.
  * Warm ivory/limestone geometric Pantheon inlays (`#bfb7a8` primary rings, `#8e8575` radial compass bars) anchor spatial distances and screen-space quadrant orientation (`Q/W/A/S`) instantaneously — **even in pure Rec. 709 grayscale!**
* **Strict Luminance Budget & Bloom Lock:**
  * Post-processing **Bloom executed in linear HDR *before* AgX**, locked at **`luminanceThreshold = 1.30`** (`luminanceSmoothing = 0.20`, `mipmapBlur: true`, low restrained strength). Ambient rain ripples, cruising stylus wakes, and normal skylight shimmer *never* trip bloom!
  * **Floor caustics strictly anchored inside the sunlit oculus column** and clamped **`< 25%` of active gameplay wave-crest luminance**.
  * **Incandescent white/AgX bloom** is reserved **exclusively** for: (a) constructive interference crests exceeding **`1.6×` base wave amplitude**, (b) imminent Rogue Spike physical convergence glints (`~300 ms` pre-peak), and (c) white-hot clapper sparks on struck cathedral bells.
* **Optical-Only Diegetic Cues — Zero Flat Floating 2D Neon Rings:**
  * Zero flat floating cyan/green neon vector decals or UI rings painted over water!
  * Imminent Rogue Spike convergence is telegraphed **purely physically**: brightening **underwater caustic focus nodes** concentrating underneath crossing crests, tightening **specular sun-glint pinpoints**, and subtle rising warm shimmer on the brass stylus collar.
  * The **`LMB` vertical height ring / predicted impact footprint** and **`RMB` curved current ribbon** render strictly as **optical diegetic cues** (warm brass shadow penumbra, subtle optical water-refraction ripple, and surface foam streaks).
  * Enemy readability relies strictly on crisp value contrast, machined **`1.5–4 mm` metallic bevel specular glints**, rust shoulder patina, and matte/satin **vermilion enamel collars (`#b83a24`)**.
* **Restrained `SHIFT` Oil-Film Iridescence:** Thin-film soap/petrol cosine spectral interference capped cleanly at **`0.25–0.42` Fresnel sheen** — unmistakably slick, tactile, and photorealistic, never candy rainbow neon.

### 4.3 Hybrid Water Surface & Capillary Micro-Detail
* **Base Heightfield:** Authoritative `128×128` CPU heightfield uploaded to GLSL with **bicubic interpolation** to eliminate linear-filtering diamond facets. Maximum smooth base-mesh vertical displacement capped strictly at **`1.25 m`** (soft `tanh`-compressed inside `[-1.25, +1.25] m`, avoiding extreme triangle stretching).
* **Dual-Octave Capillary Micro-Detail:** Two scrolling, cross-directional procedural normal-map octaves combined via **Reoriented Normal Mapping (`blendRNM()`)** over the bicubic wave normals, stabilized against shimmering pixel sparkle via **Kaplanyan-Hill variance-based specular anti-aliasing**.
* **Hybrid Rogue Spike Crown-Plume Mesh + Mie Droplets:** Whenever an antinode crosses the rupture threshold, the base heightfield forms the smooth swelling base (`≤ 1.25 m`) while a **pooled parametric crown-plume / breaking water-sheet mesh** erupts seamlessly from the peak (`+1.6–2.2 m` tapering curling crest w/ alpha-feathered froth + Fresnel transmission tint) surrounded by an **instanced backlit Mie forward-scattered droplet burst** catching golden sun through the oculus!

### 4.4 Horological-Grade Mechanical Craft (`SHEARLINE` Synthesis)
Every hero fixture around the basin upgrades from generic primitives to museum-grade articulated brass/bronze engineering:
* **4 Rim-Mounted Bronze Tuning Hammers:** Chamfered cast-bronze counterweight heads with **soot-darkened strike faces**, **radial lathe-brushed `anisotropyMap` hubs**, riveted iron pivot yokes, exposed **helical steel return springs** (`TubeGeometry`), **greased brass ratchet cams** dotted with transparent **condensation/oil beads** (`clearcoat: 1.0`), and warm micro-tungsten maintenance lanterns casting warm amber rim-light against cool wet stone.
* **Central Brass Tuning Stylus Carriage:** Sleek counterweight plumb-bob suspended from an articulated brass gimbal boom above the basin margin (always grounded optically via soft shadow ring on `y = 0`), etched millimeter depth rings, and subtle bronze patina wear along high-friction sleeves.
* **Swinging Bell Yokes & Chains:** Multi-link wrought-iron chains, chamfered bolted timber headstocks, soot-streaked cast bronze skirts polished bright specifically along the interior clapper strike rim.

### 4.5 Four Distinct Lighting & Weather Moods + Asymmetric Architecture
1. **Morning Oculus *(Trials 1–2)*:** Crisp golden `38°` diagonal morning shaft pouring into cool mist-blue shade, pale ivory glare glints, slow lazy dust motes.
2. **High-Noon Emerald Clarity *(Trials 3–4)*:** High overhead solar disc illuminating deep crystalline Beer-Lambert emerald-slate floor tiles and vivid anchored chromatic caustics; crisp dry marble dust.
3. **Overcast Mist & Squall Rain *(Trials 5–6)*:** Soft silver-blue diffuse overcast dome, low-amplitude background raindrop micro-dimples (strictly `< 8%` crest contrast!), cold slate reflections, warm amber brazier reflections popping fiercely off wet bronze.
4. **Chiaroscuro Twilight & Cobalt Storm Oculus *(Trials 7–8 + Boss)*:** Deep twilight stormlight overhead (`cobalt blue` oculus glow) violently balanced against **flickering cast-iron perimeter fire braziers** throwing crackling orange specular ribbons across rolling dark waves and wet verdigris columns (**brazier water glints clamped `< 1.15` linear** so they enrich warmth without triggering `1.30`-threshold bloom)!
* **Asymmetric Architectural Variety:** No sterile cylinder! Every trial features distinct **carved silhouette alcoves** (concave elliptic bank-shot bays, stepped sunken sluice arches, fallen cracked cornice blocks, mossy water-line tide stains, and deterministic masonry block-rotation/extrusion jitter).

### 4.6 Visual Sign-Off Commitment: Technical Diagnostic Suite + Gameplay Verification Suite
Before declaring visual production complete, build and inspect an automated headless/live Chromium audit preserving **all 6 Mandatory Technical Diagnostic Shots** (`docs/02-research/3d-photorealism-guide.md` §8.4) alongside our gameplay-readability captures:

**Mandatory 6-Shot Technical Diagnostic Suite (Guide §8.4 — Non-Negotiable):**
1. **Hero Establishing `3/4` Shot:** Unaltered `32 mm` lens (`vFOV = 35.1°`, azimuth `0°` facing North `-Z`) confirming floor albedo, planar reflections, asymmetric alcoves, bell horseshoe clearance, and dust-shaft depth.
2. **Grazing Fresnel Roughness Shot (`10–20°`):** Low-angle graze across the water surface, wet slate edge, and bronze rim verifying smooth Fresnel rise, `blendRNM()` capillary detail, and zero specular pixel-crawl.
3. **Floor / Prop Contact Close-Up (`0.5–1.0 m`):** Tight inspection of wet stone plinths, bronze hammer pivot bolts, condensation beads, oil-beaded cams, and waterline meniscus (confirming zero `N8AO` dark halos).
4. **Shadow-Side Fill Check:** Inspecting recessed shadowed alcoves, under-yoke bell interiors, and north columns to verify crisp bounce fill with zero crushed black voids (`≥ 0.035` linear slate).
5. **High-Luminance Emissive / Specular Clip Check:** Worst-case frame with constructive Rogue Spike + clapper sparks + Twilight braziers confirming Bloom triggers *strictly* above `1.30` linear HDR (brazier water glints `< 1.15`) and AgX preserves highlight roll-off without milky blowout.
6. **`N8AO` Debug View (`displayMode: 'AO'`):** Raw AO buffer proving half-res contact occlusion aligns cleanly on opaque stone/bronze geometry and stops cleanly before the transparent water pass.

**Complementary Gameplay Verification Suite:**
1. *Peak Constructive Rogue Spike* (base swell `≤ 1.25 m` + lit translucent crown-plume + Mie droplet burst).
2. *`RMB` Vortex & Optical Ribbon Readability* (swirling foam mask + curved surface current ribbon).
3. *Bell-Clapper Hit-Stop & Dust Plume* (swinging northern bell at peak spark impact + oculus dust).
4. *Rec. 709 Grayscale Figure-Ground Pass* (verifying Rammers, Pinger, Chain-Mines, Boss, inlays & convergence nodes read cleanly without color).
5. *Low-Tier `PMREM` Fallback Side-by-Side* (confirming crisp geometry-baked interior+bell HDR reflection when planar RT is disabled).

---

## 5. Systems Architecture, Physics Rigor & WebGL2 Budgets

### 5.1 Single-Source-of-Truth Authoritative CPU Wave Solver (`128×128`)
**Completely eliminates the Round 1 split `256² GPU / 64² CPU` desync and zero-stall risks.**

* **Grid & Domain:**
  * Single contiguous flat typed arrays inside `WaveField` (`N_grid = 128`, **`16,384` cells**, zero runtime heap allocations / zero GC pressure):
    * `hPrev: Float32Array(16384)`
    * `hCurr: Float32Array(16384)`
    * `hNext: Float32Array(16384)`
    * `mask: Uint8Array(16384)` (`0` = reflective carved stone wall SDF, `1` = open water, `2` = sluice inflow damping zone)
    * `packTex: Uint16Array(16384 * 4)` (software IEEE-754 float16 bit-packer feeding **`RGBA16F` `HalfFloatType` `DataTexture`** with **`generateMipmaps = false`** and **`ClampToEdgeWrapping`**; `~0.20–0.30 ms` pack budget!)
  * World span: `12.0 m × 12.0 m` → **`Δx = 12.0 / 128 = 0.09375 m` (`9.375 cm` cell resolution)**.
  * Typical CPU step cost: **`0.20–0.40 ms/frame`** simulation + **`0.20–0.30 ms/frame`** float16 bit-packing on modern desktop/laptop JS engines (pure tight typed-array arithmetic, cache-resident ~192 KB working set!).
* **Texture Upload Budget:** One **`128×128 RGBA16F` `HalfFloatType` `DataTexture` (`131,072 bytes = 128.0 KiB` exact, `generateMipmaps = false`, `ClampToEdgeWrapping`)** uploaded once per frame via `texSubImage2D` (`< 0.05 ms`!). Channels pack:
  * `R`: Soft-clamped height `h_out` (meters)
  * `G`: Analytic X-slope `∂h/∂x`
  * `B`: Analytic Z-slope `∂h/∂z`
  * `A`: Negative Laplacian curvature `max(0, -∇²h)` (drives **free** caustic focus brightening & peak crest foam directly in GLSL!)
* **Zero `readPixels` Stalls. Zero GPU/CPU Desync.** Every rigid body buoyancy query, enemy tilt impulse, caustic node detection, and Rogue Spike trigger reads the *exact same* `hCurr` array rendered on screen!

### 5.2 Adaptive CFL Substepping & `tanh` Overflow Safety
A fixed **`1/60 s` simulation accumulator** drives the solver while **clamping incoming frame `dt ≤ 0.05 s`** (preventing tab-switch spiral-of-death spikes). To guarantee **unconditional explicit wave stability** (`r = c · (Δt / N_sub) / Δx ≤ 0.50`, comfortably stricter than the theoretical 2D bound `1/√2 ≈ 0.707`) even when `SHIFT` overdrive cranks wave speed upward:

$$\Delta t = \frac{1}{60}\text{ s}, \qquad \Delta x = 0.09375\text{ m}, \qquad N_{\text{sub}} = \max\!\left(2,\; 2\left\lceil\frac{c \cdot \Delta t}{2 \cdot 0.48 \cdot \Delta x}\right\rceil\right)$$

* **Normal Mode (`c = 4.20 m/s`, `6 m` radius transit = `1.43 s`):** `N_sub = 2` (`Δt_sub = 1/120 s`) → **`r = 0.373 ≤ 0.50`**.
* **`SHIFT` Oil-Film Overdrive (`c = 7.56 m/s = 1.8×`, `6 m` radius transit = `0.79 s`):** `N_sub = 4` (`Δt_sub = 1/240 s`) → **`r = 0.336 ≤ 0.50`**.
* **Soft `tanh` Amplitude Compression (Bloom & `HalfFloatType` Protection):**
  $$h_{\text{out}} = H_{\max} \cdot \tanh\!\left(\frac{h_{\text{raw}}}{H_{\max}}\right), \qquad H_{\max} = 1.25\text{ m}$$
  Guarantees finite smooth displacement ceilings even if 4 hammers + 2 explosions + Boss surge overlap simultaneously — impossible to generate `NaN`, `Infinity`, or blown-out white Bloom poisoning!

### 5.3 Decoupled Analytical Rankine Vortex Force Entity (`RMB` Stir)
`RMB` whirlpool physics are **completely decoupled** from the scalar wave PDE (no unstable vorticity hacks inside heightfield equations!):
* Holding/dragging `RMB` instantiates/updates a lightweight `VortexEntity`:
  `{ x, z, vx, vz, rCore: 0.95, gamma, age, maxTTL: 4.5, active }`
* **Tangential & Radial Force Field:**
  $$v_{\theta}(d) = \frac{\Gamma}{2\pi}\begin{cases} d / r_{\text{core}}^2 & d < r_{\text{core}} \\ 1 / d & d \ge r_{\text{core}} \end{cases}$$
  Applied analytically to floating Rammers, Pingers, and Chain-Mines along with soft inward suction toward the eye.
* Releasing `RMB` latches `(vx, vz)` from the **`140 ms` smoothed drag velocity buffer**, launching the vortex across the basin while decaying cleanly (`Γ *= exp(-dt / τ)`).
* Visually drives a GPU **swirling foam/normal mask decal** on the water shader plus injects gentle trailing low-amplitude ripple wakes back into `WaveField`.

### 5.4 Pooled Procedural Rogue Spike Crown Mesh & Strict Two-Layer Linear-HDR Pipeline
* **Zero Base-Mesh Stretching:** Base water vertices deform strictly within `[-1.25, +1.25] m`.
* **Object Pool (`N = 8` zero-GC instances):** When constructive crest detector confirms `h_peak > 1.6 × H_base` inside an active antinode cell, it activates a pooled **animated parametric breaking crown-plume mesh** (radial fluted sheet extruded via custom shader easing from zero height to sharp crest fold + froth fade) paired with an instanced **backlit Mie droplet emitter** (`96` droplets per spike, recycled from global `768`-instance ring buffer).
* **Strict Two-Layer Render Separation & Linear-HDR-Before-AgX Post Pipeline (`pmndrs/postprocessing`, `renderer.toneMapping = THREE.NoToneMapping`):**
  * **Layer A (Opaque + `N8AO`) → Capture Color/Depth → Layer B (Water + Translucent VFX) → Bloom (linear HDR) → AgX → sRGB → SMAA + Optical Polish.**
  1. **Shadow Map Pass:** Single **`2048×2048` directional shadow map** fitted tightly to an **`18 m × 18 m` frustum** → **`0.0088 m/texel`** (`8.8 mm/texel`, zero CSM overhead!).
  2. **Planar Reflection Pass (High/Med Tier):** `WebGLRenderTarget` capped at **`min(960, cssWidth * 0.5) × min(540, cssHeight * 0.5)`**, **`THREE.HalfFloatType`**, **linear HDR, zero tone mapping** (`≤ 1.5 ms`). Skips underwater tiles, particles, and itself. Sampled in Step 5 with clamped wave-slope `(∂h/∂x, ∂h/∂z)` + capillary UV distortion.
  3. **Opaque Scene + Underwater Slate Floor Pass (`RenderPass`, `HalfFloatType`):** Columns, alcoves, submerged marble/slate floor, hammers, swinging bells, enemies.
  4. **`N8AOPostPass` (`halfRes: true, gammaCorrection: false`):** Computed cleanly on opaque geometry **before** capturing underwater color/depth — preventing dark shoreline meniscus halos (`O1`).
  5. **Transparent Water Surface Pass *(POST-`N8AO`)*:** Samples captured opaque underwater color/depth buffer, HDR planar reflection RT (or baked `PMREM` fallback), packed `128×128 RGBA16F` wave `DataTexture` (bicubic upsampled), `blendRNM()` scrolling capillary normals, Beer-Lambert depth absorption, anchored chromatic caustics, and restrained `SHIFT` iridescence (`0.25–0.42`).
  6. **Split Translucent vs. Emissive/Additive VFX:**
     * **6a. Physically Shaded Translucent VFX:** Pooled Rogue Spike crown-plumes & breaking water sheets rendered with a **premultiplied/alpha-blended lit translucent shader** (Fresnel + Mie forward-scatter rim lighting + directional key shadow/sky bounce — **NEVER additive!**), surface foam streaks, and optical `RMB` current ribbon.
     * **6b. Emissive / Additive VFX:** Hot clapper sparks (`emissive > 1.3`), soft oculus volumetric sun-shaft cones (Fresnel + depth-faded), and sunlit backlit dust motes (`Mie pow(..., 4.0)`).
  7. **Post-Processing (`pmndrs/postprocessing` merged `EffectPass`, `renderer.toneMapping = THREE.NoToneMapping`):**
     **`BloomEffect (mipmapBlur: true, luminanceThreshold: 1.30, luminanceSmoothing: 0.20, linear HDR)`** → **`ToneMappingEffect (AGX) + AgX Punchy CDL (power: 1.35, sat: 1.20–1.35)`** → **`sRGB Output`** → **`SMAAEffect` + subtle `ChromaticAberration (≤ 0.0016 radial)` + `Vignette (0.22–0.48)` + monochromatic luminance-weighted `Film Grain (0.015–0.040)`**.

### 5.5 Frame Budget Allocation (Target: 60 FPS = `16.67 ms`, Integrated/Mid-Tier Laptop Safe)

| Subsystem | Budget (ms) | Notes |
|---|---|---|
| CPU `128×128` Wave Solver (`N=2..4`) | `0.35 ms` | Flat `Float32Array`, zero GC |
| Float16 `Uint16Array` Bit-Pack + Upload (`128 KiB`) | `0.30 ms` | `~0.25 ms` pack + `< 0.05 ms` `texSubImage2D` |
| Rigid Body / Vortex / Bell / Enemy Sim | `0.15 ms` | Deterministic fixed-step (`dt ≤ 0.05 s`) |
| `2048²` Directional Shadow Pass | `1.20 ms` | Static dome cached or tight 18 m frustum |
| Half-Res Planar Reflection Pass | `1.50 ms` | Disabled → `PMREM` fallback on Low tier |
| Opaque Scene + `N8AO` | `3.80 ms` | Single draw-call instanced masonry/bolts |
| Water Shader + Caustics + VFX | `2.60 ms` | Bicubic sample + `blendRNM()` + Mie droplets |
| AgX + Bloom (`≥ 1.30`) | `0.90 ms` | Half-res mip chain |
| **Total Expected Frame Time** | **`~10.80 ms`** | **> 35% headroom below 16.67 ms (60 FPS)!** |

### 5.6 Headless Node / Vitest Determinism Architecture
* **`src/sim/`** contains **zero `three` or DOM imports** (`window`, `document`, `AudioContext` strictly isolated in `src/app/`, `src/render/`, and `src/audio/`).
* Pure functional tick signature: `stepSim(state: SimState, input: InputFrame, dt: number): SimEvents[]`.
* All randomness (Daily Seed wave schedules, alcove stone jitter, dust triggers, enemy spawn timing) flows exclusively through an injected deterministic **`Mulberry32` PRNG**.
* Allows automated Vitest suites to verify:
  * **CFL stability invariance** across 10,000+ overdrive ticks with zero `NaN`/`Infinity` and `|h| ≤ 1.25 m`.
  * **Exact constructive spike detection** inside `45 cm / ±130 ms` window.
  * **Rankine vortex capture & tangent launch vector stability**.
  * **Bell-chain `I → IV → V` triad state machine** and Daily Seed replay hash parity!

---

## 6. Round 1 Requirement Traceability Matrix

Every single mandatory requirement from all 4 Round 1 critics is mapped below to its concrete engineered resolution:

| ID | Critic & Verbatim Requirement Summary | Concrete Resolution in `ANTINODE` v2 | Section |
|---|---|---|---|
| **CI-1** | Replace `Q/E/A/D` with true adjacent 2×2 keys (`Q/W/A/S` or configurable 2×2) | `Q/W/A/S` adjacent 2×2 rim hammers matching NW/NE/SW/SE screen-space quadrants unambiguously + toggleable alternate clusters (`I/O/K/L`, `U/I/J/K`). | §2.1, §2.2 |
| **CI-2** | Fix `SPACE` from global `h → -h` to localized vacuum kernel (`2.2–3.0 m`) | Strictly localized Gaussian/cosine phase-inversion kernel (`R_vac = 2.6 m`, smooth taper to zero) centered on stylus — preserves basin-wide standing waves & bank shots. | §2.1 |
| **CI-3** | Eliminate `RMB` tangential release lottery (preview ribbon + `120–160 ms` smoothing) | Live **curved diegetic water-current ribbon** showing exact launch vector prior to release + **`140 ms` smoothed rolling angular velocity buffer**. | §2.1, §2.2, §5.3 |
| **CI-4** | Decouple live scroll-wheel tuning from active combat chords (`1/2/3` in Studies) | Live `Scroll` tuning removed completely from Arcade/Trial combat (auto tool/stage wavelengths). `1/2/3` harmonic mode presets exposed strictly inside optional Precision Studies. | §2.1, §2.2, §3.1 |
| **CI-5** | Snappy `LMB` plunge (shadow reticle, height ring, widened `±110–140 ms` smooth window) | Grounded **water-shadow reticle + vertical height ring** + predicted charge radius; widened **`±130 ms` / `45 cm`** window with smooth nonlinear steepening (`0.55× → 1.38×`). | §2.1, §2.2 |
| **CI-6** | Prevent wave soup & lock bloom `luminanceThreshold ≥ 1.25` | Ambient wakes/rain clamped low amplitude; physical convergence glints only on high-energy crossings; Bloom locked at **`luminanceThreshold = 1.30`** (soft knee `0.20`). | §4.2, §5.4 |
| **GF-1** | Visual hierarchy (matte slate, muted caustics `< 25%`, bloom only `> 1.6×` crests) | Dark slate `0.035–0.055` linear, caustics anchored inside oculus at `< 25%` crest luminance, AgX bloom exclusive to `> 1.6×` crests & `~300 ms` pre-peak glints. | §4.2, §5.4 |
| **GF-2** | Widen sweet-spot (`~45 cm / 140 ms`) + subtle peak magnetism | Exact **`45 cm / ±130 ms`** sweet-spot window with `~18 cm` peak magnetism toward nearest heavy enemy center and dead-center overdrive bonus. | §2.2 |
| **GF-3** | Cut fragile-escort babysitting from core trials (move to optional Precision Studies) | Core Arcade/Endless Trials are purely offensive combos, bell-juggles, and multi-kill dome clears guarding a rugged bronze brazier; fragile ampoules restricted to Precision Studies. | §3.1 |
| **GF-4** | Trim control scheme (remove combat scroll; make `SHIFT` earned charge/burst) | Combat scroll removed; `SHIFT` Oil-Film Tension Overdrive consumes earned Resonance Charge (`≥ 33%` trigger, `25%/s` drain, `4.0 s` max continuous burst). | §2.1, §3.3 |
| **GF-5** | Upgrade enemies to 4 wave-interactive archetypes | Full spec for **Armored Rammer**, **Counter-Pinger**, **Chain-Mine Cluster**, and **Tidal Boss Automaton**. | §3.2 |
| **GF-6** | Swinging bell-chain scoring (`I → IV → V`), `35–50 ms` hit-stop, sub-drop, Daily Seed | 1-DOF chain-mounted swinging bells, **`I → IV → V` Triad Mega-Detonation**, **`42 ms` hit-stop**, `42–60 Hz` sub-drop, sparking clappers, Style `1×–12×`, **Daily Seed Leaderboard**. | §3.1, §3.3 |
| **PA-1** | Half-res planar reflection pass (`≤ 1.5 ms`) or baked HDR `PMREM` fallback | Clip-plane mirrored `min(960,w*0.5)×min(540,h*0.5)` **`HalfFloatType` linear HDR** RT (`≤ 1.5 ms`, clamped slope UV distortion); baked interior+bell HDR `PMREM` fallback on Low tier. | §4.1, §5.4, §5.5 |
| **PA-2** | Dark-slate albedo `≥ 0.035–0.055` linear + ivory inlays + Rec. 709 buoy contrast | Slate `#32363c–#3f444b` sRGB (`0.035–0.055` lin), ivory inlays (`#bfb7a8`, `#8e8575`), buoy `1.5–4 mm` bevel glints + matte vermilion `#b83a24` bands. | §4.2, §4.6 |
| **PA-3** | Hybrid Rogue Spike (`~1.0–1.4 m` base + crown-plume + Mie droplets) + `blendRNM()` AA | Base heightfield soft-clamped `≤ 1.25 m` + pooled **lit translucent** crown-plume sheet (never additive!) + backlit Mie droplet burst + `blendRNM()` + Kaplanyan-Hill AA. | §4.3, §5.4 |
| **PA-4** | Restrain iridescence (`0.25–0.42`), anchor caustics, ban floating 2D neon rings | `SHIFT` Fresnel sheen `0.25–0.42`; caustics locked in oculus; **zero 2D neon rings** (optical brass shadow, refraction ripple & foam cues only). | §2.1, §4.2 |
| **PA-5** | 4 distinct lighting/weather moods + asymmetric alcoves/jitter | **Morning Oculus**, **High-Noon Emerald**, **Overcast Rain/Mist**, **Chiaroscuro Twilight + Braziers** (glints `< 1.15` lin); asymmetric carved alcoves + block jitter. | §4.5 |
| **PA-6** | Horological-grade hero props (`SHEARLINE` synthesis) + 6-Shot Diagnostic Audit | Beveled/riveted bronze hammers, `anisotropyMap`, helical springs, oil beads, soot rims; **all 6 Guide §8.4 Technical Diagnostic Shots** + 5 Gameplay Verification shots. | §4.4, §4.6 |
| **SA-1** | Authoritative CPU `128×128` `Float32Array` solver (`Δx=9.375 cm`, `≤128 KB` upload) | Single flat-array **`128×128` CPU solver** + `Uint16Array` float16 bit-pack (`~0.25 ms`) uploading `128.0 KiB` `RGBA16F` `DataTexture` (`generateMipmaps=false`, `ClampToEdge`). Zero `readPixels`. | §5.1, §5.5 |
| **SA-2** | Adaptive CFL substepping (`r ≤ 0.50`) + `tanh` amplitude compression | Fixed `1/60 s` accumulator (`dt ≤ 0.05 s`), `N_sub` adaptive (`r = 0.373` normal, `r = 0.336` oil-film) + **`H_max · tanh(h / H_max)`** (`1.25 m`). | §5.2 |
| **SA-3** | Decoupled analytical Rankine vortex entity (`RMB`) | Explicit `VortexEntity` (`rCore`, `gamma`, `vx`, `vz`, decay) driving rigid-body swirl + GPU foam decal + minor trailing wakes — zero scalar PDE curl corruption. | §5.3 |
| **SA-4** | Pooled procedural Rogue Spike crown mesh + droplet burst | Zero-GC **`N = 8` pooled parametric crown-plume meshes** (lit translucent Step 6a) + `768`-instance Mie droplet ring buffer — never stretch base plane vertices `3.5 m` straight up. | §5.4 |
| **SA-5** | Reflection/albedo bounds + tight shadows + **post-`N8AO` water pass + linear HDR→AgX** | Single `2048²` shadow (`18 m` → `0.0088 m/texel`), `HalfFloatType` planar reflection, slate `0.035–0.055`, **2-layer water post-`N8AO` (`O1`)**, `Bloom (1.30)` **before** `AgX` → `sRGB` → `SMAA`. | §5.4, §5.5 |
| **SA-6** | Input guardrails (`preventDefault`, `e.repeat`, `blur`, alt chords, Vitest) | `preventDefault()` on `RMB`/`SPACE`, `e.repeat` ignored, `blur`/`visibilitychange` resets, hit-stop input queue, alt 2×2 chord layouts + `Right Shift` mirror, pure DOM-free `src/sim/`. | §2.2, §5.6 |

---

## 7. Ready for Vertical Slice Prototyping

With all 24 mandatory council gates resolved cleanly into one cohesive, zero-contradiction architecture, **`ANTINODE` v2** is ready to move straight into **Milestone 1 (Greybox Core Wave-Feel & Headless Sim Verification)**:
1. `src/sim/waveField.ts` + Vitest CFL/stability/convergence unit tests (`128×128` `Float32Array`, `N_sub` adaptive CFL, `tanh` clamp).
2. `src/sim/vortex.ts` + `src/sim/bellPendulum.ts` + `src/sim/enemies.ts` (Armored Rammer first, then Counter-Pinger, Chain-Mine Cluster, Tidal Boss).
3. Live Three.js vertical slice: dark-slate basin (`0.035–0.055`), `32 mm` ¾ camera (`vFOV 35.1°`), `Q/W/A/S` bronze hammers, `LMB` shadow-reticle plunge, `RMB` Rankine vortex ribbon, `SPACE` `2.6 m` vacuum kernel, pooled crown-plume + Mie droplets, and swinging D2/G2/A2 bronze bells with `42 ms` hit-stop + binaural modal audio.
4. Immediately validate **"Is crossing two crests into a booming swinging bell wildly addictive in 15 seconds?"** before expanding procedural horological bronze detail and the 4 lighting moods!
