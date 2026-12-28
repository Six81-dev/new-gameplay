# Revolutionary Gameplay Ideation — Proposal Slate (v1)

> **Target Platform:** Standard PC Desktop (mouse + keyboard only — no VR, webcam, mic, or exotic peripherals).  
> **Tech Stack:** Three.js + TypeScript + Vite + custom GLSL + Web Audio API (100% procedural PBR textures, procedural HDR IBL environment maps, parametric/beveled geometry, procedural Web Audio — zero external model packs or CDN assets).  
> **Design Mandate:** Never-before-done physical control schemes fused with deeply replayable, skill-expressive core loops, grounded in rich, tactile, photorealistic real-world 3D environments.

---

## Slate Overview

| # | Title | Emotional Register & Genre | Core Physical Control Innovation | Real-World Setting |
|---|---|---|---|---|
| **1** | **CANT** | High-adrenaline flowing kinetic speed-sport | Mouse continuous S-curve blade-roll + alternating `LMB`/`RMB` double-push apex snaps + scroll-detent keel depth + wind-boom release | Sunlit flooded Venetian Arsenal & Adriatic travertine aqueducts |
| **2** | **SHEARLINE** | Surgical, high-tension tactile heist / acoustic thriller | Left-hand 4-finger spring-pin feathering (`A/S/D/F`) + `SPACE` torque-crown + right-hand friction-coupled steel feeler needle & binaural stethoscope (`RMB`) | Cutaway Parisian astronomical clocktower, Swiss vault & storm-lashed Alpine armored mail-car |
| **3** | **ANTINODE** | Hypnotic, escalating kinetic wave-alchemy & arena trials | Left-hand 4-pillar rim oscillator chords (`Q/E/A/D`) + right-hand submerged brass stylus (plunge rings & vortex stirs) + `SPACE` phase-inversion crater slam | Open-sky Pantheon Hydraulic Observatory & inlaid black-slate wave basin |
| **4** | **PLUMB** | White-knuckle counterbalance & architectural rigging thriller | Left-hand 2×2 winch-drum brake/freefall chord (`Q/W/A/S`) + right-hand continuous rotary mouse *capstan crank* with freewheeling flywheel whip-snatches | Storm-lashed Cornish lighthouse lantern tower, Milanese cathedral nave & 1900s Hamburg drydock |

---

## Concept 1: **CANT**

*Tagline: "Every carve is an engine."*

### One-Line Hook
There is no gas pedal: generate blistering speed down sunlit, flooded Venetian aqueducts by pumping real-world hydrofoil double-push S-curves with alternating mouse clicks, scroll-wheel keel depth, and knife-edge airborne landings.

### The Never-Before-Done Control Scheme

#### Exact Finger-by-Finger Physical Inputs
* **Right Hand — Mouse Movement (2D Virtual Edge-Plate):** Your mouse does *not* aim a camera or steer left/right like a car. It floats inside an invisible, soft-bounded circular goniometer (`R ≈ 180 px`, ~2.5 cm of effortless mousepad travel) representing the live **cant angle (roll & yaw skew)** of twin spring-steel hydrofoil blades cutting beneath your slim cedar-and-brass racing skiff.
  * Distance from center `(dx, dy)` controls **lateral lean & foil angle of attack** (α).
  * Smooth curvature across center builds and transfers elastic **foil-flex load** (`L`).
* **Right Index Finger — `LMB` (Hold / Release): Port (Left) Blade Edge-Bite.** Holding `LMB` plunges the left carbon-steel blade edge into the water, locking lateral grip so outward sweep velocity *bends* the blade instead of skidding sideways.
* **Right Middle Finger — `RMB` (Hold / Release): Starboard (Right) Blade Edge-Bite.** Same physical bite on the right blade.
  * *Both Released* = **Hydroplane Free-Skim** (near-zero turning grip, silky low drag, airborne tuck).
  * *Both Held* = **Twin-Blade Power-Brake / Spray Wall** (violent twin roostertails throwing opaque sheets of mist to scrub speed before hairpin sluices).
* **Right Scroll Finger — Mouse Wheel (Continuous Ratchet Detents): Keel Depth & Wing Rake.** Each notched detent slides your anodized titanium keel 12 cm deeper or shallower (with a tactile brass pawl click in Web Audio):
  * *Shallow (`1–2` notches):* Extreme top speed, twitchy slip, low carve resistance.
  * *Deep (`5–6` notches):* Massive vortex grip, rapid energy loading, underwater clearance drag, submarine roll stability in whitewater.
* **Left Thumb — `SPACE` (Hold / Release): Overhead Wing-Spar Sheet-In & Vault Snap.** Holding `SPACE` tensions the brass halyard of your overhead ribbed-canvas wind-boom, converting diagonal crosswind gusts pouring through open stone arches into lift and extra edge pressure. Releasing `SPACE` within 80 ms of a crest or edge-transition **vaults** the skiff cleanly into weightless flight.
* **Left Pinky — `SHIFT` (Hold): Low-Profile Tuck / Center-of-Gravity Drop.** Drops the pilot hull flat against the water, ducking under closing iron sluice gates while increasing foil-loading rate by +30% at the cost of narrower peripheral sightlines.
* **Left Ring / Index — `Q` / `E` (Tap or Hold): Longitudinal Trim Shift (Bow-Down Plunge / Bow-Up Skim).** Shifts ballast forward to pierce choppy whitewater waves without bouncing, or aft to lift the bow across floating timber booms and weir lips.

#### Mathematical / Physical Feel Behavior
Your craft has **zero artificial forward thrust key**. Forward acceleration obeys a simplified, hyper-responsive **speed-skating double-push + hydrofoil lift model**:

$$L = k_{\text{keel}} \cdot \sin(2\alpha) \cdot v_{\perp}^{1.4}, \qquad E_{\text{flex}} \leftarrow \text{clamp}(E_{\text{flex}} + L\,\Delta t - c_{\text{damp}} E_{\text{flex}}\,\Delta t)$$

When you hold `LMB` and carve a graceful curve from left back toward center, the visible spring-steel port foil bows upward under hydrodynamic pressure `E_flex`. The instant you **release `LMB` and press `RMB`** while sweeping past inflection, the stored elastic energy **releases tangentially perpendicular to the newly bitten blade**:

$$\Delta v_{\text{forward}} = \eta(\Delta t_{\text{swap}}) \cdot \sqrt{E_{\text{flex}}} \cdot \cos(\theta_{\text{match}})$$

* **Timing Window (`η`):** Switching edges within `±45 ms` of peak foil deflection (`E_flex` crest) triggers a **Clean Apex Snap** (`η = 1.35`): the blade emits a crisp underwater cavitation *crack*, a bright turquoise-white slipstream blooms behind the strut, and speed jumps violently forward. Switching too late bleeds energy into sloppy washout drag; switching too early gives a weak, mushy flutter.
* **Airborne Knife-Entry Landing:** Leaving a weir crest launches you on a true ballistic arc. On splashdown, landing *flat* (`|roll_skiff - slope_water| > 18°`) slaps the hull hard — soaking screen optics, rattling wood, dumping 35% velocity. Matching your blade cant directly to the tilted wave face triggers a silent, razor-clean **Knife Entry** that converts vertical fall speed into **+40% horizontal slingshot surge**.

#### Camera Coupling & Ergonomics
* Low-slung **water-skimming cinema gimbal** trailing 3.2 m aft and 0.9 m above the surface — just high enough to read upcoming sluice gates, crosswind dust curtains, and bank angles, just low enough that water caustics and spray hiss right past the lens.
* **Subtle Roll Coupling:** Rolls smoothly to `0.22×` of blade bank angle (hard-capped at `13°` with an optional horizon-lock toggle to eliminate motion sickness). FOV dynamically breathes from `64°` (dock drift) to `84°` (full double-push sprint), accented by subtle chromatic droplet bokeh at peak speed.
* **Ergonomics:** Tuned specifically against wrist strain. The goniometer radius feels like gliding smoothly across a teacup saucer — effortless **0.8–1.4 Hz sweeping oval/S-arcs**, massive glide carry between pumps, and zero frantic left-right scrubbing.

