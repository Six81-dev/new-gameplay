# `ANTINODE`

> *"Meet every wave at its crest."*

**Current Status:** **Playable Build Complete — Verified (Desktop + Phone/Touch + 7-Chapter 3D Explainer Theater + Live Graphics Quality Toggle, 0 Errors, 48/48 Tests Passing)**

### Two games, one engine

| Page | Game |
|---|---|
| `index.html` | Start screen |
| `launch.html` | **Great Bell**: raise swells, chain toys with lightning, melt bells and cast a giant one (`src/launch/`) |
| `defend.html` | **Defend the pool**: the original game described below |

Links with `?wave=N` still open the original game at that wave.

### Quick Start
```bash
npm install
npm run dev       # Start local dev server (http://localhost:5173)
npm test          # Run the simulation, camera, boss, touch, explainer and Great Bell tests
npm run build     # Typecheck + production bundle -> dist/
```

---

## What Is `ANTINODE`?

`ANTINODE` is a revolutionary, photorealistic 3D real-time physics action game set inside a monumental, open-sky **Pantheon Hydraulic Observatory**. There are no guns, lasers, hitscan attacks, or dash buttons. **Constructive wave interference is your only weapon.**

- **Never-Before-Done Controls (Standard Desktop Mouse + Keyboard, Zero Pointer-Lock):**
  - **`Q / W / A / S`** *(alt presets `I/O/K/L`, `U/I/J/K`)* — Drop 4 horological bronze rim hammers around the basin quadrants to send coherent circular waves (chord pairs for line fronts, all 4 for *Cathedral Ring*).
  - **Mouse + `LMB` (Hold → Release)** — Glide a submerged brass stylus and slam down concentric plunge waves into incoming crests (`±130 ms / 45 cm` steepening window with `18 cm` peak magnetism) to erupt towering **Rogue Spikes**.
  - **`RMB` (Swirl → Point → Release)** — Build circulation in a decoupled analytical **Rankine Vortex**, transition smoothly into a straight optical current ribbon, and fling heavy **Chain-Mine Clusters** as spinning physical bolas.
  - **`SPACE`** — Trigger a localized `C¹`-smooth `2.6 m` Gaussian vacuum crater implosion (`hCurr` + `hPrev`) without disrupting distant standing waves.
  - **`SHIFT`** *(tap-latch `< 200 ms` or hold `> 200 ms`; mirrors to `Right Shift`)* — Spend earned Resonance Charge on **Oil-Film Tension Overdrive** (`1.8×` wave speed, halved damping, subtle `0.25–0.42` thin-film iridescence).
- **Visceral Core Loop & Synthesized Craft:** Launch 4 wave-interactive enemy archetypes (*Armored Rammer*, *Counter-Pinger*, *Chain-Mine Cluster*, *Tidal Boss Automaton*) into **6 chain-mounted swinging bronze cathedral bells** staged along a sightline-safe northern horseshoe to complete **`D2 [I] → G2 [IV] → A2 [V]` Triad Mega-Detonations** (`42 ms` hit-stop, HDR clapper sparks, backlit dust plumes, stereo binaural modal Web Audio foley, Style `1×–12×`, Daily Seed Leaderboard).
- **Full Phone & Tablet Touch Controls ([mobile-controls-spec.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/03-design/mobile-controls-spec.md), 4/4 Approved):** Zero floating D-pad slabs! Direct water conducting with proportional fingertip-occlusion offset (`~11%` basin Z-height), native `160°` signed swirl-to-aim vortices w/ anti-bomb `0.08 s` abort, two-finger opposing inward pinch (`PINCH_DRAIN` safe) + safe-area `[VAC]` / `[OIL]` bronze seals, auto Landscape (`844×390`) + Portrait (`390×844`) aspect-fit framing, Android haptics + iOS visual pop parity, split `Desktop | Touch | All` leaderboards, and a dedicated **Mobile GPU Tier** (`DPR ≤ 1.5`, `1024²` shadows = `0.0225 m/texel` over `23 m` frustum, `PMREM` reflections, `256²` hero PBR `≤ 96 MB` VRAM, 60 FPS target).
- **Live Graphics Quality Toggle (`Balanced` | `High` | `Ultra`):** Switch presets live from the **Title Screen** (`Quality: ...`) or **Pause menu** (persisted in `localStorage`, zero reload, zero GPU texture leaks): **Balanced** (`256px` PBR, `1024` shadows, IBL water, `1.5×` DPR cap, adaptive `QualityGovernor`), **High** (`512px` PBR, `2048` shadows, `16×` N8AO, `2×` DPR cap, adaptive `QualityGovernor`), or **Ultra** (`512px` PBR, `2048²` mobile / `4096²` desktop shadows, live planar mirror water, up to `2.5×` DPR with governor locked off).
- **100% Procedural AAA Photorealism (60 FPS WebGL2 / Three.js):** Single authoritative `128×128` CPU wave solver (`Δx = 9.375 cm`, zero GPU readback stalls, adaptive CFL substepping), `HalfFloatType` HDR planar reflections, two-layer post-`N8AO` water rendering via `opaqueCopyRT`, physically shaded translucent crown-plumes, linear HDR `Bloom (1.30)` **before** **`AgX + Punchy CDL`**, horological brushed bronze (`anisotropyMap`), dark slate `0.035–0.055` linear floor (`F₀ ≈ 0.004`), 4 dramatic lighting/weather moods, and zero external downloaded assets.

