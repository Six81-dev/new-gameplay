# Ideation Review — Round 1 Multi-Agent Council Verdicts & Synthesis

> **Status:** Round 1 Complete — **0 / 4 Unconditional Approvals** (Strict Critical Gate Enforced).  
> **Unanimous Council Leader:** **`ANTINODE`** (Ranked **#1 by 4/4 reviewers**).  
> **Eliminated / Dropped from Primary Consideration:** `SHEARLINE` (2× `DENY`), `CANT` (1× `DENY`), `PLUMB` (distant #3/#4 avg).  
> **Next Step:** Advance **`ANTINODE`** into Round 2 deep redesign (`docs/01-ideation/revised-concept.md`), resolving **every single mandatory requirement** below plus incorporating cross-pollinated strengths from `SHEARLINE` and `PLUMB`.

---

## Round 1 Verdict & Ranking Tally

| Concept | `controls-innovator` | `gameplay-fun-director` | `photoreal-art-director` | `systems-architect` | Avg Rank | Council Status |
|---|---|---|---|---|---|---|
| **`ANTINODE`** | **#1** (`MODIFY`) | **#1** (`MODIFY`) | **#1** (`MODIFY`) | **#1** (`MODIFY`) | **1.00** | **ADVANCE → Round 2** |
| **`CANT`** | #2 (`MODIFY`) | #2 (`MODIFY`) | #4 (`DENY`) | #3 (`MODIFY`) | 2.75 | Dropped (1× `DENY`, outdoor scale/fisheye/click-jitter issues) |
| **`SHEARLINE`** | #4 (`DENY`) | #4 (`DENY`) | #2 (`MODIFY`) | #2 (`MODIFY`) | 3.00 | Dropped (2× `DENY`, standalone lockpicking retention & derivative risk) |
| **`PLUMB`** | #3 (`MODIFY`) | #3 (`MODIFY`) | #3 (`MODIFY`) | #4 (`MODIFY`) | 3.25 | Dropped (RSI cranking, hold-4 polarity, 5–8 biome scope, XPBD instability) |

### Cross-Pollination Synthesis Endorsed by Council
1. **From `SHEARLINE` (Art + Audio):** Upgrade `ANTINODE`'s rim hammers, stylus carriage, bell yokes, and Relic ampoules to **horological-grade chamfered brass/bronze mechanisms** (radial brushed `anisotropyMap`, helical springs, oil-beaded cams, warm tungsten vs cool skylight rim contrast) and give every hammer/bell distinct **spatial binaural modal timbre** so players hear convergence timing as vividly as they see it.
2. **From `PLUMB` (Physics + Juice):** Make `ANTINODE`'s suspended bronze cathedral bells **true swinging chain-mounted pendulums** with sparking clapper strikes, loosened oculus dust plumes, `35–50 ms` hit-stop, and **tension-singing resonance audio** (`f ∝ √T`) as constructive spikes approach peak rupture.

---

## Verbatim Checklist of Mandatory Requirements for `ANTINODE v2`

### From `controls-innovator`
1. **Replace `Q/E/A/D` with True Adjacent 2×2 Keys (`Q/W/A/S` or Configurable 2×2):** Stop skipping `W` and `S` and leaving the middle finger dead; ensure West/East and North/South pair chords are effortless and match the 4 screen-space quadrants unambiguously.
2. **Fix `SPACE` from Global `h → -h` to Localized Vacuum Kernel:** Limit phase inversion strictly to a clean radius (e.g., `2.2–3.0 m`) centered on the stylus so players can tactically implode threats without nuking carefully orchestrated standing waves or alcove reflections across the basin.
3. **Eliminate `RMB` Tangential Release Lottery:** Add a live curved **diegetic current-arrow / vortex preview ribbon** showing exact launch vector before releasing `RMB`, plus minor directional stabilization (sampling average angular velocity over `120–160 ms`, not raw 16 ms cursor jitter).
4. **Decouple Scroll-Wheel Tuning from Active Combat Chords:** Allow 1-click/key preset modal snaps (e.g., `1`/`2`/`3` or thumb mouse buttons/tabbed left-hand chord) alongside scroll wheel so players never drop `LMB`/`RMB` just to change wavelength from tidal swell to Chladni grid.
5. **Make `LMB` Plunge Feel Snappy & Readable:** Keep a crisp grounded **water-shadow reticle + vertical height ring** under the lifted stylus, show live predicted charge radius, and widen the constructive Rogue Spike peak window from `60 ms` to **`±110–140 ms`** with smooth nonlinear steepening (bigger/cleaner spike = closer to dead-center phase, never all-or-nothing whiffing).
6. **Prevent Wave Soup & Protect AgX Readability:** Enforce strict damping separation (ambient rain / stylus wakes stay low-amplitude visual shimmer while gameplay hammer/plunge rings pop distinctly in luminance/caustic sharpness), and project **subtle physical convergence glints** wherever two+ high-energy crests are about to intersect. Lock bloom `luminanceThreshold ≥ 1.25` so bright water glints don't turn the Pantheon basin into a milky white sheet.

### From `gameplay-fun-director`
1. **Solve Wave-Soup Readability With Strict Visual Hierarchy:** Low-frequency matte slate floor, muted caustics (`< 25%` wave-crest brightness), pure incandescent white/AgX bloom reserved *exclusively* for constructive interference crests (`> 1.6×` base amplitude) and imminent antinode convergence cues (300 ms before peak).
2. **Widen the Sweet-Spot & Add Subtle Peak Magnetism:** Expand trigger zone/window from `18 cm / 60 ms` to **`~45 cm / 140 ms`** with slight nonlinear spike-steepening toward the nearest heavy threat within that radius. Reward dead-center hits with higher launch speed + golden overdrive shockwaves.
3. **Cut Fragile-Escort Babysitting From Core Trials:** Demote delicate glass ampoule herding strictly to optional Precision Study puzzles. Core survival/arcade trials reward **aggressive offensive combos, bell-chain juggles, and multi-kill dome clears**.
4. **Trim Control Scheme to Core Toy Set:** Remove live `Scroll` wavelength tuning from frantic combat (bind wavelength profiles automatically to hammer vs. stylus vs. Basin stage architecture, OR lock inside Puzzle Studies). Unlock `SHIFT` (oil-film tension boost) cleanly as a high-energy earned charge/reward or streamlined secondary ability.
5. **Upgrade Enemy & Hazard Design:** At least 4 wave-interactive archetypes (*Armored Rammer*, *Counter-Pinger*, *Chain-Mine Cluster*, *Tidal Boss Automaton*).
6. **Build Bell-Chain Scoring & Escalating Audio-Visual Juice:** Physically swinging chained bells, harmonic chord progression (I → IV → V triad mega-detonation), `35–50 ms` hit-stop + directional splash mist + sub-drop, crisp arcade **Score / Style Multiplier / Daily Seed Leaderboard**.

### From `photoreal-art-director`
1. **Real Architectural Water Reflections (§3.5, §7.2):** Half-res **planar reflection pass** (clip-plane mirrored camera rendering columns, bells, oculus ring, hammers) budgeted `≤ 1.5 ms`, OR geometry-baked parallax-corrected HDR cubemap fallback on low tier.
2. **Dark-Slate Albedo Floor & Grayscale Readability Lock (§4.1, §2.2, Gate L5):** Underwater slate albedo strictly **`≥ 0.035–0.055` linear** (`#32363c–#3f444b` sRGB) paired with warm ivory/limestone geometric inlays (`#bfb7a8`, `#8e8575`). Iron buoys pop via crisp machined bevel glints (`1.5–4 mm`), rust shoulders, and matte/satin vermilion enamel bands (`#b83a24`, zero neon).
3. **Hybrid Rogue Spike Geometry + Capillary Micro-Detail (§4.5, §5.4):** Heightfield max smooth displacement `~1.0–1.4 m` + **dedicated animated parametric crown-plume / breaking water-sheet mesh + backlit Mie forward-scattered droplet burst**. Blend dual-direction scrolling capillary normal octaves via `blendRNM()` + Kaplanyan-Hill specular AA.
4. **Restrain Iridescence, Caustics & Ban Arcade Preview Rings (Law 6, §2.2):** Subtle `SHIFT` oil-film iridescence (`0.25–0.42` Fresnel sheen, never rainbow candy). Anchor chromatic caustics inside the sunlit oculus shaft. **No floating 2D neon preview rings** — telegraph imminent Rogue Spikes strictly via *physical wave convergence glint / brightening underwater caustic focus node*.
5. **Hero Architectural Variety & Atmospheric Progression (Law 7, Gate L7):** At least **4 distinct lighting/weather moods** across trials (Morning Oculus, High-Noon Emerald Clarity, Overcast Mist/Rain, Chiaroscuro Twilight w/ Braziers & Cobalt Storm Oculus) + distinct carved silhouette alcoves with deterministic block jitter / zero sterile symmetry.
6. **Elevate Hero Prop Mechanical Craft (SHEARLINE Synthesis):** Beveled, riveted horological-grade bronze hammers, central stylus carriage, escapement valves, and bell yokes (helical springs, greased ratchet cams, condensation beads, soot-darkened strike rims).

### From `systems-architect`
1. **Single-Source-of-Truth Authoritative CPU Wave Solver (`128×128` `Float32Array`):** Eliminate the split `256² GPU / 64² CPU` architecture. One deterministic `128×128` CPU solver (`16,384` cells, **`Δx = 9.375 cm`**, `~0.2–0.4 ms/frame` zero-GC flat typed arrays) uploading height + laplacian/slope packed `DataTexture` (`≤ 128 KB`) once per frame (`< 0.05 ms`). Bicubic upsampling + scrolling capillary normal overlay in shader. Zero GPU/CPU desync, zero `readPixels` stalls!
2. **Adaptive CFL Sub-Stepping & Amplitude Clamp:** Guarantee unconditional stability `r = c·(Δt/N)/Δx ≤ 0.50` automatically by scaling substep count `N` whenever `SHIFT` raises wave speed `c` (e.g., `N = 2` normal, `N = 4` oil-film lock). Soft-clamp wave amplitude with `tanh` compression before shader upload to prevent `HalfFloatType` overflow / Bloom poisoning.
3. **Decouple Vortex Stir (`RMB`) from Scalar Wave Equation:** Implement whirlpool capture & tangential fling as an explicit **analytical Rankine vortex force entity** (swirl radius, angular momentum, travel vector, decay) coupled to floating rigid bodies, visually driving a swirling shader mask + surface foam decal + minor wake injection.
4. **Dedicated Rogue Spike Mesh & Splash FX:** Pooled procedural water-column spike mesh + backlit droplet burst at detected antinode peaks — never stretch base water plane vertices `3.5 m` straight upward.
5. **Reflection & Albedo Bounds + Post-`N8AO` Water Pass:** Half-res planar reflection RT (`≤ 1.5 ms`, disabled/cubemap fallback on low tier). Underwater slate `≥ 0.025–0.055` linear. Render transparent water surface *after* `N8AO` pass to prevent dark meniscus halos (`O1`).
6. **Input Guardrails:** `preventDefault()` on `RMB` `contextmenu` and `SPACE`, `e.repeat` suppression, active hammer release on `blur`/`visibilitychange`, alternate chord option if laptop keyboard blocks 3-key combinations.

---

## Summary of Individual Verdicts

### `controls-innovator` (Full Critique Summary)
- **`CANT` — `VERDICT: MODIFY` (#2):** Derivative of *Source* Surf / *Tribes* / *Tiny Wings*; right-hand click-jitter corrupts steering; scroll/LMB collision; missing pointer-lock anchor; `84°` vFOV violates Guide §6.4.
- **`SHEARLINE` — `VERDICT: DENY` (#4):** Derivative mashup of *Oblivion* lockpicking × *Thief* × *The Room* × *Receiver*; sequential pin-catching betrays the 4-finger pitch; carpal-tunnel `RMB` hold + `2 px/sec` mouse stiction; `SPACE` hold-vs-tap paradox; dead `C` brace key.
- **`ANTINODE` — `VERDICT: MODIFY` (#1 — Control Originality 10/10):** Genuinely revolutionary PC wave-interference conducting with zero camera conflict. Required fixes: `Q/W/A/S` adjacent 2×2 keys, localized `SPACE` vacuum kernel, `RMB` tangent preview + angular velocity smoothing, decouple live scroll wheel, wider `±110–140 ms` `LMB` peak window, wave-soup readability + AgX bloom threshold `≥ 1.25`.
- **`PLUMB` — `VERDICT: MODIFY` (#3):** Wild physical toy, but inverted hold-4-keys polarity breaks fingers and 3KRO keyboards, sustained mouse circles cause RSI/walk-off, `RMB` orbit breaks `Q/W/A/S` memory, `SHIFT` fallback outperforms headline mechanic, `SPACE`/`LMB` doc drift.

### `gameplay-fun-director` (Full Critique Summary)
- **`ANTINODE` — `VERDICT: MODIFY` (#1):** Best 5-second viral clip & laptop/mouse ergonomics. Fix wave-soup, widen sweet-spot (`~45 cm / 140 ms`), cut fragile escort from core trials, trim scroll tuning from combat, add 4 active enemy archetypes, add swinging bell triad combo scoring + `35–50 ms` hit-stop.
- **`CANT` — `VERDICT: MODIFY` (#2):** Highest 5-hour flow-state ceiling, hurt by 7-input cockpit bloat, invisible goniometer, brutal `±45 ms` snap, punitive crash drag, blinding speed glare.
- **`PLUMB` — `VERDICT: MODIFY` (#3):** Funny intro, wrecked by Stage 2 fragile-glass bait-and-switch, wrist-wrecking rotary crank + scroll conflict, 3D cornice depth guesswork, stranded softlocks.
- **`SHEARLINE` — `VERDICT: DENY` (#4):** Classic 10-minute Bethesda minigame trap; zero spectator clips, anti-fun viscosity slowdowns, triple-hold claw cramp.

### `photoreal-art-director` (Full Critique Summary)
- **`ANTINODE` — `VERDICT: MODIFY` (#1 — 9.4/10 WebGL2 Photorealism):** Gold-standard `32–40 mm` framing, `< 1 cm/texel` single-frustum shadows, shallow Beer-Lambert refraction + chromatic caustics. Fix black-water AgX crush (`≥ 0.035–0.055` linear slate), add real planar reflections, hybrid Rogue Spike crown mesh + capillary `blendRNM()`, restrain iridescence/caustics/no neon rings, 4 distinct lighting/weather moods, horological-grade bronze props.
- **`SHEARLINE` — `VERDICT: MODIFY` (#2 — 9.0/10):** Peak macro material density, hurt by nested WebGL2 `transmission` impossibility, "box in a void" risk, `aoRadius` scale mismatch, heavy tilt-shift DoF violation.
- **`PLUMB` — `VERDICT: MODIFY` (#3 — 7.6/10):** 5-biome scope explosion, dark AgX shaft mud, un-occluded stained-glass rays, thin cable Moiré aliasing, vertical shadow stretch.
- **`CANT` — `VERDICT: DENY` (#4 — 5.8/10):** Spline-extruded outdoor corridor syndrome lacking megascans, illegal `84°` vFOV fisheye, missing `0.9 m` grazing reflections, CSM shadow cost, cheap sprite spray walls.

### `systems-architect` (Full Critique Summary)
- **`ANTINODE` — `VERDICT: MODIFY` (#1):** Best 60 FPS WebGL2 budget, zero Pointer-Lock risk, best headless Vitest testability. Fix split `256²/64²` CFL explosion & dispersion desync via unified CPU `128×128` solver + adaptive CFL substepping, decouple Rankine vortex force entity, add pooled Rogue Spike crown mesh, post-`N8AO` water pass, input guardrails.
- **`SHEARLINE` — `VERDICT: MODIFY` (#2):** Nested `transmission` failure, `1:1 m` `normalBias`/`near` break, `2048²` VRAM/bake blowout, 6-vault CAD burden, `480 Hz` vs `60 Hz` coalesced input tunneling.
- **`CANT` — `VERDICT: MODIFY` (#3):** `84°` vFOV `[BLOCK]` violation, dynamic shadow frustum/CSM cost, rival wake GPU-readback contradiction, `LMB+RMB` trackpad & Pointer-Lock fragility.
- **`PLUMB` — `VERDICT: MODIFY` (#4):** `1,000:1` mass-ratio XPBD rubber-band instability, `transmission`+`dispersion`+god-ray meltdown, rotary mouse DPI/polling jitter, 8-site CAD scope.