### Core Gameplay Loop & Objectives
* **Moment-to-Moment:** Read the flooded aqueduct ahead — alternating curved travertine basins, crosswind colonnades, rising/falling cast-iron sluice gates, churning weir cascades, floating debris barges, and shallow marble shoals. Pump rhythmic double-pushes along straightaways to build **Flow Pressure**, lean deep-keel up wet sloped quay walls to slingshot around hairpins, duck low (`SHIFT`) beneath slamming floodgates in roaring sheets of white spray, and vault off broken Roman siphon ramps with knife-edge landings.
* **Modes & Escalation:**
  1. **Tidal Courier (Campaign — 9 Stages):** Deliver pressurized brass chronometer flasks across increasingly brutal Mediterranean flood-works before the outgoing tide seals the sea-locks (from calm golden-hour *Arsenal Canal* to storm-surged *Split Cisterns* with opposing whirlpools, half-submerged bell arches, and breaking glass sluice panes).
  2. **Open-Sea Lock Trials (Time Attack & Ghost Ledger):** Pure line-optimization against platinum-grade shadow wakes — discovering shortcuts where *high-risk shallow-keel air-skims* leap straight over stone jetties.
  3. **Regatta Wake-Run (Pack Rival Mode):** Race 5 AI hydro-skiffs whose physical wakes genuinely cross the canal — riding *diagonally along a rival's V-wake* loads your blade twice as fast for explosive slingshot overtakes.
* **Win / Loss:** Clear the sea-lock gate before tide-closure or hull-shatter (3 structural impact ribs visible directly on the varnished cedar prow; glancing stone scrapes shave splinters and emit sparks, catastrophic flat crashes shatter the keel and restart cleanly in `< 0.5 s`).

### First 30 Seconds (Onboarding Aha Moment)
* **0–8 s:** You spawn floating quietly in mirror-calm, amber-lit water between wet travertine arches. Distant Adriatic gulls echo off marble. A faint floating brass chevron line drifts slowly away from your bow. Holding `W` does nothing — the subtle bottom-corner foil indicator pulses `LMB + SWEEP`.
* **8–18 s:** You hold `LMB` and sweep smoothly left. Your port foil *visibly bends*, the cedar hull banks silently, a sparkling arc of water ribbons behind you, and a crystalline bronze *hum* rises sharply in pitch. At the apex, the underside of the strut flashes crisp sunlit cyan.
* **18–30 s:** You release `LMB`, tap `RMB`, and curve back across center. **CRACK!** Cavitation pops like a champagne cork; the boat surges violently forward from 6 to 28 knots, spray bursts across the sunlit lens, dust motes blur past a monumental stone arch, and every player instantly grins and understands: *"I don't drive this machine — I skate the water."*

### Emergent Mechanics & High-Skill Ceiling
* **Wall-Banking Vertical Sling:** Carving deep-keel (`5–6` notches) straight up a wet mossy limestone canal wall lets you briefly run near-vertical off the curved stone, converting gravity into an insane freefall **knife-entry** back into the center channel.
* **Wake-Surf Triple Pumping:** Catching a rival's bow-wave at an exact 28° intersection lets you double-pump *both* sides inside a single trough, breaking past normal solo top speeds.
* **Hydro-Skip Chain:** At extreme speed with `1` notch shallow keel and `E` bow-up trim, your boat skips like a flat pebble across flooded weir ripples — chaining 4–5 silent stone-hard skips over debris fields instead of threading around them.
* **Crosswind Gybe-Launch:** Deliberately banking *against* a howling arch gust while holding `SPACE`, then snapping both blade-edge and `SPACE` simultaneously at the arch exit, flings you diagonally across whole flooded courtyards.
* **Silent Feather-Brake:** Feathering just before a closing gate without touching twin-brake keeps the boat whispering quietly underneath with `10 cm` clearance while preserving 85% exit momentum.

### Photorealistic 3D Setting & Material Showcase
* **Setting:** A grand, sun-drenched **flooded Venetian Arsenal & Adriatic Roman-Renaissance aqueduct system**, stretching from glowing morning mist through high-noon turquoise caustics to fiery copper-orange golden hour and moonlit squalls.
* **Hero Materials:**
  * *Craft:* Hand-rubbed varnished mahogany & cedar planking (`clearcoat: 1.0`, crisp plank seams, salt-crust edge wear), brushed marine brass turnbuckles and tension pulleys, dark heat-blued spring-steel foils that visibly flex and shimmer with wet sheen, weathered cream linen wind-boom canvas with backlit translucent rib shadows.
  * *Environment:* Wet travertine & Istrian limestone arches (roughness `0.9` dry high up → `0.08` gleaming mirror-wet along the dark green algae tide-line!), corroded iron sluice chains with orange rust runoffs, aged bronze mooring rings, sunlit mossy marble sills.
* **Lighting & Optics:** Low directional Mediterranean sun raking sideways through carved archways, casting blinding golden glints across choppy facets; analytical **projected underwater caustics** writhing over submerged marble steps and ancient sunken tiles; HDR sky-dome reflections, volumetric dusty sun-shafts cutting through colonnades, backlit sparkling droplet spray, and shimmering surface foam ribbons.

### Why Nothing Like This Has Been Done Before
* **vs. Traditional Boat / Racing Games (*Hydro Thunder*, *Wave Race*, *Mario Kart*):** Every arcade boat game gives you `W = throttle` and `A/D = steer`. **CANT** abolishes the throttle altogether — propulsion is 100% physically emergent from *curved blade flex, alternating click-snap timing, keel ratchet depth, and landing roll matching*.
* **vs. *Mirror's Edge* / *Rocket League* / *Gravity Rush*:** No button-press dash boosts, no directional gravity flips, no midair double-jumps. Speed feels authentically *earned* like carving fresh corduroy on skis or pumping a carbon wing-foil across choppy swells.

### Procedural 3D & Physics Feasibility Notes
* **Water Rendering (Locked 60 FPS WebGL2):** Custom GLSL **Gerstner wave ocean/canal surface** paired with a **player-centered scrolling ping-pong wake buffer** (`256×256` half-float RT) that records exact V-wakes, cavitation snaps, foam trails, and rival disturbances. Fresnel reflections sample a procedural HDR sky/archway cubemap + sharp directional sun glints; submerged canal floor uses Beer-Lambert cyan-emerald absorption + analytical dual-layer scrolling caustics. Zero expensive screen-space raymarching required.
* **Parametric Geometry:** Modular curved aqueduct blocks (`ExtrudeGeometry` arches, beveled coping stones, ribbed vaults, chained sluice gates) instanced cleanly along smooth Catmull-Rom canal splines. Hydrofoil flex and canvas sail billow run directly in custom vertex shaders driven by scalar load uniforms.
* **Physics:** Lightweight deterministic TypeScript hydro-blade solver (120–240 Hz fixed sub-step) tracking real-time angle of attack, foil flex spring energy, buoyancy planes across the analytical wave heightfield, and swept capsule collisions against wet curved wall profiles.
* **Procedural Web Audio:** Filtered noise water-rush tied to hull speed; metallic resonant foil *sing* (`180–900 Hz` bandpass + detuned harmonic) pitched to exact flex tension; crisp impulsive cavitation *snap* on clean apex switches; canvas wind-snap *thwump*; procedural stone-arch convolution reverb!

