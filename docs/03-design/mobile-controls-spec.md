# Mobile & Touch Controls Specification — **`ANTINODE`**

> **Version:** 1.1 (Round 1 Council Review Patches Applied)  
> **Companion Specs:** [game-design-document.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/03-design/game-design-document.md) · [architecture-and-swarm-plan.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/04-plans/architecture-and-swarm-plan.md) · [3d-photorealism-guide.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/02-research/3d-photorealism-guide.md)  
> **Platform Target:** Mobile & Tablet Web Browsers (iOS Safari 16+, Android Chrome 110+, WebGL2) at **locked 60 FPS** — 100% parity with Desktop physics, Daily Seed generation, and `AgX + Punchy` photorealism.

---

## 1. Design Philosophy: *"Conducting Real Water on Glass"*

Touching a glass phone screen to steer an acoustic water basin should feel **even more intimate than using a mouse** — not like peering through a museum window crowded with opaque plastic arcade buttons.

### Core Principles
1. **The Water Surface *Is* the Controller:** Players directly drag, charge-plunge, swirl, and pinch the shimmering Pantheon water plane itself. Zero virtual joysticks, zero D-pads, zero neon circular button slabs blocking the basin.
2. **Restrained Diegetic Bronze Hardware:** Peripheral controls (the 4 Rim Hammer thumb arcs, the Oil-Film Reservoir, and the Vacuum Tap Seal) render as **slim hammered-bronze hardware arcs** with **`≤ 0.40` alpha dark obsidian tint, thin brushed-bronze hairline bezel stroke, and `0.55–0.70` idle opacity** (zero pulsing neon rings) tucked cleanly inside `env(safe-area-inset-*)` bezels.
3. **Zero-Config Seamless Auto-Switching (With Debounce & Stylus Exactness):**
   - `inputManager.ts` monitors `PointerEvent.pointerType` continuously.
   - Any `pointerType === 'touch'` switches HUD overlays, onboarding glyphs, proportional finger-occlusion offset, and gesture parsing **immediately** to Touch mode.
   - **`pointerType === 'pen'`** (Apple Pencil / S Pen) uses Touch gesture routing with **`0 px` exact contact offset** (zero occlusion shift!).
   - Ignore **synthetic compatibility `mousemove`** auto-switch events for **`500 ms`** after real touch input so mobile browsers never flicker back to Desktop HUD mid-session.
   - Genuine hardware mouse or keyboard `Q/W/A/S` input switches instantaneously back to Desktop mode.
4. **Identical Core Physics, Fair Split Leaderboards:** Mobile feeds the exact same DOM-free **`InputFrame`** contract (extended with `vacuumTarget: { x: number; z: number } | null`) into the authoritative `128×128` CPU `stepSim(state, input, dt)` simulation. Daily Seed uses the exact same `Mulberry32` PRNG and physics, with **split default Leaderboard tabs (`Desktop` | `Touch` | `All`)**.

---

## 2. Exact Multi-Touch Control Map & Disambiguation State Machine

All multi-touch tracking lives inside a **pure, DOM-free, `Three`-free, `pointerId`-indexed state machine** (`src/controls/touchGestures.ts`). The DOM layer injects **pre-classified hit-zone IDs** and a pure **`screenToWater(sx, sy): { x: number; z: number } | null`** callback, ensuring 100% deterministic headless unit testing under Node/Vitest.

### 2.1 Control Action Mapping (Desktop ↔ Touch Parity)

| Desktop Action | Touch Primary Gesture | Secondary / Accessibility Gesture | Exact Physical & Timing Contract |
|---|---|---|---|
| **4 Bronze Rim Hammers** (`Q/W/A/S`) | **Peripheral Bronze Thumb-Arc Pads** (`48–56 px` generous touch target) in safe-area margins **OR** tight **direct-on-hammer tap** (`≤ 26–28 px` AND strictly masked outside **`r > 5.45 m`**; disabled or bezel-only in Portrait so open water is *never* hijacked!) | **Drag-slide across adjacent pads** *(Slide-Chord!)* smoothly fires `NW+NE`, `SW+SE`, `NW+SW`, or `NE+SE` line fronts within `110 ms` | Identical `0.62 s` cooldown per hammer. All single & adjacent 2-hammer chords work identically. Single simultaneous opposing taps (`NW+SE`, `NE+SW`) fire true **2-hammer diagonal chords** (never hijacked!). |
| **Stylus Glide** (Mouse `(x, z)`) | **Single-finger touch & drag on open water** (`r ≤ 5.65 m`) | — | Smoothly critically-damped stylus (`τ = 0.035 s`) tracks raycasted finger position **plus proportional upward finger-occlusion offset** (see §2.2; **`0 px`** for `pointerType === 'pen'`). |
| **Plunge-Weight Charge & Drop** (`LMB` Hold → Release) | **Hold briefly on water → Lift finger** | Quick tap (`< 80 ms` clamped to `0.08 s`) = instant crisp spike | `holdTime` clamped identically to **`[0.08, 0.50] s`**: `A_plunge = lerp(0.42, 1.05, normHold)`, `R_plunge = lerp(0.32, 0.68, normHold) m`. Raises stylus casting warm brass shadow penumbra + optical water-refraction ring *above* the fingertip. |
| **Rankine Vortex Swirl → Aim → Fling** (`RMB` Drag → Release) | **Circular swirl directly on water** (`|ΣΔθ| ≥ 160°` signed unwrapped inside rolling `480 ms` window) → **straight pull to aim → lift to fling** | Optional setting: **Held Thumb Vortex Modifier** (switches touch mode to hold-modifier + drag for zero-gesture preference) | Swirling charges `Γ` circulation visibly & audibly beneath the eye. Relaxed exit (**`κ < 0.020 rad/px`** OR straight drag **`≥ 18 px` inside `100 ms`**) locks the vortex eye and stretches the **curved optical surface foam/current ribbon** (`140 ms` smoothed vector) straight toward a bell! Lifting inside `VORTEX_SWIRL_CHARGE` with `Γ ≥ Γ_min` spawns a **stationary foaming vortex (`~2.0 s`)**. |
| **Localized `2.6 m` Vacuum Crater** (`SPACE`) | **Two-finger inward pinch directly over target water** (opposing inward velocity on *both* pointers; see §2.5) | Subtle **Diegetic Brass Vacuum Tap Seal** (`44–48 px` diameter inside safe-area margin; prominent equal option in Portrait!) | Injects `R_vac = 2.6 m` cosine kernel `f(r) = 1 - 2·w(r)` inverting **both `hCurr` and `hPrev`** via **`InputFrame.vacuumTarget = { x, z }`** (`null` = stylus position on Desktop). |
| **Oil-Film Tension Overdrive** (`SHIFT`) | **Tap (`< 200 ms` toggle) or upward flick** on the glowing **Gilded Oil Reservoir** once `≥ 33%` charged | Hold `> 200 ms` runs strictly while pressed and preserves remaining charge on lift | Identical `c: 4.20 → 7.56 m/s (1.8×)` overdrive, halved damping, `4.0 s` max burst, `0.25–0.42` aged-petrol Fresnel glaze. |
| **Harmonic Mode Presets** (`1 / 2 / 3` — **Studies ONLY**) | **Minimal 3-notch Bronze Triad Toggle** (*Swell / Harmonic / Chladni*) | Hidden completely during Arcade / Endless / Boss Trials | Appears cleanly along the top-center margin strictly inside the 10 optional Precision Study chambers. |

