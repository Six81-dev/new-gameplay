# GDD & Phase 2 Swarm Plan — Ratification Consensus Record (`ANTINODE`)

> **Final Gate Verdict:** **4 / 4 Unconditional `APPROVE`**  
> **Documents Ratified:**
> - [game-design-document.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/03-design/game-design-document.md)
> - [architecture-and-swarm-plan.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/04-plans/architecture-and-swarm-plan.md)
>
> **Status:** Locked & Ready for Phase 2 Parallel Swarm Launch (Pending User Confirmation)  
> **Date:** 2026-12-28

---

## Final 4 / 4 Unanimous Ratification Table

| Council Agent | Role | GDD Verdict | Swarm Plan Verdict | Notes & Verified Fixes |
|---|---|---|---|---|
| **`controls-innovator`** | Gameplay & Input Innovation Critic | **`APPROVE`** | **`APPROVE`** | Verified `0°` locked azimuth, `Q/W/A/S` + alt clusters, `SHIFT` tap/hold + `Right Shift` mirror, `C¹`-smooth `SPACE` `hCurr`/`hPrev` inversion, `LMB` `[0.08, 0.50] s` clamp, `RMB` swirl-to-linear transition, hit-stop event queue, zero Pointer-Lock. |
| **`gameplay-fun-director`** | Principal Game Director & Fun Critic | **`APPROVE`** | **`APPROVE`** | Verified northern horseshoe bells (`210°–260°`), diegetic next-chord telegraph, `±10°` ballistic aim-cone bias, `0.55×` near-miss stagger floor, 30-sec zero-text onboarding, 4 enemy archetypes, `I → IV → V` Triad detonation, `42 ms` hit-stop, and M1 audio stub. **Erratum applied:** Brazier seal shockwave explicitly uses **`distanceToBrazier ≥ 3.8 m`** (inward toward northern basin center). |
| **`photoreal-art-director`** | AAA Art Director & Cinematographer | **`APPROVE`** | **`APPROVE`** | Verified linear-HDR `Bloom (1.30)` **before** `AgX + Punchy CDL`, `HalfFloatType` HDR planar reflection RT, two-layer post-`N8AO` water pass, split `6a` translucent crown-plume vs `6b` additive VFX, slate `0.035–0.055` linear (`F₀ ≈ 0.004`), twilight glint `< 1.15`, `32 mm` / `35.11°` `vFOV`, `C2`/`C5`/`C7` gates, all 6 mandatory Guide §8.4 diagnostic shots + 5 gameplay shots. |
| **`systems-architect`** | Principal 3D Engine & WebGL2 Architect | **`APPROVE`** | **`APPROVE`** *(Round 2)* | Approved GDD as-is; requested 5 surgical architectural edits to `architecture-and-swarm-plan.md`, all applied and re-verified clean on Round 2 (listed below). |

---

## Surgical Fixes Applied During Ratification

### In [game-design-document.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/03-design/game-design-document.md)
1. **Brazier Seal Pushback Coordinate Fix (§4.4):** Changed `r ≥ 3.8 m` (ambiguous origin) to **`distanceToBrazier ≥ 3.8 m`** (clamped inward toward the northern basin center so southern enemies are never pushed back onto the Sanctuary Brazier).

### In [architecture-and-swarm-plan.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/04-plans/architecture-and-swarm-plan.md)
1. **Non-Feedback `opaqueCopyRT` & `DepthTexture` Preservation (§3.2):** Pass A (`Opaque` + `N8AO`) blits AO-grounded HDR color + preserves `DepthTexture` into `opaqueCopyRT` before Pass B (`depthTest: true, depthWrite: false`), eliminating WebGL2 `GL_INVALID_OPERATION` framebuffer feedback loops (Gate `C6`) and foreground occlusion leaks.
2. **Frozen Milestone 0 `src/sim/types.ts` & Strict One-Way Import DAG (§2, §3.4, §4, §5):** Added frozen `types.ts` contract; decoupled `spikePool.ts` (pure geometry) from `crownPlume.glsl.ts` (injected by `renderEngine.ts`); enforced `uv1` + tangent contract across Role 4 → Role 3; mandated a single shared PBR texture cache (`≤ 220 MB` VRAM) and immediate equirectangular/`PMREMGenerator` disposal.
3. **Three-Free Inline Float16 Packer & Import Guard (§3.1, §4, §5):** Replaced any reliance on `THREE.DataUtils.toHalfFloat` with a zero-dependency inline IEEE-754 float32→float16 bit-packer (`Float32Array(1)` / `Uint32Array(1)`), added a Vitest zero-DOM/zero-Three import guard for `src/sim/*`, and specified velocity-based cubic drag above `|h| > 1.8 m`.
4. **Frozen `debugHooks.ts` ↔ `renderEngine.ts` Controller Interface (§3.4, §4):** Locked all 7 QA methods (`setMood`, `setCameraShot`, `setAoDebug`, `setPlanarReflectionEnabled`, `triggerFreezeFrame`, `getFrameStats`, `getMemoryBaseline`).
5. **Display-Linear `AgX Punchy CDL` + M0 `n8ao` Peer-Compat Check (§3.2, §5):** Positioned custom `AgX Punchy CDL` in display-linear space immediately after `ToneMappingEffect (AGX)` before the single final sRGB output encode, calibrated luminance-weighted grain for linear-to-sRGB response, and added an explicit Milestone 0 `npm install` peer-dependency check for `n8ao@^1.9` + `three@^0.174+` + `postprocessing@^6.36+`.