### Honest Risks & Weaknesses
1. **Onboarding Friction ("Why am I crawling sideways?"):** Players wired for `W = forward` may fumble the first 15 seconds. *Mitigation:* Unmistakable diegetic glow ribbon directly beneath the loaded foil edge, crisp musical pitch climb to the sweet-spot apex flash, and zero punitive walls/timers in the opening 400 m basin.
2. **Wrist/Finger Fatigue:** Rapid or aggressive scrubbing would tire mouse hands fast. *Mitigation:* Tuned strictly for lazy 2–3 cm oval sweeps at `~1 Hz` with high glide inertia, optional sensitivity curve, and relaxed toggleable hold assist for players with hand strain.
3. **Horizon Roll Discomfort:** Banked cameras bother sensitive players. *Mitigation:* Hard-cap roll at `13°`, smooth critical damping, plus an instant Horizon-Lock accessibility toggle.
4. **Slight Visual Uniformity Across Long Canals:** *Mitigation:* Dramatic lighting-angle shifts per stage, changing cross-section architecture (narrow cistern tunnels → wide open sunlit lagoons → monumental triple-tier Roman siphons), and varying water turbidity/algae color.

---

## Concept 2: **SHEARLINE**

*Tagline: "Listen to the brass. Don't drop a single pin."*

### One-Line Hook
Become a master horological infiltrator working directly inside breathtaking cutaway brass-and-glass vaults — your four left fingers *are* the sprung tumbler clamps, while your right hand drags a friction-coupled steel stethoscope needle through real oiled clockwork against live train jolts, rising floods, and approaching footsteps.

### The Never-Before-Done Control Scheme

#### Exact Finger-by-Finger Physical Inputs
* **Left Hand (`A / S / D / F`) — The 4-Finger Tension Comb:** Your four left fingers map **1-to-1 horizontally** onto four sprung brass pick-jaws, micro-levers, or detent clamps visibly arrayed across the gleaming cutaway mechanism right in front of you.
  * **Hold** a key = apply smooth hydraulic creep pushing that pin/vane against its hidden internal coil spring (speed scaled by the scroll wheel).
  * **Micro-Feather Release:** Releasing a key **does not arbitrarily reset it** — if the brass pin is aligned with its microscopic *shear lip* (and under gentle torque from `SPACE`), **it catches with a dry metallic *snick!*** Otherwise, it drifts smoothly back through thick silicone grease. Players rapidly discover *rhythmic feather-tapping* to hover a spring-loaded pin at an exact half-millimeter tolerance!
  * **All-Pin Brace Chord (`A+S+D+F` or `C` Palm-Lock fallback):** Clamps every loose pin simultaneously for 0.8 seconds to survive violent external shocks (e.g., an armored Alpine train hitting a steel track switch!).
* **Left Thumb (`SPACE`) — Main Escapement / Torque Crown:**
  * *Gentle Hold* applies rotational shear torque to the central brass cylinder, loading the microscopic pins so binding order emerges physically through sound and slight resistance.
  * *Sharp Quick Tap* delivers a calibrated rubber-mallet **bump-tap**, freeing corroded/stuck pins (at the risk of rattling delicate mercury-tilt alarm vials!).
* **Right Hand (Mouse Position + Velocity) — Friction-Coupled Steel Feeler Needle:** Your cursor is *not* an ethereal UI pointer. It physically slides a thin, gleaming spring-steel probe **across and into** the actual 3D cutaway mechanism.
  * Moving **slowly and steadily** slides smoothly over greased gear flanks — emitting authentic *binaural friction foley* (silky oil hiss, dry brass tooth clicks, glassy jewel pings, hollow air-cavity drops).
  * Moving **too fast or sloppily** slams the needle into delicate hairsprings, splashing tiny oil beads, bending the tip, chipping jeweled ruby bearings, or sloshing **glass mercury-tilt alarms**!
* **Right Index Finger (`LMB` Hold + Drag) — Direct Rotational Lever-Arm Coupling:** Gripping any exposed brass gear, counterweight cam, latch bolt, or balance wheel couples your mouse via a **physical spring-damper lever arm** to that part's pivot. You physically *feel* deadband backlash, heavy flywheel inertia, viscous grease drag, and stiffening spring wind-up as cursor-to-part lag!
* **Right Middle Finger (`RMB` Hold) — Acoustic Stethoscope & Optical Macro Focus:** Presses a cold brass-and-rubber acoustic cup straight against the casing directly beneath the needle. Instantly:
  * Smoothly shifts the camera into an intimate **shallow-DOF tilt-shift macro** focus centered on your probe tip.
  * Ducks external room noise (rain on skylights, distant Alps wind, ticking lobby clocks) and **amplifies internal metallic resonance** in crisp binaural stereo matching the exact left-right 3D pin coordinates.
* **Mouse Scroll Wheel — Hydraulic Creep Speed / Probe Sensitivity Gear:** Scales both how fast `A/S/D/F` drives the micro-jaws *and* the damping softness of the steel feeler probe across fine machined brass detents.

#### Mathematical / Physical Feel Behavior
Instead of crude boolean triggers ("hit sweet spot = unlocked"), **SHEARLINE** runs a custom **high-frequency deterministic Stribeck-friction & shear-lip solver (480 Hz fixed sub-step)**:

$$F_{\text{friction}}(v) = \text{sgn}(v)\left[F_c + (F_s - F_c)e^{-(v/v_s)^2}\right] + \mu_{\text{oil}}\,v$$

* **Authentic Tactile Binding:** When `SPACE` applies torque `τ`, microscopic machining imperfections cause pins to *bind sequentially* — only the stiffest binding pin emits a dull *heavy scrape* and tiny visible brass deflection as it climbs; seated pins suddenly go *loose and springy* with a crisp high-frequency rattle and tiny oil meniscus ring!
* **Dynamic Environment Coupling:** Every external event injects real physical acceleration `a_ext(t)` straight into every loose pin, spring, hanging pawl, and liquid mercury bead:
  * Train track clacks (`clack-clack... clack-clack...`) rock loose tumblers sideways unless braced!
  * Distant heavy footfalls cause hairline vibrations in the oil film — letting you *hear* when to freeze your hands completely still!
  * Rising cold floodwater increases `μ_oil` drag viscosity and shifts acoustic resonance frequencies downward until pins feel underwater!

#### Camera Coupling & Ergonomics
* Intimate **tabletop macro-optical camera** floating 18–35 cm from an architectural cutaway vault box, subtly drifting with natural head-breathing parallax as the mouse moves (zero dizzying camera spin).
* Pulling `RMB` eases smoothly into an **85 mm f/1.4 macro lens** with warm chromatic bokeh across foreground brass bolts and glistening glass prisms.
* **Ergonomics & Non-NKRO Protection:** Most mechanisms deliberately stage **binding sequences of 1–3 pins** rather than forcing 4-key claw grips. A built-in **`C` Brace-Lock** key and optional **wide-row/ratchet-latch accessibility mode** ensure 100% comfort on cheap 2-key-rollover laptop keyboards.