### 2.2 Basin-Proportional Finger-Occlusion Offset & Tapered Edge Easing
At true foreshortened ground projection (`18.5 px/m` ground Z in `844×390` Landscape; `20.5 px/m` ground Z in `390×844` Portrait), a naive `-56 px` offset would shift the stylus **`2.73–3.02 m` (25% of the entire basin!)** away from the player's finger.

Instead, the occlusion offset scales **proportionally to the projected vertical Z-height of the basin (`H_basin_px`)**:
* **Default Proportional Offset:** **`~11%` of `H_basin_px`** (on 6.1"–6.7" phones: **`~24–32 px` CSS ≈ `1.3–1.6 m` north** — comfortably clearing a thumbpad without disconnecting hand-to-water feel!).
  * User Settings Presets: **`Off (0%)`**, **`Compact (8%)`**, **`Standard (11%)`**, **`High (15%)`**.
  * **`pointerType === 'pen'`** automatically forces **`0%` (`0 px`)** exact contact point.
* **Basin-Relative Southern Easing (Works Identically on Landscape & Portrait!):**
  Compute `y_rel` strictly against the **projected basin bounds `[y_basinNorth, y_basinSouth]`** — *never* raw viewport height `y_norm` (which failed to trigger near the bottom rim in Portrait!):
  $$y_{\text{rel}} = \text{clamp}\!\left(\frac{y_{\text{touch}} - y_{\text{basinNorth}}}{y_{\text{basinSouth}} - y_{\text{basinNorth}}},\; 0,\; 1\right), \qquad t_{\text{south}} = \text{smoothstep}(0.76,\; 1.00,\; y_{\text{rel}})$$
  $$\text{offset}_{\text{eff}} = -f_{\text{occ}} \cdot H_{\text{basin\_px}} \cdot (1 - 0.55 \cdot t_{\text{south}})$$
  *Maximum vertical stylus velocity gain from easing taper is capped **`≤ 1.18×`** — butter-smooth tracking with zero rubber-banding near the southern Sanctuary Brazier.*
* **Inner Boundary Clamp:** Any offset ray landing outside `r = 5.65 m` projects radially back onto `r = 5.65 m` while preserving pointer ownership.

### 2.3 Executing 2-Hammer Chords & the 4-Hammer *Cathedral Ring* Without Hijacking Diagonals
1. **Single & 2-Hammer Chords (Including Clean Diagonals!):**
   - Adjacent line-front chords (`NW+NE`, `SW+SE`, `NW+SW`, `NE+SE`) work via two-thumb simultaneous taps or single-thumb vertical slide-chords (`≤ 110 ms` sync window).
   - **Diagonal 2-hammer chords (`NW+SE`, `NE+SW`) are strictly preserved:** A single simultaneous tap on opposing pads fires *only* that 2-hammer diagonal chord!
2. **4-Hammer *Cathedral Ring* (`Q+W+A+S`):**
   Fired strictly when all 4 hammers are off `0.62 s` cooldown via any of three unambiguous native actions:
   1. **Twin-Thumb Bridge Seam:** Pressing the central vertical bridge zone spanning `NW+SW` on the left **and** `NE+SE` on the right simultaneously (or 4 distinct fingers on tablets).
   2. **Subtle Etched Cathedral Seal:** A restrained small bronze diamond seal between the thumb arcs (optional HUD visibility toggle).
   3. **`2×` Opposing-Pair Double-Tap:** Two opposing-pair taps (`NW+SE` or `NE+SW`) occurring inside **`260 ms`**.