---

## Non-Blocking Implementation Reminders Carried Forward to Phase 2
- **Role 1 (M1):** Queue discrete press/release *events* (not just polled booleans) during `28–42 ms` hit-stop; anchor `RMB` vortex eye during straight linear stretch; confirm Precision Study #3 Chladni oscillation cadence in `waves.ts`.
- **Role 1/2 (M1):** Include a tiny ~30-line temporary sine/noise bell+splash audio stub during Milestone 1 greybox feel verification.
- **Role 2/4 (M2–M3):** Lock `spikePool.ts` ↔ `crownPlume.glsl.ts` attribute/uniform names (`uProgress`, `uSunDir`, `uKeyColor`, `uSkyColor`, `aDropletPhase`) before parallel build; expose `PMREM` fallback toggle via `debugHooks.ts` for Shot 5 verification.
- **Role 3 (M2):** Keep submerged slate (`r: 0.78–0.92`, `F₀ ≈ 0.004`) explicitly distinct from splash-wet exposed travertine (`r → 0.05`).
- **Role 1 (M1 priority):** Finish Waves 1–8 core loop (incl. Tidal Boss Automaton) before spending effort authoring the 10 optional Precision Studies.

---

## Mobile Controls & Responsive Spec Addendum (4 / 4 Unanimous `APPROVE`)

> **Document Ratified:** [mobile-controls-spec.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/03-design/mobile-controls-spec.md) (v1.1)  
> **Date:** 2026-12-28

| Council Agent | Role | Mobile v1 Verdict | Mobile v1.1 Final Verdict | Verified v1.1 Highlights |
|---|---|---|---|---|
| **`controls-innovator`** | Gameplay & Input Innovation Critic | `MODIFY` | **`VERDICT: APPROVE`** | Proportional `~11% H_basin_px` occlusion offset (`~24–32 px` ≈ `1.3–1.6 m`) + basin-bound `t_south`, `≤ 26–28 px` direct hammer zones (`r > 5.45 m`), `160°` signed `Δθ` / `κ < 0.020 rad/px` / `0.08 s` failed-swirl abort, opposing pinch velocities + `PINCH_DRAIN`, preserved 1-tap diagonals, `pen = 0 px`, `500 ms` synth-mouse debounce. |
| **`gameplay-fun-director`** | Principal Game Director & Fun Critic | `MODIFY` | **`VERDICT: APPROVE`** | Anti-bomb swirl cancel, basin-relative `r_swirl`, Portrait edge-touch protection, `≥ 20 px` Landscape `[OIL]`/`[VAC]` dead-zone, iOS `50%/100%` molten-bronze collar flares + vortex snap glint, split **`Desktop \| Touch \| All`** leaderboard tabs, Tap-vs-Hold Step 2 onboarding + equal Portrait `[VAC]` hint. |
| **`photoreal-art-director`** | AAA Art Director & Cinematographer | `MODIFY` | **`VERDICT: APPROVE`** | Portrait `390×844` `vFOV 52.0° / d = 33.5 m` (`14.6%` outer yoke clearance), Desktop/Landscape `y_bell_top ≤ 4.7–4.8 m`, `20–35 mm` stepped mobile buoy chamfers & `≥ 0.25 m` matte vermilion collars, `HalfFloatType` `opaqueCopyRT` + `waterMesh.visible = false` `PMREM` bake + explicit `sRGB Output`, restrained bronze pad opacity, **5th Portrait Rec. 709 Grayscale Audit Shot**. |
| **`systems-architect`** | Principal 3D Engine & WebGL2 Architect | `MODIFY` | **`VERDICT: APPROVE`** | `InputFrame.vacuumTarget`, `PINCH_DRAIN` + `VORTEX_LINEAR_AIM` protection, DOM-free injected hit zones/`screenToWater`, `try/catch setPointerCapture`, `n8ao halfRes: true → off/baked` (no imaginary `quarterRes`), `EXT_color_buffer_float` check + `multisampling: 0` WebKit safety, pinned `#app` CSS + `audioSession.type = 'playback'`. |

*(Minor Phase 2 Vitest note from `controls-innovator`: verify `t_south` peak midpoint slope matches chosen smoothstep/taper parameters — either widen assertion to `≤ 1.40×` or widen band to `smoothstep(0.55, 1.00)` / taper `0.26` for strict `≤ 1.18×`.)*