### Core Gameplay Loop & Objectives
* **Moment-to-Moment:** Read the mechanism's living anatomy through macro sight and binaural sound: test torque (`SPACE`), sweep the oiled probe (`Mouse` + `RMB`) to locate the stiffest binding pin, feather it delicately upward (`A/S/D/F`) until oil beads shiver and the shear-lip snaps crisp, drag secondary brass latch cams (`LMB`) against real inertial backlash, hold absolute breath-still silence during passing patrols, and brace cleanly through rhythmic mechanical jolts — **before the vault's own counter-spinning escapement closes the lock forever or trips the mercury alarm.**
* **Modes & Escalation (6 Iconic Real-World Heists / Masterworks):**
  1. *Parisian Grand Orrery (Midnight Rain)* — Warm gilded brass planetary lock driven by celestial gears and leaded glass skylight rain.
  2. *Swiss Subterranean Bullion Chamber* — Heavy cold brushed steel, dual concentric pin-drums, sweeping patrol footsteps overhead.
  3. *1934 Alpine Armored Mail-Car* — Mahogany-and-rivet lockbox hurtling at 110 km/h; predictable rhythmic rail-joint jolts shake every unpinned lever!
  4. *Venetian Doge's Relic Chest* — Saltwater-corroded bronze, stiff sandy grit inside keyways requiring careful `SPACE` bump-taps and delicate dust-clearing sweeps.
  5. *Flooded Drydock Torpedo Vault* — Rising cold seawater steadily fills the cutaway chamber, silencing higher frequencies and thickening drag mid-heist.
  6. *Daily Master Horologist Contract* — Procedurally randomized tolerances, binding orders, grit faults, and alarm sensitivity with zero-mistake ghost audio replays!
* **Win / Loss:** Release all locking pawls and slide the vault latch open smoothly before the alarm circuit completes (glass mercury vials bridge twin brass contacts if tilted/jolted past threshold) or guard suspicion peaks.

### First 30 Seconds (Onboarding Aha Moment)
* **0–8 s:** You face a jewel-like cutaway pocket-chronometer vault resting on dark oiled walnut beneath warm amber desk-lamp light. Gentle rain taps glass skylights above. Holding `RMB` drops you straight into macro heaven — the steel needle glides over glistening brass, and your headphones erupt with startlingly hyper-real greased metallic whisper.
* **8–18 s:** Pressing `SPACE` applies faint torque; you sweep the needle left-to-right across the 4 glowing brass pins. Pins 1, 3, and 4 ping softly and bounce loose; **Pin 2 groans with a deep dry scrape.**
* **18–30 s:** You tap and hold `S`, creeping Pin 2 upward millimeter by millimeter until an unmistakable oily *SHH—CLINK!* snaps the shear line open — a tiny steel pawl whips back, a shower of golden dust drifts across the ruby jewel bearing, and the entire central brass dial clicks smoothly 20° clockwise. **Instant tactile addiction.**

### Emergent Mechanics & High-Skill Ceiling
* **Speed-Pinning By Ear Alone:** Masters don't even glance at the visual pin marks — they glide the steel feeler across the comb in 0.4 seconds, read all four binding stiffnesses purely by stereo timbre, and *roll-chord* `D→A→F→S` in a fluid pianist arpeggio that snaps a master vault open in 9 seconds flat!
* **Jolt-Assisted Bounce Seating:** On the *Alpine Mail-Car*, pros intentionally leave a stubborn corroded pin hovering 0.2 mm *short* of shear so the incoming steel track-switch clack **naturally hammers it straight into the groove** without triggering a risky bump-tap!
* **False-Gate Recovery:** Deliberately *over-setting* a serrated security false-gate, feeling the dead mushy silence, then easing `SPACE` torque *back* a hair to drop *only* the overset pin without losing the other three caught pins.
* **Silent Glass-Sweep:** Navigating a curved spring-needle right around a shivering glass mercury vial at `2 px/sec` while a guard's boots echo three feet away.

### Photorealistic 3D Setting & Material Showcase
* **Setting:** Ultra-close, museum-grade **real-world cutaway vaults & antique horological machines** set on richly lit environments (oiled walnut workbenches, leather-trimmed armored train compartments, rain-streaked Parisian skylight domes, velvet-lined Venetian relic tables).
* **Hero Materials (Peak WebGL2 Photorealism Per Pixel!):**
  * Radial lathe-turned brushed brass (`anisotropic`-style directional specular streaks, green patina tucked deep into screw threads, fingerprint oil smudges on high-touch surfaces).
  * Heat-blued tempered watchmaker steel springs, mirror-polished chrome latches, microscopic ruby sapphire jewel bearings (`MeshPhysicalMaterial` with rich crimson subsurface tint & crisp refraction).
  * Thick beveled crystal glass covers catching warm tungsten lamp arcs, floating golden dust motes, beaded transparent silicone oil droplets (`clearcoat: 1.0`) clinging realistically between gear teeth, and glistening liquid mercury globules rolling smoothly inside sealed glass vials!
* **Lighting & Optics:** Warm directional tungsten desk/lantern key light balanced against cool blue rainy skylight rim-light, crisp real-time contact shadows across tiny overlapping gear teeth, shallow macro tilt-shift depth-of-field, subtle lens flare off beveled brass edges, and subtle warm vignette when holding the stethoscope (`RMB`).

### Why Nothing Like This Has Been Done Before
* **vs. Traditional Safe-Cracking Minigames (*Splinter Cell*, *Skyrim*, *Oblivion*):** Generic minigames either turn a dial to a rumble or push one pin at a time with a flat 2D sprite. **SHEARLINE** transforms the **entire keyboard + mouse** into two simultaneous, friction-coupled physical instruments operating inside a living, jolting, flooding, binaural 3D cutaway machine.
* **vs. *Receiver*:** No firearms, no first-person movement, no checklist of discrete toggle keys. **SHEARLINE** centers on **analog-feeling multi-finger feathering, continuous dragged steel friction foley, rotational lever-arm backlash lag, and live environmental acoustics**.

### Procedural 3D & Physics Feasibility Notes
* **Highest Visual ROI in Three.js:** Because the entire playfield occupies `< 1 m³` at close range, WebGL2 spends virtually zero fillrate on distant LODs or terrain. High-resolution `2048×2048` procedural Canvas2D normal/roughness/metalness/patina maps (radial brushed brass, involute machined tooth wear, oil smudges, velvet fibers, walnut grain) look genuinely filmic at 60 FPS!
* **Parametric Horology:** Involute gears, beveled escapement wheels, cutaway vaulted housings, helical coil springs (`TubeGeometry` along stretching helix curves!), ruby jewel collars, and curved glass vials are 100% mathematically crisp in TypeScript.
* **Zero Physics-Engine Jank:** Rigid-body engines (Cannon/Rapier) struggle terribly with 0.05 mm lock tolerances. Our bespoke **480 Hz 1D/2D deterministic pin-friction + torque-backlash + mercury-slosh solver** runs in `< 0.15 ms/frame` with zero jitter, zero tunneling, and razor-crisp repeatable physical feel.
* **Procedural Binaural Audio Engine:** The crown jewel — stick-slip brass scraping built from velocity-scaled impulse trains through resonant multi-peak biquad filters, oil squelch modulation, crisp Helmholtz hollow-cavity snaps, rhythmic rail-clack low-end transients, procedural skylight rain, and `StereoPannerNode` / `PannerNode` spatial placement matching every individual pin!

### Honest Risks & Weaknesses
1. **Keyboard Ghosting / Rollover:** Cheap office/laptop keyboards fail when pressing `A+S+D+F` + `SPACE`. *Mitigation:* Design binding orders so pins ratchet-catch sequentially (`1–2` simultaneous holds typical), provide the dedicated single-key `C` brace-clamp, and include wide-row alternate layouts (`A/D/J/L`).
2. **Audio Accessibility:** Sound-heavy gameplay risks locking out deaf/hard-of-hearing or muted laptop players. *Mitigation:* **100% visual parity** — every scrape, bind, false-gate, and approaching footstep broadcasts unmistakably via needle micro-vibration, oil-meniscus shimmer rings, subtle brass sheen glints, amber/crimson stress ripples around the mercury vial, and diegetic housing pressure dials.
3. **Intimacy / Variety Fatigue:** Staring at brass gears for 5 hours could feel repetitive without escalation. *Mitigation:* Each heist radically alters lighting, geometry, physical hazards (jolting train, flooding seawater, sandy grit, heat-expanding plates), and introduces entirely new clockwork modules (planetary orreries, musical cylinder combs, dual-axis mercury balances).