### 2.4 Swirl-vs-Drag Disambiguation, Anti-Bomb Cancel & Exit Hysteresis
| Criterion | Option A: Dedicated Modifier Button + Drag | Option B: Native Swirl Gesture (`|ΣΔθ| ≥ 160°`) → Aim |
|---|---|---|
| **Emotional Magic ("Water on Glass")** | Feels like a port; forces extra held finger | **Unbelievable** — literally stirring real foaming water with one fingertip! |
| **Portrait One-Hand Playability** | Broken (requires 2nd thumb) | **Effortless** — one thumb glides, plunges, swirls, and flings! |
| **Thumb-Pivot Comfort & Precision** | High | **High with updated thresholds:** `160°` signed unwrapped inside `480 ms`, basin-relative `r_swirl`, relaxed `κ < 0.020 rad/px` exit! |
| **Aborted Swirl Safety** | N/A | **Anti-Bomb Rule:** Aborting between `90°–159°` emits at most a **soft `0.08 s` ripple**, never a `0.50 s` accidental blast! |

* **Basin-Relative Swirl Radius:** Scales cleanly across phones, foldables, and 12.9" iPads:
  $$r_{\text{swirl}} \in \left[0.06 \cdot D_{\text{basin\_px}},\;\; 0.30 \cdot D_{\text{basin\_px}}\right]$$
* **Signed Unwrapped `Δθ` Around Rolling `480 ms` Centroid:** Accumulates **signed** angular deltas (`segLen ≥ 5 px` CSS) around the rolling `480 ms` path centroid so clockwise/counter-clockwise circles build cleanly toward **`|ΣΔθ| ≥ 160°`** (`150°–170°` zone), while frantic back-and-forth zig-zags **cancel toward `0°`**!
* **Anti-Bomb Cancel Rule:** If a pointer crossed **`≥ 90°` cumulative signed curvature** without reaching the `160°` swirl lock and then lifts, force-clamp its plunge to a **soft `0.08 s` ripple** (never unleashing an unintended `0.50 s` charge bomb!).
* **Un-Aimed Swirl Release:** Lifting while inside `VORTEX_SWIRL_CHARGE` (with `Γ ≥ Γ_min`) before pulling straight spawns a **stationary foaming vortex (`~2.0 s` TTL)** pulling nearby threats inward right where you stirred!
* **Natural Thumb-Pivot Linear Exit:** Transitions cleanly into **`VORTEX_LINEAR_AIM`** when **`κ < 0.020 rad/px`** OR straight displacement **`≥ 18 px` inside `100 ms`** — reliably catching natural `65–80 px` thumb-pivot arcs straight toward northern bells!
* **Aim-Protection Rule:** Extra open-water `pointerdown` events arriving during an active **`VORTEX_LINEAR_AIM`** are **ignored** until the fling releases, preventing stray palm brushes from ruining lined-up bell shots.

### 2.5 Pinch-Vacuum vs. 2-Hammer Chord & `PINCH_DRAIN` Isolation
1. **Strict `pointerdown` Role Locking:** Pads (`RIM_HAMMER`, `OIL_TRIGGER`, `VACUUM_SEAL`) are hit-tested *first* and permanently excluded from pinch pairing.
2. **Opposing Inward Velocity Gate:** Only when **exactly 2 active open-water pointers** move together with:
   - Initial span `∈ [75 px, 280 px]`,
   - Total span delta **`Δspan ≤ -36 px`** within **`≤ 220 ms`**,
   - Closing velocity **`v_pinch ≤ -140 px/s`**, **AND**
   - **Opposing inward radial velocity on BOTH pointers:** `dot(v_i, mid - p_i) > 0` with speed **`≥ 35 px/s` on each finger** (rejects one stationary thumb + one sliding stylus!).
3. **`PINCH_DRAIN` Protection:** The instant `PINCH_VACUUM` fires (`InputFrame.vacuumTarget = screenToWater(midX, midY)`), **both pointers transition immediately to `PINCH_DRAIN`**. Lifting Finger 0 before Finger 1 **never** emits a phantom plunge, swirl, or second vortex from Finger 1; each drains silently to `IDLE` upon lift.