---

## Live 3D Multi-Camera Explainer / Demo Theater

Watch `ANTINODE` explain itself **in real time** using the actual `128×128` wave physics engine, smooth alternate camera rails (`27°–53°` FOV), slow-motion impact emphasis (`0.30×–0.45×`), 3D world-anchored SVG leader-line callouts, and adaptive desktop/touch input badges.

- **How to launch:** **Watch Live Demo** on the Title Screen, **How It Works · Live Demo** in the Pause menu, or the top-right **`?`** button during play.
- **7 Interactive Chapters:**
  1. **The Observatory & Goal** — High establishing sweep & Sanctuary push-in
  2. **Bronze Rim Hammers** — Low macro close-up & wide paired wave chord
  3. **Rogue Spikes** — Grazing water-level shot in `0.30×` slow-mo
  4. **Cathedral Bells & Triad** — Low upward arc across swinging `I → IV → V` bells & gilded shockwave
  5. **Rankine Vortex & Bola** — 45° whirlpool tracking shot & optical current ribbon
  6. **Localized Vacuum Crater** — Side-angle rainy squall `2.6 m` implosion around the brass stylus
  7. **Oil-Film Overdrive** — Chiaroscuro twilight finale at `1.8×` wave speed
- **Playback Controls:** Click any chapter progress segment or use **`Prev` / `Pause` / `Next` / `Play Now` / `Exit`** (Keyboard: `←` / `→`, `Space`, `Esc`).

---

## Documentation Index

| Stage | Document | Description |
|---|---|---|
| **Ideation** | [proposals.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/01-ideation/proposals.md) | Initial slate of 4 radically distinct PC concepts (`CANT`, `SHEARLINE`, `ANTINODE`, `PLUMB`) |
| **Ideation** | [review-round-1.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/01-ideation/review-round-1.md) | Independent Round 1 critiques from all 4 council agents + tally & synthesis |
| **Ideation** | [revised-concept.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/01-ideation/revised-concept.md) | Final redesigned **`ANTINODE` v2.1** resolving all 24 Round 1 + 4 art-pipeline requirements |
| **Ideation** | [consensus-decision.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/01-ideation/consensus-decision.md) | Unanimous **4/4 `APPROVE`** concept consensus record & deliberation history |
| **Research** | [3d-photorealism-guide.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/02-research/3d-photorealism-guide.md) | 972-line 3D Photorealism Research & Implementation Bible (`AgX + Punchy`, HDR IBL, procedural PBR/Sobel/ORM, `N8AO`, 60 FPS budgets, `[BLOCK]` Visual Quality Gate Checklist) |
| **Design** | [game-design-document.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/03-design/game-design-document.md) | Complete Game Design Document (desktop & mobile summary, transfer functions, onboarding, enemies, bells, moods, PBR map, pipeline, spatial audio) |
| **Design** | [mobile-controls-spec.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/03-design/mobile-controls-spec.md) | Unanimously approved **v1.1 Mobile & Touch Controls Spec** (DOM-free multi-touch FSM, Landscape/Portrait math, haptics, iOS hardening, Mobile GPU Tier, 11 Vitest + 5 audit shots) |
| **Planning** | [architecture-and-swarm-plan.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/04-plans/architecture-and-swarm-plan.md) | Technical Architecture & 6-role non-overlapping Phase 2 Development Swarm Plan (Desktop + Mobile, milestones, `opaqueCopyRT`, frozen `types.ts`, QA matrix) |
| **Planning** | [plan-approval-consensus.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/04-plans/plan-approval-consensus.md) | Unanimous **4/4 `APPROVE`** ratification record for the GDD, Swarm Plan & Mobile Controls Addendum |
| **QA** | [visual-audit.md](file:///home/antigravity/Six81-dev/new-gameplay/docs/05-qa/visual-audit.md) | Automated test summary (30/30 passed), telemetry, 14-shot WebGL2 polish audit & 9-shot Explainer Theater audit |