---

## Concept 3: **ANTINODE**

*Tagline: "Meet every wave at its crest."*

### One-Line Hook
Conduct a monumental, mirror-dark Pantheon water basin using four keyboard-triggered bronze rim hammers and a mouse-driven submerged brass stylus — colliding moving ripples into towering constructive-interference **Rogue Spikes** that hurl heavy clockwork threats skyward into hanging cathedral bells.

### The Never-Before-Done Control Scheme

#### Exact Finger-by-Finger Physical Inputs
* **Left Hand (`Q / E / A / D` — 2×2 Rim-Pillar Chord Grid):** Your left hand physically commands **four massive suspended bronze tuning hammers** positioned at the NW, NE, SW, and SE quadrants around the 12-meter circular stone water basin (visually echoed 1-to-1 in the frame).
  * **Hold** any key (`Q`, `E`, `A`, or `D`) = continuously oscillate that bronze hammer, radiating smooth, concentric **traveling sine waves** outward across the mirror-dark liquid.
  * **Release** at the exact phase beat to send **clean solitary wave packets** gliding across the pool toward a moving target!
  * **Chord** two or three hammers (`Q + D`, or `Q + E + A`) to construct moving geometric **interference lattices** whose blazing bright peaks march across the slate pool like living chess pieces.
* **Right Hand (Mouse Position + Velocity) — The Submerged Brass Tuning Stylus:** Your mouse moves a real, weighted **brass plumb-stylus** dragging directly through the water surface — continuously slicing real-time Kelvin wakes and delicate capillary ripples behind it (no crosshairs, no shooting lasers!).
* **Right Index Finger (`LMB` Hold → Release) — Plunge-Drop (Impulse Ring):** Pressing `LMB` pulls the brass stylus *up out of the water* (audible tension lift + tiny circular shadow gathering beneath); releasing **plunges** it straight down!
  * *Quick Tap (0.08 s):* Razor-fast, narrow high-frequency ring — perfect for nudging agile skimmers or timing a razor-precise crest interception.
  * *Deep Hold (0.55 s):* Towering heavy gravity wave — massive wavelength and vertical punch that flips armored iron buoys onto their backs!
* **Right Middle Finger (`RMB` Hold + Tiny Circular Drag) — Coriolis Vortex Stir:** Swirling the stylus while holding `RMB` winds a true angular-momentum whirlpool into the water — capturing floating shards, spinning mines, and gyro-skimmers in a widening funnel. **Releasing `RMB` fires the entire vortex ring tangentially** across the pool like a silent hydrodynamic cannonball!
* **Mouse Scroll Wheel — Harmonic Frequency Tuning:** Continuously shifts your stylus/hammer carrier wavelength across crisp modal ratios (long, lazy **sub-bass tidal swells** that lift massive barges vs tight, crystalline **Chladni ripple grids** that lock tiny ceramic shards into symmetrical geometric rings).
* **Left Thumb (`SPACE` Tap/Hold) — Phase-Inversion Vacuum Slam:** Momentarily **inverts every wave amplitude** (`h → -h`), violently collapsing surrounding crests into a deep hollow vacuum crater at your stylus position — slamming converging hazards straight into each other in a shattering mid-pool collision before rebounding skyward!
* **Left Pinky (`SHIFT` Hold) — Iridescent Oil-Film Tension Lock:** Sprays a thin monomolecular oil sheen outward from the bronze rim, instantly doubling surface tension and wave propagation speed `c`! Soft sloppy water turns into **glassy, whip-fast ricochet shockwaves** that bounce cleanly off the curved carved stone walls twice without dying out.

#### Mathematical / Physical Feel Behavior
The entire playfield runs a genuine **real-time 2D damped wave equation** (`∂²h/∂t² = c²∇²h - γ∂h/∂t + F_ext`):

* **The Core Magic — Constructive Interference (Rogue Spikes):** A single traveling wave lifts objects softly (`+0.35 m`). When **two rim-pillar crests + your `LMB` stylus plunge** intersect within the same `18 cm` zone and `60 ms` phase window, amplitudes *add constructively* (`h_total ≈ 2.8×`) while nonlinear steepening sharpens the cone into an explosive, backlit **Rogue Spike** that shoots straight upward `2.5–3.5 m` out of the dark mirror basin!
* **Mass & Hull Frequency Coupling:** Different real-world objects respond differently based on physical buoyancy resonance — delicate hollow **porcelain Relic Lanterns** ride smoothly over low swells with wide self-righting hulls, while heavy **cast-iron Torpedo Buoys** plow right through casual ripples until hit squarely by a steep Rogue Spike, which **launches them clean out of the water** like depth-charge cannons!
* **Wall Ricochet Math:** The Pantheon basin features subtly sculpted **elliptical & circular stone bays**. Bouncing a `SHIFT`-hardened wave off a concave alcove focuses it straight back to a razor focal point (`F`) on the opposite side — true architectural acoustics in your fingertips!

#### Camera Coupling & Ergonomics
* Elevated **heroic architectural ¾ diorama angle** (roughly `42°–48°` pitch), framing the entire sunlit Pantheon oculus basin, all four wet bronze hammers, the curved stone sluice channels, and the suspended ring of gleaming bronze cathedral bells hovering overhead along the rim.
* Gentle **hit-stop micro-shake** and subtle sunlit-mist zoom pulse when an object smashes high into a hanging cathedral bell — zero jerky camera panning, zero cursor-drift fatigue.

### Core Gameplay Loop & Objectives
* **Moment-to-Moment:** You guard and conduct the sacred **Hydraulic Basin**. Delicate glowing **porcelain & blown-glass Relic Vessels** drift gently inside the central sanctuary ring while escalating threats pour down stone sluiceways from the outer aqueducts:
  * *Heavy Iron Torpedo-Buoys* — plow straight for your Relics; launch them skyward via **double- or triple-wave Rogue Spikes** to deflect them into walls or detonate them *into* the hanging bronze bells above!
  * *Fragile Glass Ampoules* — must be *softly herded* along low-frequency wave troughs into velvet-lined brass catcher docks at the rim without cracking against hard spikes!
  * *Gyroscopic Brass Skimmers* — aggressively surf down your own wave fronts; trap them inside an `RMB` **Vortex Stir** and fling them into rival buoys, or collapse them with a `SPACE` **Vacuum Slam**!
  * *Floating Oil-Slick Fires / Volatile Tungsten Spheres* — turn incoming waves into explosive vertical chain reactions when collided mid-air!
* **Suspended Bell Harmony Multiplier:** Six colossal **aged-bronze cathedral bells** hang overhead around the basin perimeter. Launching *any* hazard vertically via a Rogue Spike so it rings a bell blasts an **acoustic golden shockwave** radially across the water, clearing debris, recharging your oil-film reserve, and escalating the live musical harmonic scale!
* **Modes & Escalation:**
  1. **Pantheon Trials (10 Hand-Crafted Basins):** Evolving basin architectures (Circular Oculus, Twin-Focus Ellipse, Cross-Channel Cloister, Broken-Rim Ruin with surging outer ocean tides, Storm-Flooded Dome with falling roof raindrop noise).
  2. **Endless Resonance Ledger:** Escalating sluice waves mixing escorting fragile ampoules with simultaneous heavy buoy raids.
  3. **Precision Acoustic Studies (Puzzle Challenges):** Limited single-packet releases — sink *every* target bell in an exact harmonic chord sequence using *3 perfectly timed reflections* off the concave stone walls!
* **Win / Loss:** Survive the trial and dock required relics intact (lose if all Sanctuary Relics shatter or capsize into the bottom grate).