### 2.6 Multi-Touch State Machine Diagram (`src/controls/touchGestures.ts`)

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> RIM_HAMMER: "pointerdown on pad / outer hammer (>5.45 m, <=28 px)"
    IDLE --> STYLUS_GLIDE_CHARGE: "pointerdown on open water"
    IDLE --> OIL_TRIGGER: "pointerdown on oil reservoir (>=33%)"
    IDLE --> VACUUM_SEAL_PRESS: "pointerdown on vacuum seal"

    RIM_HAMMER --> RIM_HAMMER: "slide adjacent pad (<=110 ms chord)"
    RIM_HAMMER --> IDLE: "pointerup / pointercancel"

    STYLUS_GLIDE_CHARGE --> VORTEX_SWIRL_CHARGE: "480 ms signed |sum(dTheta)| >= 160 deg, r in [0.06,0.30]*D_basin"
    STYLUS_GLIDE_CHARGE --> PINCH_VACUUM: "2 water ptrs opposing inward (>=35 px/s each, dSpan<=-36 px)"
    STYLUS_GLIDE_CHARGE --> IDLE: "pointerup -> fire Plunge (clamped 0.08 s if |sum(dTheta)|>=90 deg)"

    VORTEX_SWIRL_CHARGE --> VORTEX_LINEAR_AIM: "k < 0.020 rad/px OR drag >= 18 px in <=100 ms"
    VORTEX_SWIRL_CHARGE --> PINCH_VACUUM: "2nd water ptr opposing pinch"
    VORTEX_SWIRL_CHARGE --> IDLE: "pointerup -> stationary vortex (~2.0 s) if Gamma>=Gamma_min"

    VORTEX_LINEAR_AIM --> VORTEX_LINEAR_AIM: "ignore extra open-water pointerdown"
    VORTEX_LINEAR_AIM --> IDLE: "pointerup -> fling vortex (140 ms smoothed vector)"

    PINCH_VACUUM --> PINCH_DRAIN: "emit vacuumTarget={x,z} R_vac=2.6 m; tag both ptrs"
    PINCH_DRAIN --> IDLE: "both pointers lifted (zero phantom plunge)"

    OIL_TRIGGER --> IDLE: "pointerup (<200 ms toggle / >200 ms release)"
    VACUUM_SEAL_PRESS --> IDLE: "pointerup -> emit vacuumTarget=stylusPos"

    state "Error / OS Interrupt Cleanup" as CLEANUP
    RIM_HAMMER --> CLEANUP: "pointercancel / lostpointercapture / >=5 ptrs"
    STYLUS_GLIDE_CHARGE --> CLEANUP: "pointercancel / lostpointercapture / >=5 ptrs"
    VORTEX_SWIRL_CHARGE --> CLEANUP: "pointercancel / lostpointercapture / >=5 ptrs"
    VORTEX_LINEAR_AIM --> CLEANUP: "pointercancel / lostpointercapture / >=5 ptrs"
    PINCH_VACUUM --> CLEANUP: "pointercancel / visibilitychange"
    PINCH_DRAIN --> CLEANUP: "pointercancel / visibilitychange"
    CLEANUP --> IDLE: "flush pointerId map, zero pending charges"
```

### 2.7 DOM Capture & Interrupt Hardening
* **`try/catch` Around `setPointerCapture`:** Safari/WebKit occasionally throws `InvalidStateError` when capturing synthetic or rapidly cancelled pointers; wrap `canvas.setPointerCapture(e.pointerId)` cleanly inside `try { ... } catch {}`.
* **5-Finger OS Gesture Storm (`iOS App Switcher / Control Center`):** On `pointercancel`, `lostpointercapture`, or `activePointers.size >= 5`, flush pending charges/latches cleanly to `IDLE` without corrupting live waves.
* **Hit-Stop Queue Preservation:** Touch `pointerup` plunges, vortex flings, and rim hammer taps arriving during `28–42 ms` hit-stop freeze frames queue cleanly into the fixed-step buffer and execute on the exact first post-freeze tick!

---

## 3. Orientation, Grip Ergonomics & Responsive Camera Framing

Baseline phone dimensions: **6.1"–6.7" smartphones** (`844×390` CSS Landscape, `390×844` CSS Portrait).  
In **all orientations**, camera **azimuth stays locked at `0°` (facing North `-Z`)**, **`vFOV` stays strictly inside Photorealism Gate `G2` (`27°–53°`)**, and the directional shadow frustum stays anchored independently at **`18 m × 18 m`** centered at `(0, 0, 0)`.

### 3.1 Verified Camera Framing Math & Bell Ceiling

| Profile | CSS Aspect `a` | `vFOV` (Gate `G2` ✓) | `hFOV` | Pitch | Look Target `(x, y, z)` | Distance `d` | Visible Span & Clearance |
|---|---|---|---|---|---|---|---|
| **Desktop (`1280×720`)** | `1.778` | **`35.11°`** (`32 mm`) | `58.7°` | `45°` | `(0, 0.4, -0.35)` | `21.0 m` | `23.6 m` W × `13.3 m` H (full basin + horseshoe bells) |
| **Phone Landscape (`844×390`)** *(Recommended)* | `2.164` | **`38.0°`** | `73.4°` | `45°` | `(0, 0.4, -0.35)` | **`21.6 m`** | **`32.2 m` W × `14.9 m` H** — **`~9.5 m` colonnade margin each side** for thumb arcs & inward `[OIL]`/`[VAC]`! |
| **Phone Portrait (`390×844`)** *(Auto-Fit)* | `0.462` | **`52.0°`** (`< 53°` ✓) | `25.4°` | `48°` | `(0, 0.4, +1.40)` | **`33.5 m`** | **`15.10 m` W × `32.68 m` H** — clears outer `6.45 m` hammer yokes past side bezels w/ **`14.6%` total margin**! |

* **Northern Bell Top-Frustum Ceiling:** At Desktop `35.11°` / `45°` pitch, the upper frustum plane intersects the northern bell horseshoe (`z ≈ -5.8 m`) at **`y_max ≈ 4.71 m`**. All 6 swinging bells, headstocks, and mounting yokes are strictly constrained to **`y_bell_top ≤ 4.7–4.8 m`** (target `≤ 4.65 m` clearance margin) so zero bells clip the top frame edge in Desktop or Landscape!
* **Portrait Distant-Buoy Readability Craft:** At `d = 33.5 m` on `390×844`, `1.0–1.3 m` buoys occupy `~25–33 px` CSS. Enforce **stepped `20–35 mm` chamfered bevel shoulders**, **`≥ 0.25 m` matte/satin vermilion enamel collar bands (`#b83a24`)**, and boosted grazing rim-fill so every silhouette pops effortlessly in Rec. 709 grayscale!
* **Depth Precision Check:** `camera.near = 0.1 m, far = 120.0 m` (`1200:1`, well inside Guide §5.2 `≤ 4000:1`).

