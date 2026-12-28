# 3D Photorealism Research & Implementation Bible (Three.js / WebGL2)

**Document Class:** Engineering Standard & Reference Architecture  
**Target Runtime:** WebGL2 / Three.js (r170–r183+ line; forward-compatible notes for `three/webgpu` & TSL)  
**Primary Goal:** Real-time 3D visuals that are perceptually indistinguishable from filmed reality at a locked **60 FPS (16.67 ms)** frame budget.

---

## Table of Contents

1. [Executive Summary: The 7 Laws of Photorealism](#1-executive-summary-the-7-laws-of-photorealism)
2. [Perceptual Foundations: Why the Human Eye Instantly Spots "Fake CG"](#2-perceptual-foundations-why-the-human-eye-instantly-spots-fake-cg)
3. [Physically-Based Lighting, Luminance Ratios & Color Science](#3-physically-based-lighting-luminance-ratios--color-science)
4. [PBR Materials & Multi-Scale Procedural Surface Authoring](#4-pbr-materials--multi-scale-procedural-surface-authoring)
5. [Real-World Geometry, Micro-Detail & Environmental Grounding](#5-real-world-geometry-micro-detail--environmental-grounding)
6. [Physical Camera Optics & Post-Processing Pipeline](#6-physical-camera-optics--post-processing-pipeline)
7. [Three.js / WebGL2 Engineering Architecture & 60 FPS Performance Budget](#7-threejs--webgl2-engineering-architecture--60-fps-performance-budget)
8. [Mandatory AAA Visual Quality Gate Checklist](#8-mandatory-aaa-visual-quality-gate-checklist)

---

## 1. Executive Summary: The 7 Laws of Photorealism

Photorealism in real-time rendering is not achieved by higher polygon counts or higher texture resolutions alone. It is achieved by obeying **physical light transport**, **real-world material entropy**, and **physical camera optics** consistently across every pixel. Breaking even one law collapses the illusion immediately.

| # | Law | Core Mandate | Typical Failure Mode |
|---|---|---|---|
| **1** | **Energy Conservation & Linear Light** | All lighting math occurs in linear scene-referred HDR space. A surface never reflects more radiant flux than it receives ($k_d + k_s \le 1$). Textures declare exact color spaces (`SRGBColorSpace` vs `NoColorSpace`). | Washed-out gray midtones, glowing matte walls, double gamma encoding. |
| **2** | **Filmic Dynamic Range & Hue Preservation** | Render into `HalfFloatType` HDR buffers. Tone map once with **AgX** (`THREE.AgXToneMapping`) paired with a calibrated contrast/CDL look so extreme highlights desaturate naturally like cinema negative film rather than clipping or skewing hue. | Plastic neon clipping, bright reds turning orange/yellow, muddy crushed shadows. |
| **3** | **Hierarchical Luminance & IBL Dominance** | Real scenes are lit by a continuous 360° HDR hemisphere (`PMREMGenerator`) plus directional/practical key lights obeying real-world EV ratios (2–5 EV contrast). Fill light is bounce light, never an unmotivated flat `AmbientLight`. | Flat "uniformly lit showroom" look, dead pitch-black shadows with zero sky/ground bounce. |
| **4** | **Zero Uniform Surfaces (Multi-Scale Entropy)** | Never ship a constant albedo or constant roughness value. Every surface carries **macro** (meter-scale staining/fade), **meso** (decimeter seams/wear), and **micro** (millimeter pores/scratches/fingerprints) breakup driven by shared height/feature fields. | "CG plastic," sterile game-engine look, obvious repeating tile grid. |
| **5** | **Beveled, Grounded, Real-World Geometry** | Model at **1 unit = 1.0 meter**. Eliminate mathematical 90° knife edges—every physical edge has a chamfer or fillet that catches a specular rim. Every prop is physically grounded with contact shadows/AO and architectural shadow gaps. | Razor-sharp wireframe edges, floating props, sterile toy-like intersections. |
| **6** | **Optical Honesty & Restrained Post-FX** | Use physical focal lengths (28–55 mm full-frame equivalent). Apply post-processing in strict **linear → tone map → sRGB** order. Mipmap bloom threshold stays strictly **`> 1.0`**. Lens flaws (CA, vignette, grain, DoF) are felt subliminally, never noticed consciously. | Glowing milky midtones, rainbow CA fringes, exaggerated tilt-shift blur, fisheye distortion. |
| **7** | **Atmospheric Depth & Subtle Motion** | Vacuum kills realism. Separate planes with height/distance exponential fog, aerial perspective desaturation, soft backlit dust motes, and subtle optical/environmental micro-motion (camera breathing, practical flicker, air drift). | Cardboard-cutout depth staging, frozen static screenshot feel during idle frames. |

> **Core Engineering Axiom:** Spend 70% of your look-development budget on **roughness response, HDR IBL, edge bevels, contact AO, and AgX exposure discipline**. These five levers determine whether a frame reads as a photograph or a 2010 tech demo.

---

## 2. Perceptual Foundations: Why the Human Eye Instantly Spots "Fake CG"

The human visual system (HVS) evolved over millions of years to parse broadband daylight reflected off weathered, curved, atmospheric solids. Its **early-vision shortcuts** detect synthetic shortcuts within **50–150 milliseconds**—before the viewer consciously critiques the image.

### 2.1 The Seven Dead Giveaways of "Fake CG"

| Fake CG Symptom | Perceptual Trigger in the HVS | Real-World Optical Reality | Engineering Fix |
|---|---|---|---|
| **1. Razor-sharp edges** | Mach-band sensitivity & edge-detection neurons expect a continuous narrow specular glint along every convex corner. | Zero physical objects possess a $0\text{ mm}$ radius; manufacturing tolerances, sanding, casting, and wear create $0.5\text{–}15\text{ mm}$ bevels that reflect the brightest lights in the room. | Mandatory chamfers/bevels on all visible convex corners + weighted face normals (or baked high-to-low normal maps). |
| **2. Flat albedo & uniform roughness** | The eye expects correlated micro-contrast and luminance variance across viewing angles (grazing Fresnel breakup). | Even brand-new anodized aluminum or fresh paint shows subtle micro-orange-peel, oxidation, handling oils, dust settle, and batch variation. | Multi-scale procedural ORM + albedo breakup; never leave `roughnessMap` unbound on hero surfaces. |
| **3. Floating contact zones** | Missing high-frequency near-field occlusion breaks monocular depth and gravity inference. | Within $0.5\text{–}15\text{ cm}$ of a resting plane, hemispherically blocked sky/bounce light drops rapidly ($1/r^2$ solid-angle occlusion), creating a tight soft umbra ring. | `N8AOPass`/`N8AOPostPass` + grounded shadow-map bias tuning + contact shadow decals/AO skirts + zero gap tolerance. |
| **4. Missing bounce light (dead shadows)** | Human scotopic/mesopic vision still reads color hue and subtle value separation in deep shadows via retinal rod-cone adaptation. | Photon inter-reflection bounces colored energy off floors, walls, and sky domes into shadow crevices (color bleeding). Unlit shadows are rarely neutral `#000000`. | HDR `PMREMGenerator` environment IBL with sky zenith, warm/cool horizon, and floor bounce tint; replace raw flat `AmbientLight` with hemisphere/IBL lighting. |
| **5. Clipped, oversaturated highlights** | Psychovisual mismatch against photographic and biological cone saturation roll-off (Bezold–Brücke hue shift & pigment bleaching). | High-luminance emitters and specular peaks progressively desaturate toward white on film stock, digital cinema sensors, and the human retina. | Linear HDR rendering + `THREE.AgXToneMapping` (calibrated with Punchy contrast) + mipmap bloom `threshold > 1.0`. |
| **6. Sterile symmetry & grid perfection** | Pre-attentive texture grouping spots identical orientations, exact collinearity, and periodic repetition instantly. | Real rooms exhibit millimeter installation tolerances, warped timber, tilted books, dust pooling unevenly, and per-part batch pigment shifts. | Deterministic jitter (`±2–15 mm`, `±0.5–4°`), instanced tint/roughness variance, non-periodic multi-scale masks, world-space triplanar/macro overlays. |
| **7. Zero atmospheric depth** | Absence of aerial perspective and optical scatter collapses stereoscopic/monocular plane separation into a flat plane. | Air molecules, humidity, and aerosols scatter light (Rayleigh/Mie), slightly lifting blacks, lowering micro-contrast, and shifting distant contrast toward the scattering haze tint. | Distance + height exponential fog, light-aligned volumetric haze cones or raymarched shafts, backlit dust motes, subtle DoF on close/macro shots. |

### 2.2 Spatial Frequency & Luminance Adaptation Principles

- **Contrast Sensitivity Function (CSF):** The human eye is maximally sensitive to luminance contrast around **2–6 cycles per visual degree** (roughly `meso` detail like panel seams, trim reveals, light pools, and furniture silhouettes). Micro-detail (`>30 cycles/deg`) matters mainly via **how it alters specular lobe width and grazing sheen**, not as sharp high-contrast pixel noise (which aliases and shimmers).
- **Luminance > Chrominance:** The visual cortex resolves **luminance edges at ~2×–3× the acuity of chromatic edges**. Getting key-to-fill value structure right in grayscale instantly carries 80% of photorealism. *Always audit hero views converted mentally or via shader to Rec. 709 luminance.*
- **Specular as Material Identity:** Albedo tells the viewer *what pigment* an object is; **roughness and Fresnel grazing intensity tell the viewer *what substance* it is** (dry clay vs damp concrete vs satin lacquer vs brushed steel).

---

## 3. Physically-Based Lighting, Luminance Ratios & Color Science

### 3.1 Physical Light Units & Exposure Value (`EV_100`)

Modern Three.js (`r155+` migrated, `r165+` physical lights mandatory/default — `useLegacyLights` removed) evaluates light attenuation using inverse-square law in physical radiometric/photometric equivalents:

- **`DirectionalLight`:** Irradiance / illuminance scale (lux-equivalent relative intensity).
- **`PointLight` / `SpotLight`:** Luminous intensity in **candela** ($\text{cd} = \text{lm} / 4\pi$ isotropic; distance falloff `decay = 2`). Never change `decay` away from `2` for photorealism—adjust intensity or fixture fill instead.
- **`RectAreaLight`:** Radiance / luminance in **nits** ($\text{cd/m}^2$). Requires `RectAreaLightUniformsLib.init()` for LTC (Linearly Transformed Cosines) integration. Note: `RectAreaLight` casts **no shadows** natively in WebGL2.

Exposure connects physical scene luminance $L$ (in $\text{cd/m}^2$) to display mid-gray ($18\%$ reflectance):

$$\text{EV}_{100} = \log_2 \left(\frac{N^2}{t}\right) = \log_2 \left(\frac{L_{\text{avg}} \cdot S}{K}\right), \quad S=100,\ K=12.5\ \text{cd}\cdot\text{s}/(\text{m}^2\cdot\text{ISO})$$

$$L_{\max} = \frac{12.5}{100} \cdot 2^{\text{EV}_{100}} \cdot \frac{1}{0.18} \approx 1.2 \cdot 2^{\text{EV}_{100}}$$

In practice for real-time WebGL2 with `HalfFloatType` (`max ≈ 65,504`, comfortable range `0.0001–1,000`), keep scene lights normalized around a **working anchor of $\text{EV}_{100} \approx 0$ to $+3$** (i.e., `1.0–8.0` linear directional irradiance) rather than literal `100,000` lux sun values to avoid half-float overflow, denormals, or bloom/SSAO precision artifacts!

#### Real-World Luminance Reference & WebGL2 Normalized Scaling

| Environment / Source | Real-World Physical Value | Relative EV Stop | Recommended WebGL2 Working Intensity (`exposure ≈ 1.0`) |
|---|---|---|---|
| Moonlit night sky | `0.1–0.3 lux` | `-6` to `-4` | Key `0.3–0.6`, IBL `0.25–0.45` |
| Candle / warm practical accent | `~12 cd` (`1850 K`) | `+1` relative | `PointLight` `1.5–4.0 cd` (`decay: 2`) |
| Moody architectural interior | `50–150 lux` | `+4` to `+6` | Key window `2.5–5.0`, IBL `0.6–1.0` |
| Practical desk lamp (`60 W` equiv.) | `65 cd` / `800 lm` (`2700–3000 K`) | `+5` | `PointLight`/`SpotLight` `6–18 cd` (`decay: 2`) |
| Bright office / gallery interior | `400–600 lux` | `+7` to `+8` | Key `3.5–6.5`, IBL `1.0–1.4` |
| Overcast outdoor daylight | `1,000–5,000 lux` | `+9` to `+11` | Sun `1.8–3.0`, IBL `1.2–1.8` |
| Direct clear sunlight (`5500–6500 K`) | `80,000–110,000 lux` | `+14` to `+15` | Sun `4.5–9.0`, Sky IBL `0.9–1.5` |
| Emissive LED / neon / bulb filament | `1,500–15,000 cd/m²` | `+10` to `+13` | `emissiveIntensity: 2.0–8.0` (triggers bloom `> 1.0`) |

### 3.2 Key-to-Fill Discipline & Color Temperature

Photorealistic drama comes from **contrast hierarchy** (Key : Fill ratio), measured in stops ($\Delta\text{EV} = \log_2(\text{Ratio})$):

| Lighting Style | Key : Fill Ratio | Stop Difference ($\Delta\text{EV}$) | Mood / Use Case |
|---|---|---|---|
| **High-Key Commercial** | `2 : 1` | `1.0 EV` | Clean product showcases, sterile labs, daylight retail |
| **Cinematic Natural** | `4 : 1` | `2.0 EV` | Architectural interiors, grounded third-person/FPS vistas |
| **Dramatic / Moody** | `8 : 1` | `3.0 EV` | Late afternoon, industrial garages, tense narrative spaces |
| **Chiaroscuro / Noir** | `16 : 1` – `32 : 1` | `4.0–5.0 EV` | Nighttime corridors, flashlight/lamp focus, hero silhouettes |

**Core Lighting Rules:**
- **Single Dominant Key:** One motivated primary light (sun through window, skylight, overhead fixture, streetlamp) establishes clear shadow direction and form modeling.
- **Warm/Cool Complementarity:** Physical scenes naturally contrast color temperatures—e.g., warm tungsten key (`2700–3200 K`) vs cool north-sky/blue ambient bounce (`6500–9000 K`), or crisp warm sun (`5200 K`) vs cool sky shadow fill (`7500–10000 K`).
- **Rim / Kicker Separation:** Place a soft grazing rim (`20–45%` of key brightness, behind at `120–155°` azimuth) to peel dark silhouettes away from shadowed backgrounds.
- **Avoid Raw `AmbientLight`:** Set `AmbientLight` to `0` (or `≤ 0.03` strictly as emergency lift). Use `PMREMGenerator` IBL + subtle `HemisphereLight` (`sky` vs `ground` bounce color) only if IBL alone lacks directional floor bounce.

#### Color Temperature Quick Table (Blackbody → Approximate Linear RGB Tint)

| Source | Kelvin (K) | Hex (sRGB Preview) | Visual Role |
|---|---|---|---|
| Candle / sodium vapor | `1800–2200 K` | `#ff9d47` | Intimate/industrial sodium practicals |
| Incandescent / warm LED | `2700–3000 K` | `#ffc58f` | Domestic interiors, lamps, cozy key |
| Halogen / golden hour | `3200–3800 K` | `#ffdcb4` | Studio key, sunset grazing beams |
| Neutral fluorescent / mid-morning | `4200–4800 K` | `#ffeedd` | Workspaces, garages, warehouses |
| Direct noon sun (D55–D65) | `5500–6500 K` | `#fff8ef` | Crisp outdoor key daylight |
| Overcast sky | `6800–7500 K` | `#ddeaff` | Soft outdoor fill, diffuse architectural light |
| Clear blue sky shadow bounce | `9000–12000 K` | `#b0d0ff` | Cool indirect shadow fill contrasting warm key |

### 3.3 Shadows: Precision, Bias & Soft Penumbra

- **`PCFShadowMap` vs `PCFSoftShadowMap`:** In modern Three.js WebGL2, `PCFShadowMap` uses a variable radius Poisson/percentage-closer kernel (controlled via `light.shadow.radius`), while `PCFSoftShadowMap` ignores `radius` and uses a fixed bilinear PCF kernel. `PCFShadowMap` with `radius = 2.0–4.0` yields softer, more tunable penumbrae at matching resolution; `PCFSoftShadowMap` is slightly sharper and rock-solid against striping. Avoid `BasicShadowMap` entirely (blocky jagged edges kill realism) and use `VSMShadowMap` only when large soft non-self-shadowing ground shadows are acceptable (VSM suffers light-bleeding on stacked overlapping occluders).
- **PCSS (Percentage-Closer Soft Shadows):** For hero lights where shadow softness must physically widen with distance from the caster, inject a custom PCSS patch (Three.js supports modifying `#include <shadowmap_pars_fragment>`) using a Poisson blocker search followed by penumbra width estimation:

$$w_{\text{penumbra}} = \frac{(d_{\text{receiver}} - d_{\text{blocker}}) \cdot w_{\text{light}}}{d_{\text{blocker}}}$$

- **Shadow Bias Calibration:**
  - `shadow.bias`: `-0.00005` to `-0.0004` (start at `-0.0001`). Excessive negative bias causes **Peter Panning** (detached floating shadows!).
  - `shadow.normalBias`: `0.015` to `0.04` meters (proportional to world meters/texel!). Normal bias pushes lookup samples along the surface normal, virtually eliminating shadow acne on curved geometry without detaching base contacts.
- **Tight Shadow Frustum:** Every extra meter of shadow camera width wastes texels quadratically. Target **`≤ 0.01–0.025 m/texel`** (`1–2.5 cm/texel`) for hero interiors/props. For large outdoor terrains, use **Cascaded Shadow Maps (`three/examples/jsm/csm/CSM.js`)** with 3–4 cascades (logarithmic split lambda `0.6–0.8`).

### 3.4 Atmospheric Depth: Volumetric Light Shafts & Height/Distance Fog

Air is a participating medium. Add depth layering via two lightweight WebGL2 mechanisms:

1. **Height-Attenuated Exponential Distance Fog (GLSL):**  
   Standard `THREE.FogExp2` is uniform vertically, flattening indoor floors and mountain bases. Integrate density decaying exponentially with altitude $h(t) = y_0 + t \cdot d_y$:

$$\tau = \int_0^D \sigma_0 e^{-y(t)/H}\,dt = \sigma_0 e^{-y_0/H} \cdot \frac{1 - e^{-D d_y / H}}{d_y / H}, \quad T = e^{-\tau}$$

```glsl
// Height-exponential fog factor (avoid division by zero when ray is flat)
float computeHeightFog(vec3 camPos, vec3 worldPos, float density, float heightFalloff) {
  vec3 ray = worldPos - camPos;
  float dist = length(ray);
  float dy = ray.y;
  float base = density * exp(-camPos.y * heightFalloff);
  float integral = (abs(dy) > 1e-4)
    ? (1.0 - exp(-dy * heightFalloff)) / (dy * heightFalloff)
    : 1.0;
  float opticalDepth = base * dist * integral;
  return clamp(1.0 - exp(-opticalDepth), 0.0, 1.0);
}
```
   Tint fog toward the horizon scattering color (**slightly desaturated, slightly cooler in shade or warmer toward the sun via Henyey–Greenstein lobe**):

$$p_{\text{HG}}(\cos\theta, g) = \frac{1}{4\pi} \cdot \frac{1 - g^2}{(1 + g^2 - 2g\cos\theta)^{3/2}}, \quad g \in [0.55,\ 0.80]$$

2. **Volumetric God Rays / Light Shafts:**
   - **Budget Option (0.2–0.4 ms):** Placed volumetric cone/box meshes along window shafts or spotlights using additive/alpha custom GLSL fading by Fresnel edge (`pow(abs(dot(N, V)), 2.2)`), distance falloff, and scene depth-buffer soft fade (`smoothstep(0.0, 1.2, sceneDepth - fragDepth)`), modulated by slow scrolling 3D/2D dust noise.
   - **Hero Option (1.0–2.2 ms):** Half-resolution depth-aware raymarched shadow-map sampling (16–24 steps) jittered per-pixel with **Interleaved Gradient Noise (IGN)** (`fract(52.9829189 * fract(dot(uv, vec2(0.06711056, 0.00583715))))`) + bilateral spatial blur.

### 3.5 Procedural HDR IBL Architecture (`PMREMGenerator`)

Real-time PBR lives or dies by its **Prefiltered Mipmapped Radiance Environment Map (PMREM)**. Three.js's `PMREMGenerator` converts an equirectangular HDR texture or cube scene into a `cubeUV` atlas filtered with GGX importance sampling (using **Heitz 2018 Visible Normal Distribution Function — VNDF** sampling on sharp roughness levels in modern Three.js to suppress bright firefly ringing!).

**Critical Pitfall with `PMREMGenerator.fromScene()`:**
- `fromScene()` renders a 6-face cube using an internal camera **without** an external renderer tonemapper—good for simple emissive studio softboxes (`intensity > 1.0`), **but** it lacks custom dynamic-range gradients unless you explicitly author linear un-tonemapped `MeshBasicMaterial` panels with HDR RGB values (`color.multiplyScalar(4.0–25.0)`).
- For architectural, exterior, or photographic studio control with guaranteed smooth gradients and zero geometry overhead, **synthesize a linear `HalfFloatType` / `FloatType` equirectangular `DataTexture` directly in code**, set `texture.mapping = THREE.EquirectangularReflectionMapping` and `texture.colorSpace = THREE.LinearSRGBColorSpace`, and pass it into `pmrem.fromEquirectangular(hdrTex)`.

```typescript
import * as THREE from 'three';

interface SoftboxSpec {
  dir: THREE.Vector3; // normalized unit direction toward panel
  width: number;      // radians half-width
  height: number;     // radians half-height
  color: [number, number, number]; // linear HDR RGB (e.g. [18, 16, 14])
  softness: number;   // edge feather 0.05..0.5
}

/**
 * Generates a linear HDR equirectangular DataTexture and bakes a GGX PMREM map.
 * Dispose the returned source DataTexture immediately after baking to save VRAM.
 */
export function buildProceduralStudioPMREM(
  renderer: THREE.WebGLRenderer,
  panels: SoftboxSpec[],
  width = 512,
  height = 256,
): THREE.Texture {
  const data = new Float32Array(width * height * 4);
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const pUp = new THREE.Vector3();

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const phi = (1.0 - v) * Math.PI; // 0 = zenith (+Y), PI = nadir (-Y)
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2.0;
      dir.set(sinPhi * Math.cos(theta), cosPhi, sinPhi * Math.sin(theta));

      // Base physical hemisphere: cool sky zenith, warm neutral horizon, muted floor bounce
      const skyMask = THREE.MathUtils.smoothstep(dir.y, -0.05, 0.35);
      const horizonBand = Math.exp(-Math.pow((dir.y - 0.03) / 0.14, 2.0));
      let r = THREE.MathUtils.lerp(0.11, 0.42, skyMask) + 0.35 * horizonBand;
      let g = THREE.MathUtils.lerp(0.10, 0.56, skyMask) + 0.32 * horizonBand;
      let b = THREE.MathUtils.lerp(0.09, 0.88, skyMask) + 0.28 * horizonBand;

      // Directional HDR softbox / skylight panels
      for (const box of panels) {
        const forward = box.dir;
        if (dir.dot(forward) <= 0.0) continue;
        right.crossVectors(Math.abs(forward.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : up, forward).normalize();
        pUp.crossVectors(forward, right).normalize();

        // Project onto tangent plane of the light card
        const denom = Math.max(dir.dot(forward), 1e-4);
        const lx = Math.abs(dir.dot(right) / denom);
        const ly = Math.abs(dir.dot(pUp) / denom);
        const edgeX = 1.0 - THREE.MathUtils.smoothstep(lx, box.width * (1.0 - box.softness), box.width);
        const edgeY = 1.0 - THREE.MathUtils.smoothstep(ly, box.height * (1.0 - box.softness), box.height);
        const mask = edgeX * edgeY;
        r += box.color[0] * mask;
        g += box.color[1] * mask;
        b += box.color[2] * mask;
      }

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const hdrEquirect = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  hdrEquirect.mapping = THREE.EquirectangularReflectionMapping;
  hdrEquirect.colorSpace = THREE.LinearSRGBColorSpace;
  hdrEquirect.magFilter = THREE.LinearFilter;
  hdrEquirect.minFilter = THREE.LinearFilter;
  hdrEquirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(hdrEquirect);

  hdrEquirect.dispose();
  pmrem.dispose();
  return envRT.texture; // Caller owns envRT.texture; dispose on scene teardown!
}
```
> **Pro Tip:** Use **one crisp directional HDR softbox** (`intensity: 12–28`) matched to your scene key light azimuth + **one large cool broad fill strip** (`intensity: 1.8–3.5`) + **one crisp narrow rim strip** (`intensity: 6–12`). For interiors, add a dark room-wall horizon attenuation band (`0.08–0.18`) so chrome and glass reflect authentic contrast instead of an empty white sphere! Also use `scene.environmentIntensity` (`0.6–1.4`, available in modern Three.js) to balance IBL against directional keys globally.

### 3.6 Tone Mapping & Color Science: AgX vs ACES Filmic

| Criterion | `THREE.ACESFilmicToneMapping` | `THREE.AgXToneMapping` (Blender 4.0+ / Three.js r160+) |
|---|---|---|
| **Highlight Hue Behavior ("Notorious Six")** | Skews saturated bright lights (`red → orange/yellow`, `blue → violet/cyan`, `magenta → pink/salmon`) due to per-channel shoulder clipping prior to desaturation. | Rotates and insets primaries *before* applying the sigmoid log curve, then rotates back out—bright highlights **progressively desaturate smoothly toward white**, matching physical **ARRI Alexa / film stock** roll-off. |
| **Dynamic Range Headroom** | Good (`~16 stops`), steeper toe and shoulder. | Wider gentle roll-off (`~16.5+ stops`, `EV -12.47` to `+4.02` relative to mid-gray `0.18`). |
| **Default Contrast & Saturation** | Punchier out-of-the-box; richer midtone blacks, sometimes harsher shadows. | **Deliberately lower default contrast & slightly muted chroma** (designed as a neutral grading base). |
| **Emissive Signage / Fire / Sun Glints** | Tends to turn orange-yellow/clip harshly. | Holds luminous fiery cores transitioning smoothly into creamy incandescent white. |
| **Recommendation** | Legacy compatibility or stylized high-contrast looks matching existing ACES LUTs. | **Mandatory production default** for all photorealistic scenes—**always paired with a contrast/CDL "Punchy" grade.** |

#### Calibrating `AgX` to Avoid Flatness (`AgX + Punchy` Look)

Because bare `AgX` uses a neutral display curve, always pair it with:
1. **`renderer.toneMappingExposure`:** Start at **`1.0`**, dial into **`0.95–1.35`** so key sunlit whites land around `0.82–0.92` display luminance without crushing shadow detail (`≥ 0.02–0.04`).
2. **Post-AgX ASC CDL / "Punchy" Look (matches Blender 4.0 `AgX - Punchy`):** Apply in **display-linear space immediately after AgX tone mapping** and **before sRGB output encoding**:
   - `slope = 1.0` (or `0.98–1.05` subtle warm/cool push)
   - `offset = 0.0` (avoid raising black floor unless emulating dusty film)
   - `power = 1.35` (tightens shadows & midtone punch; tune `1.20–1.40`)
   - `saturation = 1.20–1.35` (restores vibrant color purity lost in AgX's neutral inset)

```glsl
// Display-linear AgX "Punchy" CDL look (apply AFTER AgX sigmoid, BEFORE linear->sRGB!)
vec3 applyAgXPunchyLook(vec3 agxLinear, float power, float saturation) {
  const vec3 LW = vec3(0.2126, 0.7152, 0.0722); // Rec. 709 luminance weights
  vec3 c = max(agxLinear, vec3(0.0));
  c = pow(c, vec3(power));                       // Blender Punchy default = 1.35
  float luma = dot(c, LW);
  c = max(mix(vec3(luma), c, saturation), vec3(0.0)); // Blender Punchy sat = 1.2–1.4
  return clamp(c, 0.0, 1.0);
}
```
> **Strict Rule:** Never let **both** `WebGLRenderer` and `EffectComposer` apply tone mapping or sRGB encoding! When using `EffectComposer` with `ToneMappingEffect`, set `renderer.toneMapping = THREE.NoToneMapping;` and leave `OutputPass` / `ToneMappingEffect` to run **once** at the end of the HDR linear chain.

### 3.7 Mandatory Linear-to-Display Pipeline Order

```mermaid
flowchart LR
    A["Scene Render Pass\n(Linear HDR, HalfFloatType)"] --> B["Linear HDR Effects\n(N8AO, Volumetric Shafts, Exposure)"]
    B --> C["Mipmap Bloom Pass\n(Threshold > 1.0, Linear HDR)"]
    C --> D["Tone Mapping Pass\n(AgX + Punchy CDL Look)"]
    D --> E["Output sRGB Encoding\n(IEC 61966-2-1 Transfer)"]
    E --> F["Display Optics Pass\n(Subtle CA, Vignette, Film Grain)"]
```

**Why order is non-negotiable:**
- **Bloom before Tone Mapping** guarantees only physically super-white emitters (`> 1.0` linear HDR) bloom—never bright white paper or UI midtones (`0.85`).
- **SSAO/N8AO before Tone Mapping** operates on physical linear radiance (ideally weighting indirect/ambient irradiance more strongly than direct sunlight, though screen-space multiply on pre-bloom linear HDR is effective when strength is tuned carefully).
- **Film Grain & Vignette after sRGB Encoding** simulate perceptual silver-halide grain density and optical corner roll-off uniformly in display-referred tonal space.

---

## 4. PBR Materials & Multi-Scale Procedural Surface Authoring

### 4.1 Energy Conservation, Microfacet BRDF & Physical Sanity Bounds

Three.js's `MeshStandardMaterial` / `MeshPhysicalMaterial` implements the **Cook–Torrance microfacet specular BRDF** combined with Lambertian (or sheen/clearcoat layered) diffuse:

$$f_r(\mathbf{l}, \mathbf{v}) = (1 - F)(1 - m)\frac{\mathbf{a}}{\pi} + \frac{D_{\text{GGX}}(\mathbf{n}\cdot\mathbf{h},\alpha)\,G_{\text{Smith}}(\mathbf{n}\cdot\mathbf{l},\mathbf{n}\cdot\mathbf{v},\alpha)\,F_{\text{Schlick}}(\mathbf{v}\cdot\mathbf{h}, F_0)}{4(\mathbf{n}\cdot\mathbf{l})(\mathbf{n}\cdot\mathbf{v})}$$

where $\alpha = r^2$ (Disney perceptually linear roughness remapping so `roughness = 0.5` feels visually halfway between mirror `0.0` and matte `1.0`).

- **Dielectrics (`metalness = 0.0`):** Conduct no electric current; reflect uncolored specular light via $F_0 = \left(\frac{n - 1}{n + 1}\right)^2$ (`0.02–0.08`, default plastic/paint/wood/stone `0.04`, water `0.02`, glass `0.04`, diamond `0.17`). Diffuse carries the pigment.
- **Conductors / Metals (`metalness = 1.0`):** Absorb all refracted light (diffuse $= 0$); **specular $F_0$ is tinted by `baseColor`!** Values in sRGB should lie bright (`0.65–0.98` linear / `#d0d0d0`–`#fafafa` sRGB for bare aluminum/silver/chrome; tinted saturated bases for gold/copper/brass). Avoid mid-range fractional metalness (`0.2–0.8`) except at **transition edges** (thin dust layer, rust border, micro-scratched paint chip).

#### Physical Albedo Sanity Bounds (Never Break These!)

| Surface Class | Linear Luminance Bounds | sRGB Hex Approx. | Why |
|---|---|---|---|
| Darkest real pigment (soot, fresh charcoal, matte black velvet) | `0.02 – 0.05` | `#282828 – #3f3f3f` | `#000000` swallows bounce light and breaks form/AO readability. |
| Dark painted wood, asphalt, rubber | `0.04 – 0.12` | `#383838 – #626262` | Leaves room for contact shadows to darken *below* the material! |
| Midtone concrete, stone, soil, weathered steel | `0.18 – 0.45` | `#767676 – #b3b3b3` | Real-world mid-reflectance anchors natural exposure. |
| White painted plaster, paper, ceramic | `0.65 – 0.82` | `#d2d2d2 – #e9e9e9` | Pure `#ffffff` (`1.0`) reflects 100% energy, nuking highlight contrast. |
| Fresh snow (brightest natural dielectric) | `0.81 – 0.86` | `#e8e8e8 – #f0f0f0` | Still absorbs ~15% of incident light. |
| Bare metals (sRGB `baseColor` = $F_0$) | `0.50 – 0.98` | `#bcbcbc – #fdfdfd` | Dark bare metals only exist when heavily oxidized/patinated. |

### 4.2 Strict Color Space & Packed ORM Channel Standard

| Texture Map | Three.js Property | Required `colorSpace` | Channel / Encoding Rule |
|---|---|---|---|
| Albedo / Base Color | `map` | `THREE.SRGBColorSpace` | sRGB RGB; **zero baked shadows or AO** (use `aoMap` separately!). |
| Emissive | `emissiveMap` | `THREE.SRGBColorSpace` | Linear glow scaled by `emissiveIntensity` (`> 1.0` for bloom). |
| Ambient Occlusion | `aoMap` | `THREE.NoColorSpace` | **ORM `R` channel** (linear `0..1`). **Three.js r152+ uses `uv1`** (formerly `uv2`!). |
| Roughness | `roughnessMap` | `THREE.NoColorSpace` | **ORM `G` channel** (linear `0..1`). Set scalar `material.roughness = 1.0`! |
| Metalness | `metalnessMap` | `THREE.NoColorSpace` | **ORM `B` channel** (linear `0..1`). Set scalar `material.metalness = 1.0`! |
| Tangent-Space Normal | `normalMap` | `THREE.NoColorSpace` | OpenGL convention **`+X` right, `+Y` up, `+Z` out**! (Flip `G` if importing DirectX maps!) |
| Height / Displacement | `displacementMap` / `bumpMap` | `THREE.NoColorSpace` | Linear scalar `[0, 1]`. |

> **Three.js Channel Multiplication Trap:** Three.js multiplies `material.roughness *= roughnessMap.g` and `material.metalness *= metalnessMap.b`. If you author a calibrated ORM map covering `0.35–0.85` roughness and accidentally leave `roughness: 0.5`, your actual runtime roughness collapses to `0.175–0.425` (everything turns wet plastic!). **Always set `roughness: 1.0` and `metalness: 1.0` whenever binding packed ORM maps.**

### 4.3 `MeshPhysicalMaterial` Full Engineering Reference

Use `MeshStandardMaterial` for ordinary opaque solids (`walls`, `rocks`, `wood planks` with no lacquer). Upgrade to `MeshPhysicalMaterial` **selectively** for materials needing dielectric layering, refraction, grazing fuzz, or directional highlights (it compiles a heavier fragment shader!).

| Property | Range | Real-World Intent | GPU Cost | Key Parameter Rule |
|---|---|---|---|---|
| `ior` | `1.0 – 2.33` | Refractive index (computes $F_0$ automatically when `specularIntensity = 1`). | Free | Water `1.333`, glass `1.50–1.52`, clear plastic `1.49`, sapphire `1.77`, diamond `2.42`. |
| `specularIntensity` / `specularColor` | `0–1` / RGB | Scales/tints dielectric $F_0$ without changing metalness. | Low | Lower (`0.25–0.5`) for ultra-matte chalk/cloth/porous stone. |
| `clearcoat` / `clearcoatRoughness` | `0–1` / `0.02–0.35` | Secondary dielectric lacquer/varnish layer over wood, carbon fiber, car paint, wet surfaces. | Low–Med | Car paint: `clearcoat: 1.0`, `clearcoatRoughness: 0.04–0.12`. Uses its own `clearcoatNormalMap` (smooth orange peel!). |
| `sheen` / `sheenRoughness` / `sheenColor` | `0–1` / `0.25–0.85` / RGB | Charlie micro-fiber grazing retro-reflection for velvet, linen, upholstery, dusty surfaces. | Low | Fabric: `sheen: 0.65–1.0`, `sheenRoughness: 0.5–0.8`, slightly brighter/desaturated tint than albedo. |
| `transmission` / `thickness` | `0–1` / `0–∞` (m) | True refractive background pass + Beer–Lambert internal volume absorption (`attenuationColor`, `attenuationDistance`). | **High** (extra opaque render pass!) | Keep transmitted meshes on minimum draw count. Glass panes `thickness: 0.008–0.02`, solid jars/blocks `0.05–0.4`. Set `transparent: false`! |
| `dispersion` *(r166+)* | `0.0 – 5.0` | Chromatic Abbe dispersion through refractive glass/crystal/gems. | Med–High | Subtle glass `0.2–0.8`; crystal/prisms `1.5–4.0`. |
| `anisotropy` / `anisotropyRotation` | `0–1` / `0–2π` rad | Elongated directional microfacet lobes for brushed steel, vinyl records, milled aluminum, silk, hair. | Med | Brushed stainless `0.45–0.75`. Requires valid **vertex tangents** (`geometry.computeTangents()`) or `anisotropyMap` direction! |
| `iridescence` / `iridescenceIOR` / `iridescenceThicknessRange` | `0–1` / `1.0–2.3` / `[100, 400]` nm | Thin-film interference (soap bubbles, oil slicks, anodized titanium, beetle shells). | Low–Med | Oil sheen on wet asphalt: `iridescence: 0.35`, `IOR: 1.3`, range `[120, 480]`. |
| **Subsurface Scattering (SSS Approx.)** | Custom GLSL | Wax, skin, jade, leaves, frosted acrylic, marble thin edges. | Low | Inject wrap diffuse + view-dependent back-scatter in `onBeforeCompile` (see snippet below). |

```glsl
// Fast view-dependent translucency / subsurface back-scatter approximation
// Add to outgoingLight inside #include <lights_fragment_end> (onBeforeCompile)
vec3 transLightDir = normalize(directLightDir + normal * distortion); // distortion: 0.25..0.5
float transDot = pow(clamp(dot(viewDir, -transLightDir), 0.0, 1.0), power); // power: 2.5..5.0
float wrap = clamp((dot(normal, directLightDir) + 0.45) / 1.45, 0.0, 1.0);
vec3 sss = directLightColor * scatterColor * (transDot * thicknessMask + wrap * 0.15) * scale;
reflectedLight.directDiffuse += sss;
```

### 4.4 Calibrated Real-World Material Preset Library

| Material | Albedo (sRGB Hex) | `metalness` | `roughness` Range | Key Physical Extensions |
|---|---|---|---|---|
| **Brushed Stainless Steel** | `#d6d8da` | `1.0` | `0.24 – 0.42` | `anisotropy: 0.65`, fine directional linear normal grooves |
| **Dark Anodized Aluminum** | `#3a3d42` | `0.88 – 0.96` | `0.28 – 0.45` | Slight edge wear revealing `#d2d6dc` bright metal (`roughness: 0.18`) |
| **Automotive Metallic Paint** | `#1c3552` | `0.35 – 0.55` | `0.26 – 0.38` | `clearcoat: 1.0`, `clearcoatRoughness: 0.04`, subtle orange-peel normal |
| **Aged Cast Concrete** | `#9a968f` | `0.0` | `0.78 – 0.96` | `specularIntensity: 0.35`, porosity pits (Worley) + tie-rod holes + damp base |
| **Oiled Walnut Timber** | `#5e3e28` | `0.0` | `0.34 – 0.62` | `clearcoat: 0.32`, `clearcoatRoughness: 0.25`, grain streaks aligned to UV |
| **Wet Asphalt (After Rain)** | `#383a3e` | `0.0` | Dry `0.82` / Wet `0.04` | Puddle height mask + porosity darkening ($a^{1.8}$) + subtle oil iridescence |
| **Architectural Clear Glass** | `#f4faf8` | `0.0` | `0.02 – 0.06` | `transmission: 0.96`, `ior: 1.52`, `thickness: 0.015`, subtle smudge roughness |
| **Woven Charcoal Upholstery** | `#45474b` | `0.0` | `0.85 – 0.98` | `sheen: 0.85`, `sheenRoughness: 0.65`, `sheenColor: '#8d9299'`, weave normal |
| **Matte Painted Drywall** | `#dad6ce` | `0.0` | `0.74 – 0.92` | `specularIntensity: 0.4`, subtle roller stipple micro-normal (`0.04–0.08` amp) |
| **Aged Brass / Hardware** | `#c9a255` | `0.95 – 1.0` | `0.18 – 0.55` | Crevice tarnish (`#4f442e`, `metalness: 0.3`, `roughness: 0.78`) driven by AO |

### 4.5 Multi-Scale Breakup & Environmental Weathering Formulas

Every hero asset should combine **three distinct frequency octaves**:

| Scale Tier | Physical Feature Size | UV / World Scale | Example Features | Primary Channels Affected |
|---|---|---|---|---|
| **Macro** | `1.5 – 10.0 m` | World-space triplanar / vertex attribute | Sun bleaching, roof leaks, moisture gradients, dirt splash zones, room grime | Albedo value/hue, Roughness macro offset |
| **Meso** | `0.10 – 0.80 m` | Base tileable PBR (`1–2 m/tile`) | Panel seams, brick courses, wood planks, concrete formwork, weld lines, dents | Normal, AO, Height, Albedo, Metalness |
| **Micro** | `0.002 – 0.03 m` | Detail map (`4×–16×` base UV) | Grain pores, paint orange peel, brushed lines, paper fibers, scratches, smudges | Micro Normal (**RNM blended**!), Roughness (`±0.08–0.22`) |

#### Reoriented Normal Mapping (RNM) — Never Average RGB Normals!

Linearly averaging `(n1 + n2) * 0.5` flattens slope magnitudes and destroys crisp relief. Use **RNM** to reorient the micro-detail normal into the tangent frame of the base meso normal:

```glsl
vec3 blendRNM(vec3 n1, vec3 n2) {
  vec3 t = n1 + vec3(0.0, 0.0, 1.0);
  vec3 u = n2 * vec3(-1.0, -1.0, 1.0);
  return normalize(t * dot(t, u) / t.z - u);
}
```

#### Procedural Surface Imperfection Formulas

1. **Edge Wear Mask:** Combine convex curvature $\kappa \in [0,1]$ (or edge-proximity height) with high-frequency chipping noise $N$:
   $$w_{\text{edge}} = \text{smoothstep}(0.48,\ 0.72,\ \kappa + (N - 0.5) \cdot 0.45)$$
   Blend exposed substrate (`metalness → 1.0`, brighter albedo, `roughness → 0.22–0.38`) with intact paint/coat.
2. **Crevice Grime / Cavity Dirt:** Drive grime accumulation from inverted baked AO $(1 - \text{AO})$ modulated by directional noise:
   $$g_{\text{crevice}} = \text{smoothstep}(0.25,\ 0.78,\ (1 - \text{AO}) \cdot (0.6 + 0.8 N))$$
   Grime **always darkens albedo**, lowers `metalness → 0`, and pushes `roughness → 0.88–0.98`.
3. **Dust Settling (World-Up Normal):** Surfaces facing upward accumulate fine pale matte dust where sheltered from wind/foot traffic:
   $$d_{\text{dust}} = \text{smoothstep}(0.45,\ 0.90,\ \mathbf{n}_w \cdot \hat{\mathbf{y}}) \cdot \text{clamp}(N_{\text{macro}}, 0.0, 1.0)$$
4. **Fingerprints / Handling Oils (Hero Props):** Low-contrast whorled ridge noise (`0.02–0.05 m` scale) **mostly in the `roughness` channel**: drops matte plastic/anodized metal roughness by `0.15–0.32` with almost zero albedo change! Only visible at **grazing Fresnel angles**.
5. **Wetness / Porosity Darkening (Puddles & Rain):** Water fills microscopic pores, causing multiple internal bounces (darkening diffuse) while forming a mirror dielectric skin on top:
   $$\mathbf{a}_{\text{wet}} = \mathbf{a}^{1.0 + 1.0 \cdot p_{\text{porosity}} \cdot w}, \quad r_{\text{wet}} = \text{mix}(r,\ 0.04,\ \text{smoothstep}(0.2, 0.85, w)), \quad F_{0,\text{wet}} = \text{mix}(F_0,\ 0.02,\ w)$$

### 4.6 Complete Procedural PBR Texture Generation Algorithms

Single-layer Perlin/Value noise looks unmistakably blobby and synthetic. Author **seamless tileable** textures from **one shared feature/height field** so `BaseColor`, `Height`, `Roughness`, `AO`, `Metalness`, and `Normal` stay pixel-aligned with zero parallax mismatch.

#### Core Building Blocks (TypeScript Reference Implementation)

```typescript
/** Seamless periodic 2D hash returning deterministic pseudo-random [0, 1) */
function hash2i(ix: number, iy: number, periodX: number, periodY: number, seed: number): number {
  const px = ((ix % periodX) + periodX) % periodX;
  const py = ((iy % periodY) + periodY) % periodY;
  let h = Math.imul(px, 374761393) ^ Math.imul(py, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Seamless anisotropic Value Gradient Noise on [0, periodX) x [0, periodY) */
export function tileableNoise(
  u: number, v: number,
  periodX: number, periodY = periodX, seed = 1337,
): number {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fade(fx);
  const sy = fade(fy);

  const gradDot = (ix: number, iy: number, dx: number, dy: number): number => {
    const angle = hash2i(ix, iy, periodX, periodY, seed) * Math.PI * 2.0;
    return Math.cos(angle) * dx + Math.sin(angle) * dy;
  };

  const n00 = gradDot(x0, y0, fx, fy);
  const n10 = gradDot(x0 + 1, y0, fx - 1, fy);
  const n01 = gradDot(x0, y0 + 1, fx, fy - 1);
  const n11 = gradDot(x0 + 1, y0 + 1, fx - 1, fy - 1);
  return lerp(lerp(n00, n10, sx), lerp(n01, n11, sx), sy) * 0.5 + 0.5;
}

/** Seamless FBM (Fractional Brownian Motion) with integer-doubling octaves */
export function tileableFBM(
  u: number, v: number,
  basePeriod = 4, octaves = 5, gain = 0.5, seed = 1337,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    // Integer period ensures exact seamless wrap; offset breaks grid alignment
    sum += tileableNoise(u + i * 0.173, v + i * 0.319, period, period, seed + i * 97) * amp;
    norm += amp;
    amp *= gain;
    period *= 2;
  }
  return sum / norm;
}

/** Seamless Worley / Voronoi cellular noise: returns { f1, edge: f2 - f1, cellId } */
export function tileableWorley(u: number, v: number, cells: number, seed = 4242) {
  const x = u * cells;
  const y = v * cells;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  let f1 = 1e9;
  let f2 = 1e9;
  let cellId = 0;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const ix = cx + ox;
      const iy = cy + oy;
      const px = ix + hash2i(ix, iy, cells, cells, seed);
      const py = iy + hash2i(ix, iy, cells, cells, seed + 17);
      const dx = px - x;
      const dy = py - y;
      const d = Math.hypot(dx, dy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        cellId = hash2i(ix, iy, cells, cells, seed + 53);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { f1, edge: f2 - f1, cellId };
}

/** Double Domain Warping (Quilez pattern) for organic stone, plaster, oil & wood flow */
export function tileableDomainWarp(u: number, v: number, basePeriod = 4, strength = 0.08, seed = 99): number {
  const qx = tileableFBM(u, v, basePeriod, 4, 0.5, seed) - 0.5;
  const qy = tileableFBM(u + 0.52, v + 0.13, basePeriod, 4, 0.5, seed + 11) - 0.5;
  const rx = tileableFBM(u + qx * strength, v + qy * strength, basePeriod, 4, 0.5, seed + 29) - 0.5;
  const ry = tileableFBM(u + qy * strength + 0.31, v + qx * strength + 0.77, basePeriod, 4, 0.5, seed + 47) - 0.5;
  return tileableFBM(u + rx * strength * 1.4, v + ry * strength * 1.4, basePeriod * 2, 5, 0.5, seed + 71);
}

/** Seamless directional brushed metal / timber streak noise via anisotropic periods */
export function directionalStreak(
  u: number, v: number,
  periodU = 2, periodV = 128, octaves = 3, seed = 777,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = periodU;
  let py = periodV;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise(u + i * 0.11, v + i * 0.27, px, py, seed + i * 53) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

/** Exact Sobel 3x3 Height-to-Tangent-Space Normal (+Y Up / OpenGL) with wrap-around */
export function heightToNormalSobel(
  heightField: Float32Array,
  size: number,
  physicalDepthMeters: number,
  tileWidthMeters: number,
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightField[wy * size + wx];
  };

  // True physical slope factor: dH/dU where U spans tileWidthMeters across `size` texels
  // Sobel kernel sums have gain = 8; texel spacing = tileWidthMeters / size.
  const strength = (physicalDepthMeters / (tileWidthMeters / size)) / 8.0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1), tc = sample(x, y - 1), tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y),                             mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1), bc = sample(x, y + 1), br = sample(x + 1, y + 1);

      const dX = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      // Note: image row y increases downward, tangent +Y points upward
      const dY = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

      let nx = -dX * strength;
      let ny =  dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen; ny *= invLen; nz *= invLen;

      const idx = (y * size + x) * 4;
      out[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

/** Linear ORM packer: R=AO, G=Roughness, B=Metalness (all linear [0, 1]) */
export function packORMTexture(
  ao: Float32Array, roughness: Float32Array, metalness: Float32Array, size: number,
): THREE.DataTexture {
  const rgba = new Uint8Array(size * size * 4);
  const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < size * size; i++) {
    rgba[i * 4]     = clamp255(ao[i]);
    rgba[i * 4 + 1] = clamp255(roughness[i]);
    rgba[i * 4 + 2] = clamp255(metalness[i]);
    rgba[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
```
> **Note on Anisotropic Directional Streaks:** For brushed steel or wood fibers, evaluate `tileableFBM` with independent integer `periodX` and `periodY` (e.g., `periodX = 2, periodY = 128` for horizontal brushed steel) so the seam wraps cleanly on both axes!

#### Roughness Remapping & Cavity AO from Height

- **Local Cavity AO:** Compute a blurred box mean $\bar{h}_r$ over radius `r = 2..6` texels; crevices lie below their neighborhood:
  $$\text{AO} = \text{clamp}\left(1.0 - \max(0,\ \bar{h}_r - h) \cdot k_{\text{ao}},\ 0.25,\ 1.0\right)$$
- **Specular Anti-Aliasing (Toksvig / Variance Roughness Mapping):** When high-frequency normal maps are mipmapped downward, averaging normals shrinks their average length $|\bar{\mathbf{n}}| < 1$, turning rough micro-facets into shimmering mirror surfaces at distance! Either:
  1. Enable **anisotropic filtering** (`tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())`) on all tiled albedo/ORM/normal maps.
  2. When pre-generating normal map mip chains, fold normal variance into roughness using the **Toksvig correction**:
     $$\alpha_{\text{new}}^2 = \alpha^2 + \frac{1 - |\bar{\mathbf{n}}|}{|\bar{\mathbf{n}}|}$$
     (clamping `roughness_new ≤ 1.0`). Even a single-line GLSL `dFdx/dFdy` geometric specular AA term eliminates grazing sparkle on curved metallic bevels:
     ```glsl
     // Kaplanyan-Hill geometric specular anti-aliasing
     vec3 dndu = dFdx(normal);
     vec3 dndv = dFdy(normal);
     float variance = 0.25 * (dot(dndu, dndu) + dot(dndv, dndv));
     float kernelRoughness2 = min(2.0 * variance, 0.18);
     roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + kernelRoughness2, 0.0, 1.0));
     ```

---

## 5. Real-World Geometry, Micro-Detail & Environmental Grounding

### 5.1 Mandatory Edge Bevels & Chamfers

Zero real-world machined or architectural edges have a mathematical `0.0 mm` radius. A beveled corner transforms dead black-to-white polygonal steps into **continuous gleaming rim highlights** that instantly sell material solidity and physical scale.

| Object Class | Physical Bevel Radius (Meters) | Segment Count | Normal Strategy |
|---|---|---|---|
| Machined steel, optics, precision tools | `0.0005 – 0.0015 m` (`0.5–1.5 mm`) | `1` chamfer or `2` | Weighted face normals |
| Consumer electronics, laptops, weapons | `0.0015 – 0.003 m` (`1.5–3 mm`) | `2–3` fillet | Weighted face normals |
| Furniture, doors, cabinetry, trim | `0.002 – 0.006 m` (`2–6 mm`) | `2` fillet | Weighted face normals |
| Interior drywall corners, concrete columns | `0.004 – 0.010 m` (`4–10 mm`) | `1–2` chamfer | Weighted normals / baked |
| Exterior masonry, stone sills, curbs | `0.010 – 0.035 m` (`10–35 mm`) | `2` irregular | Sculpted/noise-displaced bevel |
| Hero background props (>10 m away) | Min `0.008–0.015 m` (at least `1.5 px` wide!) | `1` chamfer | Weighted face normals |

> **Why Weighted Normals Matter:** Default smooth shading across a beveled cube bends normals across the large flat face, making it look like an inflated pillow! Weight vertex normals by **face area** (or use split hard angles `> 60°` plus beveled edge loops) so flat planes remain optically crisp and mirror-straight while bevel strips bend smoothly from face to face.

### 5.2 True Physical Scale Metrics (`1 unit = 1.0 meter`)

Accurate scale governs depth perception, perspective convergence, shadow frustums, camera DoF, and fog density simultaneously:

| Reference Element | Exact Real-World Metric (Meters) |
|---|---|
| Standing human eye height | `1.60 – 1.72 m` (default FPS/first-person: `1.65 m`) |
| Seated human eye height | `1.18 – 1.25 m` |
| Standard interior door | `0.85 – 0.92 m` wide × `2.05 – 2.13 m` tall |
| Residential ceiling height | `2.44 – 2.75 m` (commercial/gallery: `3.4 – 5.0 m`) |
| Office desk / dining table top | `0.72 – 0.76 m` |
| Kitchen countertop | `0.90 – 0.92 m` |
| Chair seat height | `0.43 – 0.46 m` |
| Stair riser / tread | `0.17 – 0.18 m` riser × `0.28 – 0.30 m` tread |
| Electrical outlet / light switch | Outlet `0.30–0.40 m`; switch `1.10–1.20 m` AFF |
| Architectural recessed shadow gap / reveal | `0.004 – 0.012 m` (`4–12 mm`) |

**Depth Buffer Precision (`near` / `far` Discipline):**  
Standard 24-bit depth buffers lose precision exponentially with distance (`near` matters dramatically more than `far`!). Set `camera.near = 0.05–0.1` m (never `0.001`!) and `camera.far = 120–400` m (`ratio ≤ 4000:1` for crisp indoor/street scenes; enable `logarithmicDepthBuffer: true` only for huge planetary scales due to shader/z-culling cost).

### 5.3 Silhouette Layering, Shadow Gaps & Grounding

- **Three-Tier Silhouette Read:**
  1. *Primary Massing* (readable from 20–50 m): architecture shell, walls, major furniture blocks, terrain profiles.
  2. *Secondary Functional Assemblies* (3–15 m): door frames, recessed baseboards, window mullions, vents, brackets, pipe runs, cushions with seam piping.
  3. *Tertiary Micro-Detail* (0.3–3 m): screws/bolts, recessed LED housings, floor drain grates, coiled cables, baseboard rubber gaskets, switch plates.
- **Architectural Shadow Gaps (Reveals):** Never intersect two flat perpendicular boxes (e.g. a wall sitting straight on a floor with no trim). Insert a **`5–10 mm` recessed dark reveal, chamfered baseboard, or gasket** so contact occlusion and micro-shadows define the seam physically.
- **Zero-Floating Contact Rule:** Compute exact bounding-box bases (`new THREE.Box3().setFromObject(mesh).min.y`) when placing assets procedurally—align mathematically to the resting plane (`±0.0005 m` tolerance max, better slight `1 mm` micro-seat into soft carpets/soil). Add grounded soft **radial/box contact AO decals** under movable hero props (`multiply` blend, low opacity `0.25–0.48`) to reinforce `N8AO` when shadow texels are coarse.
- **Symmetry Breaking:** Deterministic seeded jitter for repeated elements:
  - Position jitter: `±2–15 mm` on furniture/books/tiles; `±1–3°` yaw variation.
  - Per-instance variation via `InstancedMesh.setColorAt()` (subtle `±3–6%` brightness/temperature shift) or vertex attribute passed to roughness.

### 5.4 Airborne Dust Motes & Subtle Environmental Micro-Motion

Even a completely still room is alive optically:
- **Backlit Dust Motes:** `150–600` GPU point particles inside sunlit shafts (`THREE.Points` with soft radial gaussian sprite texture, additive blend, opacity `0.06–0.18`). Modulate opacity by **Mie forward scattering** (`pow(clamp(dot(viewDir, -sunDir), 0.0, 1.0), 4.0)`) so motes sparkle gently only when drifting across light cones! Drift via dual-frequency sinusoidal curl velocity (`0.03–0.09 m/s`).
- **Micro-Animation / Breathing:** Subtle wind sway on exterior foliage (`±0.5–2°` vertex shader sway weighted by `height²`), gentle `1–3%` luminance modulation on warm practical tungsten/neon/fire fixtures, subtle reflection ripple (`normalMap` UV drift `0.01 m/s`) on standing puddles or water surfaces.

---

## 6. Physical Camera Optics & Post-Processing Pipeline

### 6.1 WebGL2 `EffectComposer` vs `pmndrs/postprocessing` vs WebGPU `RenderPipeline`

| Stack Option | Recommendation | Technical Rationale |
|---|---|---|
| **`pmndrs/postprocessing` (`EffectComposer`) + `n8ao` (`N8AOPostPass`)** | **PRIMARY PRODUCTION DEFAULT (WebGL2)** | Automatically merges consecutive fragment-shader effects (`ToneMapping`, `Vignette`, `ChromaticAberration`, `Noise`/Grain) into **one single `EffectPass` uber-shader**, saving 3–5 full-screen HDR render-target blits per frame (massive VRAM bandwidth win!). Universal WebGL2 support across desktop & mobile GPUs. |
| **Three.js `EffectComposer` + `N8AOPass`** | Good Alternative | Simpler built-in imports (`three/examples/jsm/postprocessing/*`), but runs one fullscreen pass per shader (`~1.5–3 ms` higher bandwidth cost). |
| **Three.js WebGPU `RenderPipeline` / TSL (`r183+`)** | Forward-Looking Architectural Target | Next-gen unified node-graph post-processing (`three/webgpu`). Keep materials pure PBR (`MeshStandardMaterial`/`MeshPhysicalMaterial`), avoid hardcoded raw WebGL1 `#extension` hacks, and isolate post-FX behind a pipeline interface so migrating to `RenderPipeline` + TSL later requires swapping only one module. WebGL2 remains the universal rock-solid target until WebGPU coverage & driver maturity equalize across Safari/Linux/mobile. |

### 6.2 Exact Ordered Post-Processing Pass Stack & Tuning Ranges

| Pass Order | Pass / Effect | Buffer Space | Recommended Production Parameter Ranges |
|---|---|---|---|
| **1** | `RenderPass` | Linear HDR (`HalfFloatType`, MSAA `samples: 4` or `0` + SMAA) | `renderer.toneMapping = THREE.NoToneMapping`, `renderer.outputColorSpace = THREE.SRGBColorSpace` |
| **2** | **`N8AOPostPass`** | Linear HDR (internally half-res depth/normal G-buffer) | `halfRes: true`, `aoSamples: 16`, `denoiseSamples: 8`, `denoiseRadius: 12`, `aoRadius: 0.4–1.2 m` (interior) / `1.5–3.0 m` (exterior), `distanceFalloff: 0.8–1.5`, `intensity: 1.4–2.5`, `gammaCorrection: false` (since output is linear HDR!) |
| **3** | Volumetric Scatter (optional) | Linear HDR (half-res raymarch + bilateral blur) | `16–24` steps, IGN jitter, subtle dust density |
| **4** | **`BloomEffect` (`mipmapBlur: true`)** | Linear HDR | **`luminanceThreshold: 1.05 – 1.50`** (`> 1.0` mandatory!), `luminanceSmoothing: 0.15 – 0.30`, `intensity: 0.18 – 0.45`, `radius: 0.65 – 0.85`, `levels: 6–8` |
| **5** | **`DepthOfFieldEffect` (Optional / Macro)** | Linear HDR (subtle CoC) | Use **only** during hero close-ups/cutscenes/ADS. `bokehScale: 1.0–2.5`, `focusRange: 2.0–6.0 m`; **avoid** heavy blur that creates a miniature tilt-shift toy look! |
| **6** | **`ToneMappingEffect`** | Linear HDR → Display Linear | **`mode: ToneMappingMode.AGX`** + custom `AgX Punchy` CDL (`power: 1.35`, `sat: 1.22`) |
| **7** | **SMAA** *(if MSAA = 0)* | Display Linear / sRGB | `SMAAPreset.HIGH` (runs fast on non-MSAA targets; pairs cleanly with `halfRes` N8AO) |
| **8** | **Chromatic Aberration** | Display sRGB | **Ultra-subtle!** Edge offset `vec2(0.0006, 0.0004)` to max `0.0016`, `radialModulation: true`, `modulationOffset: 0.25–0.35` so center frame stays **100% razor sharp**. |
| **9** | **Optical Vignette** | Display sRGB | `offset: 0.35 – 0.50`, `darkness: 0.22 – 0.48` (emulates natural $\cos^4\theta$ lens falloff). |
| **10** | **Film Grain** | Display sRGB | Monochromatic luminance-weighted temporal grain, intensity **`0.015 – 0.040`** (barely visible on static inspection, dissolves 8-bit gradient banding in fog & shadows!). |

### 6.3 Physically-Based Mipmap Bloom Formula

Standard Gaussian blur blooms feel puffy and plastic. Modern **Jimenez (2014) / Dual-Kawase mipmap bloom** (`mipmapBlur: true`) uses a **13-tap energy-preserving Karis-weighted downsample** followed by progressive **9-tap tent-filter upsampling** across 6–8 mip levels, producing crisp glowing specular stars surrounded by wide cinema halation without firefly shimmering:

$$B_{\text{final}} = \sum_{l=0}^{L-1} w_l \cdot \text{TentUpsample}(M_l), \quad \text{mask} = \max\left(0,\ \frac{\text{luma}(\mathbf{c}) - T}{\text{luma}(\mathbf{c}) + \epsilon}\right) \text{ for } T > 1.0$$

### 6.4 Physical Focal Lengths & Organic Camera Inertia

Never default blindly to Three.js's wide `fov = 75°`—it distorts proportions like a cheap action camera and exposes empty ceiling/floor space. Convert real full-frame (`36×24 mm`) lens focal lengths $f$ to Three.js vertical FOV:

$$\text{vFOV} = 2 \cdot \arctan\left(\frac{12\text{ mm}}{f}\right)$$

| Lens (Full-Frame Equiv.) | Three.js `fov` (Vertical) | Visual Character & Ideal Usage |
|---|---|---|
| `24 mm` wide | `53.1°` | Tight architectural interiors, expansive landscapes (watch edge stretch!) |
| `28 mm` wide-normal | `46.4°` | Immersive action/exploration rooms (cinematic balance) |
| **`35 mm` classic cinema** | **`37.8°`** | **Gold-standard realism**—minimal distortion, intimate depth |
| `50 mm` human eye | `27.0°` | Hero prop framing, grounded natural perspective |
| `85 mm` portrait / macro | `16.1°` | Compression telephoto, detail reveals, subtle shallow DoF |

**Physical Camera Inertia & Handheld Breathing:**
- Smooth target position/rotation using **critically damped spring / exponential decay** (`1 - exp(-lambda * dt)`, framerate-independent!).
- Add subtle dual-frequency organic breathing during idle/walk:
  - Pitch: `±0.08–0.22°` (`0.21 Hz` + `0.47 Hz`)
  - Yaw: `±0.06–0.16°` (`0.14 Hz` + `0.33 Hz`)
  - Roll: `±0.04–0.10°` (`0.19 Hz`, plus subtle banking `±0.4–0.8°` on strafing)

### 6.5 Reference Pipeline Setup (`pmndrs/postprocessing` + `n8ao`)

```typescript
import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass,
  BloomEffect, ToneMappingEffect, ToneMappingMode,
  VignetteEffect, ChromaticAberrationEffect, SMAAEffect, SMAAPreset,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

export function createPhotorealComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
) {
  // 1. Renderer setup: NO renderer toneMapping when composer handles HDR -> AgX -> sRGB
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // Smooth tunable radius penumbra
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.0));

  // 2. Linear HDR HalfFloat composer (disable MSAA when pairing SMAA + N8AO for broad WebGL2 speed)
  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: 0,
  });

  composer.addPass(new RenderPass(scene, camera));

  // 3. N8AO contact grounding (screen-space depth/normal ambient occlusion)
  const n8aoPass = new N8AOPostPass(scene, camera, renderer.domElement.width, renderer.domElement.height);
  n8aoPass.configuration.aoRadius = 0.85;       // meters (tune 0.4–1.2 interiors, 1.5–3.0 exteriors)
  n8aoPass.configuration.distanceFalloff = 1.0;
  n8aoPass.configuration.intensity = 1.85;
  n8aoPass.configuration.aoSamples = 16;
  n8aoPass.configuration.denoiseSamples = 8;
  n8aoPass.configuration.denoiseRadius = 12;
  n8aoPass.configuration.halfRes = true;
  n8aoPass.configuration.gammaCorrection = false; // Stay linear HDR until final tone map!
  composer.addPass(n8aoPass);

  // 4. Merged uber-shader EffectPass (saves redundant fullscreen blit passes)
  const bloom = new BloomEffect({
    mipmapBlur: true,
    luminanceThreshold: 1.15, // STRICTLY > 1.0 so only HDR highlights/emitters bloom!
    luminanceSmoothing: 0.22,
    intensity: 0.28,
    radius: 0.72,
    levels: 7,
  });

  const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.AGX });

  const smaa = new SMAAEffect({ preset: SMAAPreset.HIGH });

  const ca = new ChromaticAberrationEffect({
    offset: new THREE.Vector2(0.00075, 0.0005),
    radialModulation: true,
    modulationOffset: 0.30, // Keep central frame tack sharp
  });

  const vignette = new VignetteEffect({
    eskil: false,
    offset: 0.42,
    darkness: 0.34,
  });

  // Note: Attach custom AgX Punchy CDL Effect + temporal luminance-weighted FilmGrain Effect
  // immediately after `toneMapping` inside this same EffectPass for optimal bandwidth.
  const finalPass = new EffectPass(camera, bloom, toneMapping, smaa, ca, vignette);
  composer.addPass(finalPass);

  return { composer, n8aoPass, bloom, toneMapping, ca, vignette };
}
```
> **Compatibility Check:** Confirm the `postprocessing` version supports `ToneMappingMode.AGX` (`v6.36+` series). If inserting a custom `AgX Punchy` CDL `Effect` (`blendFunction: BlendFunction.NORMAL`, `power: 1.35`, `saturation: 1.22`), append it right **after** `toneMapping` so it grades display-linear values prior to the final sRGB encode. For film grain (`0.015–0.04`), author a custom luminance-attenuated GLSL noise effect rather than uniform additive noise so pure black shadows aren't lifted muddy gray.

---

## 7. Three.js / WebGL2 Engineering Architecture & 60 FPS Performance Budget

### 7.1 Recommended Package Baseline (2025–2026 WebGL2 Stack)

| Package | Version Line | Engineering Role |
|---|---|---|
| `three` | `r170 – r183+` (`^0.170`–`^0.183`) | Core engine (`r152`: `uv1` rename; `r155/r165`: physical lights default; `r160`: `AgXToneMapping`; `r166`: `dispersion`; `r183+`: optional WebGPU `RenderPipeline` / TSL path). |
| `@types/three` | Matched to `three` | Exact TypeScript API hygiene (strictly keep major/minor aligned with `three`). |
| `postprocessing` | `6.x` (`AGX`-enabled line) | Merged uber-shader `EffectComposer`, `BloomEffect` (`mipmapBlur`), `ToneMappingMode.AGX`, `SMAAEffect`, custom `Effect` authoring. |
| `n8ao` | `1.9+` line | Fast high-quality screen-space ambient occlusion (`N8AOPostPass` / `N8AOPass`) with edge-aware denoising. |
| `three-mesh-bvh` *(optional)* | `0.7+` / `0.8+` | Sub-millisecond raycasting, ground height queries, collision grounding. |
| `ktx2` / `DRACOLoader` *(built-in)* | Ships in `three/examples/jsm/loaders/` | GPU-native compressed textures (KTX2/BasisU) & geometry compression for production assets. |

### 7.2 60 FPS Frame-Time Budget (`16.67 ms` Total Target)

| Pipeline Stage | Desktop Discrete GPU (Target) | Mid Laptop / Integrated GPU (Cap) | Primary Optimization Lever |
|---|---|---|---|
| **JS Logic, Physics, Culling, Camera** | `≤ 2.0 ms` | `≤ 3.5 ms` | Zero per-frame GC allocations; reuse temp `Vector3`/`Matrix4`. |
| **Shadow Map Pass(es)** | `≤ 1.8 ms` | `≤ 2.5 ms` | `shadowMap.autoUpdate = false` for static rooms; bake once on light move! |
| **Opaque PBR Main Pass** | `≤ 4.5 ms` | `≤ 6.0 ms` | `InstancedMesh` / `BatchedMesh`; share materials; early-Z front-to-back sort. |
| **Transparent / Transmission Pass** | `≤ 1.5 ms` | `≤ 1.5 ms` | Limit `transmission > 0` meshes to hero glass only; disable `DoubleSide` on opaque solids. |
| **`N8AO` + Bilateral Denoise** | `≤ 1.6 ms` | `≤ 2.2 ms` | Keep `halfRes: true`, `aoSamples: 12–16`, `denoiseSamples: 6–8`. |
| **Volumetric Shafts (Optional)** | `≤ 1.2 ms` | `≤ 0.5 ms` (cone fallback) | Analytical translucent god-ray cones on low tier; half-res IGN raymarch on high tier. |
| **Mipmap Bloom (`6–7` levels)** | `≤ 0.8 ms` | `≤ 1.2 ms` | Use `mipmapBlur: true`, never full-res separable 25-tap Gaussian! |
| **Composite (`AgX` + `SMAA` + Optics)** | `≤ 1.0 ms` | `≤ 1.4 ms` | Uber-shader merged `EffectPass` (single full-screen blit). |
| **Browser Compositor Headroom** | `≥ 2.2 ms` | `≥ 0.0 ms` (trigger DRS) | Dynamic resolution scaling (scale DPR `1.0–1.75` if rolling 60-frame avg `> 16.0 ms`). |

### 7.3 Draw-Call, Geometry & Shadow Budgets

- **Draw Calls:** Target **`< 150` draw calls** (mid-tier / laptop) and **`< 300` draw calls** (hero desktop). Batch identical static geometry with `BufferGeometryUtils.mergeGeometries()`, repeated props with `InstancedMesh`, and heterogeneous meshes sharing the same material with **`BatchedMesh`**.
- **Triangle Budget:** `250k – 1.2M` visible triangles desktop hero (`100k – 400k` mid-tier). Spend triangles on **bevels and curved silhouettes**, not flat subdivided walls.
- **Shadow Map Resolutions & Frustum Math:**
  $$\text{Meters per Texel} = \frac{\text{Shadow Frustum Width (m)}}{\text{Shadow Map Size (px)}}$$
  - Hero Key Light (room / focused scene): `2048 × 2048` (`frustum = 16–24 m` → `0.8–1.2 cm/texel`).
  - Secondary Fill/Spot Light: `1024 × 1024` (limit dynamic shadow-casting lights to **`1–2` max** active simultaneously!).
  - Large Exteriors: 3-cascade `CSM` (`1024²` or `2048²` per cascade).
- **Static Shadow Freezing:** For static architectural rooms, freeze shadow rendering:
  ```typescript
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true; // Set true ONLY when a caster or light moves!
  ```

### 7.4 Texture Resolution, Compression & VRAM Budget

Uncompressed RGBA8 textures **with full mipmaps** consume:

$$\text{VRAM} = W \times H \times 4 \times \frac{4}{3} \text{ bytes}$$

- A single **`2048 × 2048`** uncompressed RGBA8 texture consumes **`22.37 MB` VRAM**!
- A 4-map PBR set (`Albedo` + `Normal` + `ORM` + `Emissive`) at `2048²` consumes **`~89.5 MB` uncompressed**!

| Asset Priority | Texture Resolution | Target Anisotropy | Compression / Format Strategy |
|---|---|---|---|
| **Hero Close-Up Surfaces** | `2048 × 2048` (rarely `4096²`) | `8× – 16×` | KTX2: **UASTC** for Normal & ORM (preserves vector angles/linear precision!); **ETC1S** or **UASTC** for Albedo. |
| **Standard Props & Architecture** | `1024 × 1024` | `4× – 8×` | Packed ORM reduces 3 texture fetches & VRAM slots to 1! |
| **Micro-Detail Overlays** | `512 × 512` (high repeat!) | `8×` | Tiled at `4×–16×` UV; saves huge VRAM while boosting macro-free crispness. |
| **Procedural HDR IBL (`PMREM`)** | `512 × 256` equirect source | Linear | Bake once, immediately `.dispose()` source `DataTexture` & `PMREMGenerator`! |

**Total VRAM Ceiling:** Keep desktop WebGL2 working sets **`≤ 512 MB`** (prefer **`150–300 MB`** for instant loading and integrated-GPU stability).

### 7.5 Procedural Texture Bake Budgeting & Shader Hygiene

- **Bake-Time Budget:** Keep synchronous startup procedural generation **`< 400 ms` total** (max `~15–40 ms` per `512²` map on CPU JS). For `1024²–2048²` procedural PBR maps:
  - Offload pure JS FBM/Worley/Sobel math to **Web Workers** using `Transferable` `ArrayBuffer`s (`postMessage(buf, [buf])` zero-copy!).
  - Or **bake on the GPU** using a tiny offscreen fullscreen shader quad rendering into `WebGLRenderTarget` (generates a crisp `1024²` FBM + Worley + Sobel normal set in **`< 2 ms`**!).
  - Deduplicate material caches by key `(materialType, seed, resolution)` so identical procedural assets reuse one texture/material instance.
- **DPR Capping:** Cap `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.0))` on desktop (`1.5` on mobile/integrated). On Retina/4K displays (`DPR = 3`), uncapped rendering wastes **2.25×–9×** fragment fill rate on imperceptible sub-pixel gains!
- **Pre-Compilation (Zero First-Frame Hitch):** Call **`await renderer.compileAsync(scene, camera)`** (falling back to synchronous `renderer.compile(scene, camera)`) *behind the loading overlay* before revealing Frame 1. Share identical `#define` material configurations (`clearcoat`, `sheen`, `aoMap`, `transmission` toggles) so Three.js doesn't compile dozens of redundant GLSL program variants!
- **Strict Memory Disposal Protocol:** JavaScript GC never frees GPU VRAM buffers automatically. Implement a deterministic teardown disposing:
  1. `geometry.dispose()`
  2. `material.dispose()` + every bound texture map (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `clearcoatNormalMap`, `envMap`)
  3. `scene.environment.dispose()` (PMREM texture)
  4. `composer.dispose()` + `n8aoPass.dispose()` + `WebGLRenderTarget.dispose()`
  5. `renderer.dispose()`

---

## 8. Mandatory AAA Visual Quality Gate Checklist

Every scene must pass **all applicable gates** during Phase 2 engineering review **and** live headless/real browser screenshot audits. One `FAIL` in a critical (`[BLOCK]`) gate blocks sign-off.

### 8.1 Automated & Code Hygiene Audit

| ID | Check | Pass Threshold (Measurable) | Pass / Fail |
|---|---|---|---|
| **C1** | `[BLOCK]` Color Space Purity | `map` / `emissiveMap` = `SRGBColorSpace`; `normalMap` / `roughnessMap` / `metalnessMap` / `aoMap` = `NoColorSpace`. Zero unflagged sRGB numeric maps. | ☐ |
| **C2** | `[BLOCK]` ORM Scalar Unity | Whenever `roughnessMap` or `metalnessMap` is bound, `material.roughness === 1.0` and `material.metalness === 1.0`. | ☐ |
| **C3** | `[BLOCK]` Single Tone Map / Single Gamma | When using `EffectComposer`, `renderer.toneMapping === THREE.NoToneMapping`; `AgX` tone map + sRGB output runs **exactly once**. | ☐ |
| **C4** | `[BLOCK]` Linear HDR Bloom Threshold | `BloomEffect.luminanceThreshold > 1.0` (`1.05 – 1.50`) with `mipmapBlur: true` inside `HalfFloatType` buffer. | ☐ |
| **C5** | `[BLOCK]` `uv1` Attribute Bound for `aoMap` | All geometries carrying `aoMap` have `geometry.attributes.uv1` populated (r152+ standard; not deprecated `uv2`). | ☐ |
| **C6** | `[BLOCK]` Zero WebGL Console Warnings | 0 WebGL warnings, 0 GLSL shader compilation logs, 0 missing uniforms, 0 feedback-loop errors. | ☐ |
| **C7** | `[BLOCK]` Memory Disposal & Pre-Compile | `compileAsync` called pre-reveal; teardown frees 100% geometries/textures/targets (`renderer.info.memory` returns to baseline). | ☐ |

### 8.2 Lighting, Color Science & Atmospheric Quality Audit

| ID | Check | Pass Threshold (Measurable) | Pass / Fail |
|---|---|---|---|
| **L1** | `[BLOCK]` HDR IBL Present & Grounded | `scene.environment` is a GGX `PMREMGenerator` HDR texture matching room/sky hues; no dead pitch-black mirror chrome. | ☐ |
| **L2** | `[BLOCK]` Key-to-Fill Ratio Discipline | Dominant key clearly established; measured shadow-vs-lit luminance ratio within `2:1 – 16:1` (`1–4 EV`) matching mood brief. | ☐ |
| **L3** | `[BLOCK]` No Raw Unmotivated `AmbientLight` | `AmbientLight` absent or `intensity ≤ 0.03`; shadow fill comes from IBL + bounce light with color-temperature contrast. | ☐ |
| **L4** | `[BLOCK]` AgX Highlight Roll-Off | Brightest specular/emissive zones transition smoothly toward creamy white with **zero** hue-skew clipping (no red→yellow neon breaks). | ☐ |
| **L5** | `[BLOCK]` AgX Contrast / Rich Blacks | Deep shadow floor lands at **`0.02 – 0.06` sRGB luminance** (not washed gray `> 0.12`, not crushed pure black `0.00` blocks). | ☐ |
| **L6** | Shadow Texel Sharpness & Contact | Key shadow texel density `≤ 0.025 m/texel`; **zero** visible Peter Panning gaps and **zero** shadow acne striping. | ☐ |
| **L7** | Atmospheric Depth Read | Distinct luminance/contrast separation between foreground (`0–4 m`), midground (`4–15 m`), and far plane (`> 15 m`) via fog/volumetrics. | ☐ |

### 8.3 Materials, Geometry & Grounding Audit

| ID | Check | Pass Threshold (Measurable) | Pass / Fail |
|---|---|---|---|
| **M1** | `[BLOCK]` Zero Flat/Plastic Hero Materials | Zero hero surfaces use flat uniform roughness or flat constant albedo; macro/meso/micro variance visible at grazing angle. | ☐ |
| **M2** | `[BLOCK]` Physical Albedo Bounds | Dielectrics lie strictly inside **`[0.02, 0.86]` linear** (`#282828 – #f0f0f0` sRGB); bare conductors `F0` ≥ `0.50` linear. | ☐ |
| **M3** | Normal Map Convention & Strength | OpenGL `+Y` up verified (crevices recess inward when top-lit, never inverted!); micro-normals RNM-blended, zero distant shimmer. | ☐ |
| **G1** | `[BLOCK]` Mandatory Edge Bevels | Zero razor-sharp 90° edges on foreground/hero assets (`0.5–15 mm` chamfer catching crisp specular rim glint!). | ☐ |
| **G2** | `[BLOCK]` Real-World Physical Scale | Doors `~0.9×2.1 m`, eye height `~1.65 m`, desks `~0.74 m`; camera `vFOV` within `27°–53°` (`24–50 mm` equiv.). | ☐ |
| **G3** | `[BLOCK]` Zero Floating / Hard Intersections | All grounded props rest within **`±1 mm`** of supporting plane with visible `N8AO` / contact shadow ring; reveals/trim on wall junctions. | ☐ |
| **G4** | Symmetry Broken & Organic Entropy | Repeated props show deterministic jitter (`±2–15 mm`, `±0.5–4°`), instance tint variance, and zero obvious tile seams. | ☐ |

### 8.4 Optics, Performance & Live Browser Screenshot Protocol

| ID | Check | Pass Threshold (Measurable) | Pass / Fail |
|---|---|---|---|
| **O1** | `[BLOCK]` `N8AO` Tuned (No Dark Halos) | Crisp contact grounding under chairs/props/corners; **zero** wide black glowing dirt halos around thin foreground silhouettes. | ☐ |
| **O2** | Restrained Filmic Lens Optics | CA edge offset `≤ 0.0016` (center tack sharp); vignette subtle (`0.22–0.48`); grain `0.015–0.040` eliminates sky/fog banding without snowstorm look. | ☐ |
| **P1** | `[BLOCK]` Sustained 60 FPS Target | Rolling 120-frame average **`≤ 16.67 ms`** (`p95 ≤ 18.0 ms`) at capped `DPR ≤ 2.0` on reference target hardware. | ☐ |
| **P2** | Draw-Call & VRAM Hygiene | Draw calls **`≤ 300`** desktop (`≤ 150` mid); estimated texture + FBO VRAM **`≤ 300–512 MB`**. | ☐ |

#### Mandatory 6-Shot Live Browser Screenshot Audit Suite

Capture and visually inspect these exact six diagnostic frames before marking any visual milestone `PASS`:

1. **Hero Establishing 3/4 Shot:** Confirms focal length (`35 mm` feel), composition, key-to-fill contrast ratio, atmospheric depth separation, and overall photographic read.
2. **Grazing Fresnel Roughness Shot:** Low angle (`10–20°`) skimming across hero desk/floor/metal toward the key light. Immediately exposes flat plastic roughness, UV seams, inverted normals, smudges, and Sobel normal crispness.
3. **Floor/Prop Contact Close-Up (`0.5–1.0 m`):** Audits bevel rim highlights, shadow-gap reveals, Peter Panning, floating props, and `N8AO` contact occlusion precision.
4. **Shadow-Side Fill Check:** Facing *away* from the key light into the shadowed half of the scene. Exposes dead `#000000` shadows, missing IBL sky/floor bounce, or overly flat `AmbientLight` washout.
5. **High-Luminance Emissive / Specular Clip Check:** Looking directly at brightest lamps, neon, sunlit window rims, and specular chrome. Confirms **AgX** smooth creamy highlight roll-off (no hue shifts) and restrained mipmap bloom (`threshold > 1.0`).
6. **`N8AO` Debug View (`displayMode: 'AO'`):** Temporarily isolate ambient occlusion buffer to confirm `aoRadius` matches physical room scale, denoise is smooth (no boiling grain/halos), and corners anchor sharply.

---

*Authoritative Baseline Reference — Six81 Engineering / Real-Time Rendering Standards (WebGL2 & Three.js r170–r183+).*