### First 30 Seconds (Onboarding Aha Moment)
* **0–8 s:** You look down into a jaw-dropping, mirror-black slate water basin under a blazing Pantheon oculus sun-shaft. Golden dust drifts through rain mist. Waving your mouse drags a glittering bronze stylus that leaves razor-sharp luminous silver ripples distorting the inlaid marble floor beneath.
* **8–18 s:** Pressing `Q` drops the massive NW bronze hammer into the water with a deep velvet *BLOOMPH* — a gleaming bright ring races across the dark mirror. You gently nudge a floating wooden bobber toward the rim.
* **18–30 s:** A heavy rusted iron buoy splashes loudly into the center. You hold `Q` and `E` together — two sweeping rings race toward the center, intersecting right under the buoy. Right as the two shimmering arcs cross, you tap `LMB` dead-center! **A dazzling 3-meter crystal-white Rogue Spike erupts upward**, firing the 200-kg iron buoy cleanly into a suspended brass cathedral bell overhead — **BBOOOONNNGGG!** Deep bronze overtones thunder off wet marble, sunlit droplets explode like diamonds, and every hair on your arms stands up.

### Emergent Mechanics & High-Skill Ceiling
* **Concave Acoustic Focusing (Bank-Shot Spikes):** Firing a single `SHIFT`-hardened wave *away* from an enemy into a curved stone alcove so the reflected crescent converges *behind* a shielded buoy — detonating a Rogue Spike where a direct shot couldn't reach!
* **Airborne Bell-Juggling:** Launching a heavy iron buoy onto a lower bell, catching it on its rebound splash with an `RMB` vortex fling, and immediately banking it into a *second* bell for a 3-chord resonant dome wipe!
* **Standing-Wave Chladni Cage:** Holding a steady harmonic ratio across opposite hammers (`Q + D`) at exact tuned scroll frequency traps a swarm of frantic brass skimmers frozen motionless inside calm **nodal pockets** while you calmly herd fragile glass ampoules straight past them.
* **Phase-Inverted Mid-Air Collisions:** Dropping `SPACE` vacuum crater right *after* two buoys bounce outward pulls them violently backward together, smashing them cleanly off the water line in a single deafening bronze explosion.

### Photorealistic 3D Setting & Material Showcase
* **Setting:** A monumental, open-sky **Imperial Hydraulic Observatory** inspired by the Roman Pantheon crossed with Renaissance Venetian bronze engineering — cool mossy travertine columns, gleaming inlaid black-and-ivory checkerboard slate beneath shallow crystalline water, and warm diagonal golden rain-shafts pouring through a giant overhead oculus.
* **Hero Materials:**
  * *Water:* Arguably the most mesmerizing hero surface in WebGL2 — mirror-black Fresnel sky reflections, Beer-Lambert emerald-amber water depth tinting, **genuine real-time chromatic caustic ribbons** projected onto carved underwater stone tiles, pearlescent micro-foam tracing steep breaking crests, and rainbow **thin-film soap/oil-slick iridescence** pulsing across the surface during `SHIFT` tension-locks!
  * *Bronze & Stone:* Massive oxidized verdigris-bronze rim hammers dripping sparkling condensation beads, suspended cast-bronze cathedral bells streaked with soot and patina polish on their strike rims, carved wet marble sluice chutes, delicate translucent blown-glass Relic ampoules filled with glowing warm oil/amber candle cores.
* **Lighting & Optics:** Dramatic single overhead-raked solar column slashing down through drifting mist particles; shimmering backlit spray droplets caught in golden rim-light whenever a Rogue Spike erupts; gentle underwater darkness contrasting blazing diamond specular crests.

### Why Nothing Like This Has Been Done Before
* **vs. Strategy / Tower Defense / Physics Sandboxes (*From Dust*, *World of Goo*):** Zero terrain sculpting, zero static towers, zero click-to-attack units.
* **vs. *Splatoon* / *Rocket League* / Twin-Stick Shooters:** You never fire a projectile along a straight line. **Your weapon is literally interference geometry** — timing traveling rings across moving reflective stone walls so *height sums exceed escape velocity* at the exact millisecond a moving target passes through an antinode!

### Procedural 3D & Physics Feasibility Notes
* **GPU Wave Solver (Ultra-Fast WebGL2):** Two ping-pong `256×256` half-float `WebGLRenderTarget` textures running a tight ~25-line GLSL fragment shader (5-point Laplacian, damping, dynamic hammer/stylus sources, vortex curl impulse, curved SDF basin boundary reflection). Consumes `< 1.1 ms/frame` even on modest integrated GPUs.
* **Zero-Stall Dual Simulation Trick:** Mirror a lightweight `64×64` `Float32Array` wave solver on CPU (`~0.06 ms/frame`) running identical parameters to feed **exact real-time buoyancy, slope-tilt forces, and vertical Rogue Spike impulses** into 3D objects — completely avoiding expensive GPU `readPixels` pipeline stalls while staying locked at 60 FPS!
* **Optical Rendering:** Normals reconstructed analytically in the fragment shader; **real-time caustics** derived directly from wave curvature convergence (`max(0, -laplacian)` projected along refracted sun vector onto underwater floor textures!). Thin-film oil interference (`SHIFT`) computed via closed-form cosine spectral shift.
* **Procedural Web Audio:** Modal synthesis of bronze cathedral bells (authentic inharmonic partials `[1.0, 2.0, 2.756, 4.07, 5.4]` with slow shimmer beat detuning!); bubble-cavity plunge *bloop* (pitch-swept sine/bandpass chirp scaled by stylus depth); rhythmic wet stone dome reverb; resonant glass-chime harmonic feedback linked to scroll tuning.

### Honest Risks & Weaknesses
1. **Visual Clutter During Peak Waves:** Four hammers + foam + caustics + 12 floating pieces can turn noisy fast. *Mitigation:* Disciplined value separation — pitch-dark glossy slate water, soft cream/amber porcelain relics, matte dark-iron threats with hot vermilion beacon bands, crisp silver-white caustic lines, and subtle floating ring previews telegraphing imminent Rogue Spike convergence.
2. **Accidental Self-Sabotage:** Unintentionally launching a fragile Relic glass ampoule skyward feels awful until learned. *Mitigation:* Generous physical resonance separation (fragile vessels have wide dampened hulls that shrug off sharp high-frequency spikes while gliding peacefully on smooth swells) + visible warning tint before tipping threshold.
3. **Pattern Repetitiveness:** *Mitigation:* Varied architectural basin geometries (concave ellipses, island pillars, cross-shaped sluiceways) continuously refresh *where* ricochets focus, while Precision Study challenges reward clever multi-bank artistry.

---

## Concept 4: **PLUMB**

*Tagline: "Gravity pulls free. Everything else you crank."*

### One-Line Hook
Suspend, swing, whip-snatch, and thread multi-ton antique stained-glass lenses and brass relics through towering, storm-lashed architectural shafts using a 2×2 corner cable-brake chord in your left hand and a physical, freewheeling **rotary mouse capstan crank** in your right.

### The Never-Before-Done Control Scheme

#### Exact Finger-by-Finger Physical Inputs
* **Left Hand (`Q / W / A / S` — 2×2 Spatial Corner-Winch Brake Matrix):** Your left fingers sit naturally over four keys corresponding **1-to-1 in overhead space** to the four corner steel/hemp winch drums bolted to the ceiling girders above the shaft (`Q` = NW, `W` = NE, `A` = SW, `S` = SE).
  * **HOLD a key = Clamp / Engage Drum:** Locks that corner cable's clutch onto your central drive capstan — turning that corner into a rigid steel **pendulum pivot** that the multi-ton payload violently swings around!
  * **RELEASE a key = Free-Payout (Gravity Slack Drop):** Immediately pops the clutch open! Gravity plummets that corner downward, whipping the massive load into a razor-fast diagonal dive or tilting it steeply sideways to duck under oncoming masonry ledges!
  * **Hold `Q+W` (North pair) / `A+S` (South pair) / `Q+W+A+S` (All 4):** Smoothly transitions between corner pivots, edge tilts, and dead-level elevator lifts.