### 3.2 Safe-Area Inset & Dead-Zone Layout Blueprint

```text
LANDSCAPE (844 × 390 CSS — Two-Thumb Recommended)
┌────────────────────────────────────────────────────────────────────────────┐
│ [24px]   Score / Style / Triad • • •         Wave / Mood / Audio    [24px] │
│ ┌────┐                                                              ┌────┐ │
│ │ NW │           ◯ Northern Horseshoe Bells (y <= 4.7 m)            │ NE │ │
│ │    │                  ┌───────────────────┐                       │    │ │
│ │ SW │   (Slide-Chord)  │   12m Water Basin │   (Slide-Chord)       │ SE │ │
│ └────┘  ╔═20px═╗        │  Stylus / Swirl / │        ╔═20px═╗       └────┘ │
│         ║[OIL] ║        │   Pinch-Vacuum    │        ║[VAC] ║              │
│         ╚══════╝        └───────[🔥]────────┘        ╚══════╝              │
│            ↑ ≥ 28 px above bottom Home-Indicator Buffer ↑                  │
└────────────────────────────────────────────────────────────────────────────┘

PORTRAIT (390 × 844 CSS — One-Hand / Two-Thumb Auto-Fit)
┌───────────────────────────────────┐
│   ← 59 px Top Dynamic Island →    │
│  Score/Triad      Wave/Mood/Mute  │
│                                   │
│    ◯ Horseshoe Bells (y <= 4.7 m) │
│      ┌─────────────────────┐      │
│      │   12m Water Basin   │      │  ← Upper-mid 58%:
│      │  Direct Touch Zone  │      │    Unobstructed Play!
│      └─────────[🔥]────────┘      │
│                                   │
│   ┌────┐                 ┌────┐   │
│   │ NW │      [OIL]      │ NE │   │  ← Lower 28%:
│   └────┘                 └────┘   │    Natural Thumb Fan
│     ┌────┐    [VAC]    ┌────┐     │    (Obsidian ≤0.40 α,
│     │ SW │             │ SE │     │     hairline bronze)
│     └────┘             └────┘     │
│  ← 34 px Home-Indicator Buffer →  │
└───────────────────────────────────┘
```

* **Landscape `[OIL]` & `[VAC]` Spacing:** Positioned slightly **inward** onto flanking stone margins, **`≥ 28 px` above the bottom Home bar**, with a strict **`≥ 20 px` inert dead-zone** separating them from `NW/SW` and `NE/SE` slide-chord tracks so frantic thumb slides never misfire Overdrive or Vacuum!
* **Edge-Swipe Buffers:** Every interactive control respects `Math.max(24, env(safe-area-inset-*))` on Left, Right, and Bottom edges.
* **Subtle Bronze Hardware Weight:** `≤ 0.40` alpha dark obsidian fill, thin brushed-bronze hairline bezel stroke, idle opacity `0.55–0.70`, zero pulsing neon rings.

---

## 4. Adaptive 30-Second Touch Onboarding & Haptic Choreography

### 4.1 Zero-Text Dynamic Touch Onboarding (`src/controls/onboarding.ts`)
When `pointerType === 'touch'` is detected, desktop key glyphs swap instantaneously to **matte ivory-brass fingertip traces (`≤ 0.45` opacity)**:
1. **Seconds 0–6 (Touch the Water):** Warm ivory-brass ripple pulses over the NW thumb pad & bronze hammer. Tapping drops the hammer — booming ring rolls across morning slate!
2. **Seconds 6–14 (Tap vs. Hold Plunge):** Visually distinguishes **`Tap crest = instant quick spike`** (fast fingertip bounce above training buoy flank) versus **`Hold → Lift = heavy blast`** (expanding warm brass penumbra lifting above the finger before dropping a towering **`2.8 m` Rogue Spike** into a **swinging bronze bell** — *BOOOONNNGGG!*).
3. **Seconds 14–22 (Swirl-Fling + Vacuum):** Animated circular foam trace curves around a buoy cluster and straightens toward a bell. Next step highlights **`[VAC]` Tap Seal equally with inward two-finger pinch in Portrait** (and inward pinch primary + `[VAC]` hint in Landscape).
4. **Seconds 22–30 (Seamless Drop → Wave 1):** All 6 horseshoe bells chime a resolved D-major chord; matte onboarding traces fade silently as Wave 1 opens.

### 4.2 Haptic Choreography & Zero-Vibration Visual Pop Cues (iOS Parity)
Every event carries crisp Android haptics **AND** unmistakable **above-finger visual pop cues** so iOS Safari (which lacks `navigator.vibrate`) feels equally tactile:

| Gameplay Event | Android `navigator.vibrate(ms)` | Above-Finger Visual Pop & Audio Cue (iOS & Mute Parity) |
|---|---|---|
| **Rim Hammer Drop** (`NW/NE/SW/SE`) | `[14]` | `4 px` bronze pad depress + sub-transient click |
| **Plunge Charge Milestones (`50%`, `100%`)** | `[6]` | **Molten-bronze collar ring flare** directly above fingertip + faint brass detent tick |
| **Swirl Lock-On (`≥ 160°`)** | `[10, 18, 12]` | Crisp **white-crest vortex-eye snap glint** + rising resonant swirl hum |
| **Rogue Spike Eruption** (`28 ms` hit-stop) | `[28, 16, 40]` | `28 ms` hit-stop + directional splash mist + sub-drop |
| **Bell Clapper Strike** (`42 ms` hit-stop) | `[35, 22, 18]` | `42 ms` hit-stop + clapper sparks + bell strike-rim gleam |
| **`I → IV → V` Triad Mega-Detonation** | `[50, 28, 35, 28, 90]` | Full dome D-major shimmer + `60 Hz` bass drop |
| **Localized Vacuum Implosion** | `[22, 14, 30]` | Darkened water dimple snap + hollow suction whoosh |
| **Sanctuary Brazier Seal Lost** | `[80, 40, 80]` | Boiling steam burst + damped micro-trauma impulse |