* **Right Hand (Mouse — Continuous Rotary *Capstan Crank*):** Your mouse does *not* point at buttons. Spinning your mouse in **small, silky circular motions** (comfortably `15–30 mm` radius on your mousepad, with a diegetic etched-brass flywheel subtly echoing rotation around the cursor!) directly turns the cast-iron master winch drive at the exact RPM and torque of your hand:
  * **Clockwise Circle** = Reel IN whichever cables are currently clamped by your left-hand chord (`Q/W/A/S`).
  * **Counter-Clockwise Circle** = Controlled power-payout lowering.
  * **THE SIGNATURE AHA — *Freewheel Flywheel Whip-Snatch*:** With *zero* winch keys clamped, spinning your mouse fast spools raw rotational kinetic energy into a **glowing heavy cast-iron flywheel** (screaming brass spin pitch, subtle orange governor spark ring!). Slamming `Q` down while the flywheel is roaring **instantaneously snatches the NW corner tight** — *cracking dust off the overhead beams* and hurling a 4-ton chandelier sideways across a 15-meter storm-swept nave like a wrecking pendulum!
* **Right Index Finger (`LMB` Hold) — Master Friction Brake:** Clamps cast-iron asbestos brake shoes across *all moving drums simultaneously* — emitting agonizing metallic squeals and cascading orange sparks while arresting wild swings right down to the exact millimeter above a silk-lined stone cradle.
* **Right Middle Finger (`RMB` Click / Hold) — Rigging Camera Framing:** Tap to smoothly toggle between **Overhead Rig View** (effortless `Q/W/A/S` spatial reading) and **Horizon Clearance View** (cinematic side-perspective judging ledge clearance and stained-glass overhang). Hold `RMB` + move to gently orbit inspect frayed steel strands.
* **Mouse Scroll Wheel — Transmission Gear Ratio (`1:4` ↔ `4:1`):** Ratchets between *Low Torque Gear* (smooth heavy lift, zero rope-fray risk, slow speed) and *High Whip Gear* (ferocious payout/reel acceleration, terrifying tension spikes capable of snapping rusted strands!).
* **Left Pinky (`SHIFT` Hold) — Ergonomic Trackpad/Linear Fallback Mode:** Smoothly converts rotary cranking into simple up/down linear pumping with automatic ratchet return — guaranteeing full playability on cramped laptop trackpads or for players preferring linear strokes.

#### Mathematical / Physical Feel Behavior
Every cable is a genuine **multi-segment XPBD (Extended Position-Based Dynamics) catenary chain** coupled to a single massive **6-DOF suspended rigid-body payload**:

* **Living Cable Tension & Fray Acoustics:** Each corner cable carries an exact live scalar tension `T_i` (in kilonewtons) and **6 discrete braided strands**. Dropping 6 meters in freefall and violently slamming `SPACE` (Master Lock) or `Q` produces an instant shock-load spike `T_i > T_strand`: **one steel strand visibly *TWANGS*, curls back in a shower of rust dust, and snaps permanently** — dropping that cable's safe limit to `5/6` for the rest of the descent, while shifting its guitar-string hum noticeably sharp!
* **Real Pendulum Counter-Weight Coupling:** Releasing the *leeward* corner right as a roaring crosswind gust smashes through a broken stone arch lets the heavy load tilt cleanly with the wind like a sailboat, slicing silently between razor-sharp timber scaffolding beams without brushing a single bolt.

#### Camera Coupling & Ergonomics
* Majestic, vertical **cinematic architectural framing** tracking smoothly alongside the descending/ascending payload — contrasting massive foreground rivets and screaming twisted steel cables against tiny dust motes, glowing stained-glass light-shafts, and dizzying drops down into churning seas or cobblestone cathedral floors below.
* Subtle camera impulse kick synchronized to cable whip-snatches and bass shock-load twangs.

### Core Gameplay Loop & Objectives
* **Moment-to-Moment:** Hauling or lowering a multi-ton architectural masterpiece vertically through a perilous, wind-whipped shaft — threading protruding stone cornices, slamming overhead crane booms, crumbling wooden scaffolds, and roaring lateral squalls — while juggling **three simultaneous real-world pressures**:
  1. **Geometric Tilt & Swing:** Keep clearances crisp (fragile glass cracks on hard knocks; mercury-filled Fresnel lighthouse lenses spill & flash warning amber if tilted past `24°`!).
  2. **Cable Integrity:** Manage shock-loads across all 4 cables via smooth brake feathering (`LMB`) and gear shifting (scroll wheel) so you don't fray through to a catastrophic corner snap!
  3. **Structural / Storm Clock:** Reach the velvet/timber mounting cradle cleanly before gale force surges tear loose overhead rafters or the rising tide floods the lower lantern room.
* **Modes & Escalation (8 Monumental Real-World Sites):**
  1. *Cornish Bell-Tower Training Hoist* (solid indestructible cast-iron church bell — teaches freefall whipping, flywheel snatches, and brake sparks with hilarious, epic booming collisions!).
  2. *Milanese Cathedral Restoration* (gilded multi-piece rose window suspended across blazing volumetric amber/crimson light-shafts).
  3. *Eddystone Storm Lighthouse* (faceted glass Fresnel prism lens with live liquid-mercury bearing tray + howling broken-glass crosswind gusts!).
  4. *1900s Hamburg Shipyard Drydock* (massive oxidized riveted bronze ship turbine threaded past live swinging dockyard jib cranes).
  5. *Alpine Cable-Gorge Foundry* (deep open-air vertical ravine framed by swirling snow squalls and icicle-rimmed girders).
  6. *Emergency Salvage Contracts (High-Risk Mode):* Pre-damaged shafts starting with **only 3 frayed cables** — or where a rotting hemp rope *intentionally snaps halfway down*, forcing white-knuckle improv swinging on the surviving screaming cables!
* **Win / Loss:** Seat the payload gently upright onto the brass locating pins of the target cradle (`speed < 0.8 m/s`, `tilt < 6°`) with intact core components before total cable severance or collapse.

### First 30 Seconds (Onboarding Aha Moment)
* **0–8 s:** You look into a sun-drenched Victorian stone belfry hanging high above glowing dust motes. A colossal 3-ton **indestructible bronze church bell** hangs silently from 4 thick braided ropes. The etched-brass flywheel icon pulses smoothly beside your cursor.
* **8–18 s:** You release `A` and `S` (keeping only north cables `Q+W` clamped!) — gravity **drops the south lip instantly**, tilting the massive bell forward in a terrifying *WHOOSH* as thick ropes groan like cello strings. Holding `LMB` blasts a shower of bright orange brake sparks off the drums, catching the bell dead-still 20 cm above a wooden beam.
* **18–30 s:** You release *all 4 keys*, spin your mouse in 3 brisk little circles (**whirrrr-scream!** — flywheel charged!), and **slam `Q` down!** The NW drum **CRACKS** tight — a gust of stone dust explodes off the rafters as the 3-ton bell **whip-swings sideways** cleanly across the shaft, grazing the opposite stone arch with a thunderous, joyous *DONG!* echoing down three stories. You immediately want to run every tower in the game.