---

## 5. Mobile Browser Hardening & First-Gesture Audio Unlock

1. **Mandatory Viewport & Pinned Root CSS (`index.html` & app shell):**
   ```html
   <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
   ```
   ```css
   html, body, #app, canvas {
     position: fixed;
     inset: 0;
     overflow: hidden;
     width: 100%;
     height: 100%;
     touch-action: none;
     user-select: none;
     -webkit-user-select: none;
     -webkit-touch-callout: none;
     overscroll-behavior: none;
     padding: 0;
     margin: 0;
     background: #14171c;
   }
   ```
2. **Dynamic Viewport & Orientation Resilience:**
   - Subscribe to **`window.visualViewport?.addEventListener('resize', ...)`** and **`orientationchange`** (debounced `80 ms` after rotation settle on iOS Safari) to re-read `env(safe-area-inset-*)` via a zero-layout sentinel `div`, resize WebGL buffers, recompute Landscape/Portrait `vFOV` & `d`, and flush active `pointerId` states cleanly without dropping simulation waves.
3. **First-Gesture Web Audio Unlock (`soundEngine.ts`):**
   - Set `navigator.audioSession.type = 'playback'` where supported (**iOS 17+**) so the physical silent switch doesn't mute cathedral bells unexpectedly (wrapped in feature-check `if ('audioSession' in navigator)`).
   - On the first `pointerdown` / `touchend`, execute `audioCtx.resume()` + play a **1-sample silent buffer** to unlock iOS Safari audio output cleanly. Auto-resume from Safari `interrupted` state on next touch.
4. **Background / Lock Auto-Pause:**
   - On `document.visibilitychange` (`hidden`) or `pagehide`, pause the accumulator, flush all touch pointers cleanly, fade Web Audio master gain smoothly (`40 ms`), and show a clean non-blocking frosted *"Tap to Resume"* veil on return.

---

## 6. Dedicated Mobile GPU Tier (Locked 60 FPS, Full Photorealism Intact)

Mobile keeps **100% of `ANTINODE`'s signature aesthetic**: **`AgX + Punchy CDL`**, calibrated dark-slate **`0.035–0.055` linear (`F₀ ≈ 0.004`)**, chamfered horological bronze (`anisotropyMap` hubs), **`128×128` authoritative CPU wave PDE**, **two-layer post-`N8AO` water**, and **linear HDR `Bloom (luminanceThreshold: 1.30)`**.

### 6.1 Tier Matrix — Desktop vs. Integrated Laptop vs. Mobile

| Parameter | Desktop (High) | Laptop (Balanced) | Mobile (Dedicated Tier) |
|---|---|---|---|
| **Max DPR** | `min(dpr, 2.0)` | `min(dpr, 1.5)` | **`min(dpr, 1.5)`** *(DRS → `1.25` → `1.0` if `> 15.8 ms`)* |
| **Water Reflection Source** | Half-res `HalfFloatType` Planar RT (`≤ 960×540`) | Planar RT or `PMREM` fallback | **Geometry-baked linear HDR `PMREM`** *(zero planar RT! **`waterMesh.visible = false` during bake**, `.dispose()` on mood swap!)* |
| **Render Target & Composer Safety** | `HalfFloatType`, `opaqueCopyRT` | `HalfFloatType`, `opaqueCopyRT` | **`THREE.HalfFloatType` `opaqueCopyRT`** *(boot-checked w/ `EXT_color_buffer_float`)*; **`EffectComposer` `multisampling: 0`** *(avoids iOS WebKit `blitFramebuffer` depth rejection!)* |
| **Directional Shadow Map** | `2048²` (`0.0088 m/texel`) | `2048²` (`0.0088 m/texel`) | **`1024²` (`18 m / 1024 = 0.0176 m/texel`, passes Gate `L6 ≤ 0.025`!)** |
| **Procedural PBR Textures** | `1024²` hero / `512²` micro (`≤ 220 MB` VRAM) | `1024²` / `512²` | **`512²` max (`≤ 96 MB` VRAM, `< 200 ms` bake!)** |
| **`N8AO` Contact Occlusion (`n8ao@^1.9`)** | `configuration.halfRes: true` | `configuration.halfRes: true` | **`configuration.halfRes: true` → disabled / baked `aoMap`** directly under DRS *(zero invalid `quarterRes` API flag; prevents `97 px` AO smears on `25–33 px` Portrait buoys!)* |
| **Authoritative Wave Solver** | `128×128` CPU (`Float32Array`) | `128×128` CPU | **`128×128` CPU (identical Daily Seed determinism!)** |
| **Explicit Post-Processing Order** | `Bloom(1.30)` → `AgX+CDL` → `sRGB` → `SMAA` + `CA` + `Vignette` + `Grain` | Same | **`Bloom(1.30, linear HDR)` → `AgX + Punchy CDL` → `sRGB Output` → `FXAA/SMAA` + `Vignette` + luminance-weighted `Film Grain`** *(CA skipped on Mobile)* |
| **Peak Droplet Ring Buffer** | `768` Mie instances | `512` instances | **`384` instances** (`48`/spike) |

### 6.2 Mobile `16.67 ms` Frame Budget Allocation

| Mobile Pipeline Stage | Target Budget (ms) | Notes |
|---|---|---|
| `src/sim/` (`128×128` PDE + `packTex` + touch FSM) | `1.15 ms` | Modern ARM Cortex-X / Apple A15+ cores |
| Shadow Map (`1024²`, `18 m` frustum) | `1.40 ms` | Static architecture cached when bells idle |
| Opaque Pantheon + `N8AO` (`halfRes` or baked AO) + `opaqueCopyRT` | `4.20 ms` | `multisampling: 0`, `HalfFloatType` |
| Water Shader (`PMREM` + `blendRNM()` + Caustics) | `3.60 ms` | Zero planar RT; bicubic → bilinear under DRS |
| Translucent Crown-Plumes + `384` Droplets + Sparks | `1.80 ms` | Strict 6a/6b split intact |
| Linear `Bloom(1.30)` → `AgX+CDL` → `sRGB` → `FXAA/SMAA` + `Grain` | `1.65 ms` | Merged single `EffectPass` |
| **Total Expected Mobile Frame Time** | **`~13.80 ms`** | **~17% headroom below `16.67 ms` (locked 60 FPS)!** |

*DRS Ladder:* If trailing 120-frame average exceeds `15.8 ms`, step gracefully: (1) DPR `1.5 → 1.25 → 1.0`, (2) `N8AO` `halfRes: true → disabled (baked aoMap)`, (3) water filter `bicubic → bilinear` — **never** compromising `AgX`, dark slate calibration, or linear HDR `Bloom (1.30)`.

---

## 7. Automated Testing & Mobile QA Matrix

### 7.1 Headless Vitest Unit Test Suite (`src/__tests__/touchGestures.test.ts`)
Pure TypeScript test harness injecting synthetic `TouchPointerSample` streams, pre-classified hit-zone IDs, and deterministic `screenToWater(sx, sy)`:
1. **Pinch vs. 2-Hammer Chord Isolation:** Two simultaneous pad taps (`NW`, `NE`) fire chord bits and **never** emit `PINCH_VACUUM`. Two open-water pointers moving inward cleanly (`≥ 35 px/s` opposing each, `Δspan ≤ -36 px` in `≤ 220 ms`) emit `InputFrame.vacuumTarget = midpoint`.
2. **Opposing-Velocity Pinch Rejection:** One stationary open-water thumb (`v = 0`) + one sliding stylus (`v = -180 px/s`) sweeping inward is **rejected** (never misfires Vacuum!).
3. **`PINCH_DRAIN` Early-Lift Safety:** Lifting Finger 0 while Finger 1 stays down on water drains Finger 1 silently — **zero phantom plunge or ghost vortex**.
4. **Signed Zig-Zag Rejection & Swirl Lock:** Frantic back-and-forth horizontal scrubbing cancels signed `Δθ` and **never** locks swirl; genuine `160°` signed circle inside `480 ms` with `r ∈ [0.06, 0.30]·D_basin` cleanly locks `VORTEX_SWIRL_CHARGE`.
5. **`70 px` Thumb-Pivot Linear Exit:** Straightening out of a `70 px` thumb-pivot swirl (`κ < 0.020 rad/px` or `≥ 18 px` in `100 ms`) cleanly promotes to `VORTEX_LINEAR_AIM` and ignores extra open-water `pointerdown`s.
6. **Failed-Swirl Anti-Bomb Abort & Stationary Release:** Releasing inside `90°–159°` clamps plunge to **`0.08 s`** soft ripple; releasing in `VORTEX_SWIRL_CHARGE` (`Γ ≥ Γ_min`) spawns a **`~2.0 s` stationary vortex**.
7. **Diagonal Chord Preservation & Cathedral Shortcuts:** Single simultaneous `NW+SE` tap fires clean 2-hammer diagonal chord; `2×` opposing double-tap inside `260 ms` OR Twin-Thumb Bridge fires 4-hammer Cathedral Ring.
8. **Proportional Offset, Basin-Bound `t_south` on Portrait & `pen` Exactness:** Verifies `~11%` `H_basin_px` offset (`24–32 px`), confirms `t_south` tapers smoothly inside **projected basin bounds** on `390×844` Portrait (`velGain ≤ 1.18×`), and verifies `pointerType === 'pen'` emits `0 px` offset.
9. **`500 ms` Synthetic Mouse Debounce:** Compatibility `mousemove` emitted `< 500 ms` after real touch **does not** flip UI back to Desktop mode; genuine mouse after `500 ms` switches cleanly.
10. **Hit-Stop Queue & 5-Pointer Storm Cleanup:** `pointerup` plunges queued during `42 ms` hit-stop fire on exact first post-freeze tick; `pointercancel`, `lostpointercapture`, or `≥ 5` pointers flush cleanly to `IDLE`.
11. **Camera Math & Bell Ceiling Gate:** Confirms `vFOV ∈ [27°, 53°]` for Landscape (`38.0°`, `d = 21.6 m`) & Portrait (`52.0°`, `d = 33.5 m`), outer `6.45 m` yoke clearance, and `y_bell_top ≤ 4.71 m` Desktop northern frustum clearance.