### Emergent Mechanics & High-Skill Ceiling
* **Flywheel Whip-Slingshots:** Pros charge the brass flywheel mid-freefall while dropping past open ledges, then *single-finger chord-snap* a corner cable at peak drop velocity to shoot the payload sideways through tiny arched doorways with surgical zero-friction grace!
* **Intentional Wrecking-Swing Opens:** On certain salvage shafts, jamming doors or rotted plank barriers block the cradle — masters deliberately *tilt and whip-slam* a reinforced steel crate rim against the rusted latch to burst the barrier open, then instantly counter-brake (`LMB`) and feather the crank to glide the fragile glass core gently inside!
* **Two-Cable Emergency Acrobatics:** Learning to balance a heavy prism lens hanging diagonally on *only `Q` and `S`*, using synchronized rotary crank timing to cancel harmonic pendulum wobble before setting it upright on pins.
* **Zero-Spark Feathering:** Speedrunners finish brutal gale-force descents with `0` brake sparks, `6/6` strands intact on every cable, and silky continuous flywheel momentum — turning brutal gravity physics into a hushed mechanical ballet.

### Photorealistic 3D Setting & Material Showcase
* **Setting:** Towering, breathtaking **real-world vertical industrial & sacred interiors** bathed in dramatic volumetric weather: dusty Gothic stained-glass cathedrals, salt-sprayed Cornish lighthouses, soaring riveted cast-iron shipyards, and snow-whipped Alpine masonry gorges.
* **Hero Materials:**
  * *Cables & Hardware:* Helical braided hemp-and-steel catenary ropes with anisotropic grease sheen, visible frayed broken filaments curling outward as strands snap, glowing orange cast-iron brake shoes emitting bouncing ember sparks, oiled blackened cast-iron winch sheaves with flaking rust patina.
  * *Payloads:* Faceted, thick **Fresnel lighthouse crystal prisms** (`MeshPhysicalMaterial` with dispersion-style specular rainbow edges & internal brass mercury rings), antique gilded leaded stained-glass windows projecting rich **colored volumetric god-rays** across swirling dust clouds, and heavily riveted flaking-paint marine boilers!
  * *Architecture:* Wet weathered granite ashlar blocks, mossy timber scaffolding lashed with dark tarred twine, fluttering canvas wind-tarps flexing dynamically in storm squalls, warm flickering tungsten cage-lamps contrasting cool cobalt stormlight slicing through broken skylight panes.

### Why Nothing Like This Has Been Done Before
* **vs. *Octodad* / *QWOP*:** Zero comedic floppy ragdoll character limbs; every input drives crisp, heavy, predictable industrial winch-and-pendulum physics that *rewards real-world grace and timing*.
* **vs. *Besiege* / *Teardown*:** Zero vehicle crafting or voxel sledgehammer destruction. **PLUMB** creates an entirely new tactile genre: **rotary-cranked flywheel acrobatics** fused with **spatial 2×2 brake-drum chords**.
* **vs. *Getting Over It*:** You never fight an awkward hammer lever with frustrating vertical resets — every cable release, brake spark, and flywheel whip-snatch delivers immediate, heroic momentum you can feel in your shoulder.

### Procedural 3D & Physics Feasibility Notes
* **Rock-Solid XPBD Cable Solver (Locked 60 FPS):** Four 16-segment **XPBD catenary chains** constrained between fixed ceiling winch anchors and exact local attachment rings on a single 6-DOF rigid-body payload (`8` substeps per frame at 120 Hz). Famous for unconditional stability — zero spring explosions even under extreme shock-loads!
* **Volumetric God-Rays & Dynamic Dust:** Procedural stained-glass Canvas2D textures double as both hero glass maps and additive shader cone projections (depth-faded, soft angle falloff) drifting through GPU instanced dust motes and storm-rain streaks!
* **Parametric Rigging & Payloads:** Procedural Gothic ribbed arches, riveted cast-iron I-beams (`InstancedMesh`), faceted prismatic lens rings (`LatheGeometry` + multi-tier bevels), braided rope meshes dynamically updated from Verlet nodes with vertex-shader vibration tremor scaled directly by tension `T_i`.
* **Procedural Web Audio — The Screaming Rope Choir:** Each of the 4 cables feeds a pitched Karplus-Strong / bowed-resonator drone tuned to `f ∝ √T_i` — you literally *hear* an overloaded corner screaming up toward a snap! Layered with crisp rotary brass ratchet clicks synced to mouse angle, harsh cast-iron brake-shoe squeal/spark crackle, echoing howling crosswinds, and resonant cathedral/bell/glass impact foley.

### Honest Risks & Weaknesses
1. **Circular Mouse Cranking Ergonomics:** Continuous circles feel wildly tactile (Playdate-crank joy!) on a proper desktop mousepad, *less* comfortable on small laptop trackpads. *Mitigation:* Day-one built-in **`SHIFT` Linear Clutch Mode** (simple smooth up/down pumping) + adjustable crank circle radius (`12–40 mm`).
2. **Vertical 3D Depth Readability:** Judging whether a swinging prism clears a rear stone cornice in 3D perspective can cause unfair scrapes. *Mitigation:* Crisp vertical **plumb-bob shadow reticle** projected continuously onto the cradle and ledges straight below the payload, subtle painted chalk clearance markers on stone ribs, rim-light separation from cage work-lamps, and instant `RMB` angle toggle between Overhead and Horizon views.
3. **Early Fragile-Glass Frustration:** Smashing an heirloom lens in 8 seconds kills momentum. *Mitigation:* Opening stage deliberately uses an *indestructible iron bell* so players fall in love with swinging, slamming, brake-sparking, and flywheel whip-snatches before fragile glass ever enters the shaft!

---

## Comparative Decision Matrix

| Evaluation Axis | **1. CANT** | **2. SHEARLINE** | **3. ANTINODE** | **4. PLUMB** |
|---|---|---|---|---|
| **Control Novelty ("Never Done Before")** | 9.5 / 10 | 9.5 / 10 | **10 / 10** | **10 / 10** |
| **Immediate 30-Sec "Aha!" Magic** | 9.5 / 10 | 9 / 10 | **10 / 10** | 9.5 / 10 |
| **5-Hour Replayability & Skill Ceiling** | **10 / 10** | 8.5 / 10 | 9.5 / 10 | 9.5 / 10 |
| **Photorealistic WebGL2 Material Showcase** | 9 / 10 | **10 / 10** | **10 / 10** | 9.5 / 10 |
| **Procedural Web Audio Potential** | 8.5 / 10 | **10 / 10** | 9.5 / 10 | 9.5 / 10 |
| **Laptop / Trackpad Ergonomics** | 8.5 / 10 | 8.5 / 10 | **9.5 / 10** | 7.5 / 10 *(w/ fallback)* |
| **Engineering Risk (Lower = Safer)** | Medium | Low-Medium | Low | Medium |

### Designer's Candid Recommendation for Prototyping
* **Highest-Ceiling Crowdstopper / Instant Viral Clip Generator:** **ANTINODE** — the first time anyone intersects two bronze hammer rings with a stylus plunge to blast a heavy buoy skyward into a booming cathedral bell in glistening mirror-black water, *every person watching demands the mouse immediately.* It also carries the cleanest technical architecture (GPU ping-pong wave shader + mirrored CPU buoyancy heightfield).
* **Most Viscerally Addictive Kinetic Sports Feel:** **CANT** — pure rhythmic flow-state mastery once double-push timing clicks.
* **Highest Per-Pixel Photorealism Flex:** **SHEARLINE** — museum-grade macro brass, sapphire, silicone oil, and binaural foley that looks genuinely indistinguishable from offline renders.
* **Most Wildly Original Physical Toy:** **PLUMB** — the rotary flywheel whip-snatch paired with `Q/W/A/S` brake-chord freefalls feels truly unlike anything else ever shipped on PC.

> **Next Step:** Select **1–2 finalists** for a rapid vertical-slice control-feel prototype (`3-day greybox + Web Audio`) to test raw hand-feel before committing full procedural PBR art production.