### 7.2 Live Browser Mobile Emulation Screenshot Audit (5 Mandatory Views)
Run alongside Desktop's 6 Technical Diagnostic + 5 Gameplay Verification captures (Chromium touch emulation, DPR `1.5`):
1. **Landscape Establishing (`844×390`, `inset-left/right: 47px`):** Full basin + horseshoe bells (`y ≤ 4.7 m`), flanking thumb pads clear of water, inward `[OIL]`/`[VAC]` w/ `≥ 20 px` dead-zone & `≥ 28 px` Home-bar buffer, crisp `PMREM` reflections.
2. **Portrait Establishing (`390×844`, `top: 59px, bottom: 34px`):** Outer `6.45 m` hammer yokes visible past side bezels (`vFOV 52.0°`, `d 33.5 m`), basin in upper-mid `58%`, 2-tier obsidian/bronze thumb fan in lower `28%`.
3. **Mid-Action Touch Swirl + Optical Ribbon (`844×390`):** Proportional `~11%` occlusion offset keeps foaming vortex eye, white-crest lock glint, and curved foam ribbon clearly above the fingertip.
4. **Mobile Tier Performance & Bloom Clip (`844×390`):** `1024²` shadows (`0.0176 m/texel`), `AgX + Punchy`, `Bloom(1.30)` strictly on constructive crests/sparks, `multisampling: 0` clean WebGL2 console, `< 15.8 ms` sustained frame time.
5. **Portrait `390×844` Rec. 709 Grayscale Readability Check:** Automated desaturated pass confirming `25–33 px` chamfered buoys (`#b83a24` satin collars), compass inlays, and bright convergence nodes read effortlessly without color crutches!

---

## 8. Round 1 Mobile Review Fix Traceability Table

| Reviewer(s) | Round 1 Fix Requirement | Exact Resolution in v1.1 | Section |
|---|---|---|---|
| **CI, PA** | Correct `-56 px` claim (`2.73–3.02 m`); scale offset to `~11%` basin Z-height (`~24–32 px`) w/ `0/8/11/15%` presets & basin-bound `t_south` (`≤ 1.18×`) | Replaced hardcoded `-56 px` with **`11% × H_basin_px` (`~24–32 px` CSS ≈ `1.3–1.6 m`)**, presets `0/8/11/15%`, and `t_south` anchored to `[y_basinNorth, y_basinSouth]` (`velGain ≤ 1.18×`). | §2.2, §7.1 |
| **GF, CI, SA** | Lower swirl to `160°/480 ms` signed unwrapped; `r_swirl ∈ [0.06, 0.30]·D_basin`; relax exit `κ < 0.020` / `18 px/100 ms`; `90°` abort → `0.08 s`; un-aimed release → `2.0 s` vortex | Applied exact signed unwrapped centroid math, basin-relative radius bounds, relaxed thumb-pivot exit, `0.08 s` anti-bomb abort, and stationary `~2.0 s` swirl release. | §2.1, §2.4, §2.6, §7.1 |
| **CI, SA** | Opposing radial velocity pinch gate (`≥ 35 px/s`), `PINCH_DRAIN`, ignore extra ptrs in `VORTEX_LINEAR_AIM`, `InputFrame.vacuumTarget`, `try/catch` `setPointerCapture`, `pen = 0 px`, `500 ms` mouse debounce | All 7 contracts specified explicitly + DOM/Three-free injected hit-zone IDs & pure `screenToWater` callback. | §1, §2.1, §2.5–2.7, §7.1 |
| **GF, CI** | Keep `48–56 px` on outer pads; cap direct hammer tap `≤ 26–28 px` & `r > 5.45 m`; preserve 1-tap diagonal chords (`NW+SE`, `NE+SW`) | Applied strict pad vs. rim hit-zone separation (bezel-only/off in Portrait) + preserved diagonal 2-chords; Cathedral Ring via Bridge/Seal/`260 ms` double-tap. | §2.1, §2.3, §7.1 |
| **PA, SA, CI, GF** | Landscape inward `[OIL]`/`[VAC]` (`≥ 28 px` bottom, `≥ 20 px` dead-zone); Portrait `vFOV 52°`, `d 33.5 m` + chamfered buoys; bells `y_top ≤ 4.7–4.8 m`; bronze pads `≤ 0.40 α` | Full exact layout math, buoy `20–35 mm` bevels + `≥ 0.25 m` vermilion collar, northern bell ceiling `y ≤ 4.71 m` (target `≤ 4.65 m`), `≤ 0.40 α` obsidian pads & `≤ 0.45 α` onboarding traces. | §1, §3.1, §3.2, §4.1 |
| **GF** | Step 2 Tap vs. Hold teaching; equal Portrait `[VAC]` prompt; iOS molten-bronze `50%/100%` collar + vortex glint; split `Desktop` \| `Touch` \| `All` leaderboards | Integrated directly into zero-text onboarding, zero-vibration pop table, and cross-platform Daily Seed leaderboard tabs. | §1, §4.1, §4.2 |
| **SA, PA** | Drop imaginary `n8ao` `quarterRes` → `halfRes`→disabled; `HalfFloatType` `opaqueCopyRT` + `multisampling: 0`; `waterMesh.visible=false` on `PMREM` bake + `.dispose()`; explicit post order; `#app` fixed CSS; `audioSession`; 5th Portrait grayscale audit shot | Exact `n8ao@^1.9` DRS step, `EXT_color_buffer_float` + `multisampling: 0`, bake hygiene, exact `Bloom→AgX+CDL→sRGB→FXAA/SMAA+Vig+Grain` order, pinned CSS, `audioSession` guard, and **Audit Shot #5** added. | §5, §6.1, §6.2, §7.2 |
