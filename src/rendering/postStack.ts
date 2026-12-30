/**
 * src/rendering/postStack.ts
 * Strict non-feedback two-layer WebGL2 post-processing pipeline for ANTINODE.
 *
 * Exact order (docs/02-research/3d-photorealism-guide.md §§3.6-3.7, §6.2):
 *  - renderer.toneMapping = THREE.NoToneMapping (Gate C3)
 *  - EffectComposer with multisampling: 0 (iOS WebKit safe!)
 *  - Layer A: RenderPass(opaqueScene, camera) -> N8AOPostPass (halfRes: true, gammaCorrection: false)
 *  - Snapshot Blit into dedicated HalfFloatType opaqueCopyRT (zero WebGL2 feedback loop!)
 *  - Layer B (WaterAndVfxPass): renders waterVfxScene (Water + 6a translucent plumes +
 *    6b additive sparks/shafts/dust + diegetic cues) over Layer A's buffer using fresh
 *    opaque depth attachment & sampling non-feedback opaqueCopyRT.texture + stableDepthTexture!
 *  - Layer C (EffectPass):
 *      BloomEffect (mipmapBlur: true, luminanceThreshold: 1.30, luminanceSmoothing: 0.20)
 *      -> ToneMappingEffect(AGX)
 *      -> AgXPunchyCDLEffect (display-linear pow(c, 1.35) + Rec.709 sat 1.22)
 *      -> SMAAEffect (skip on low mobile if desired)
 *      -> ChromaticAberrationEffect (<= 0.0016, desktop only; separated pass since both SMAA & CA
 *         declare EffectAttribute.CONVOLUTION in postprocessing 6.39.6)
 *      -> VignetteEffect (darkness: 0.34, offset: 0.36)
 *      -> LuminanceFilmGrainEffect (0.022 perceptual, deep blacks untouched)
 *      -> Optional GrayscaleAuditEffect (Rec. 709 QA check)
 *      -> Single final sRGB encode!
 */

import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  ChromaticAberrationEffect,
  EffectComposer,
  EffectMaterial,
  EffectPass,
  Pass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { GraphicsQuality, QualityTier } from '../contracts';
import {
  AgXPunchyCDLEffect,
  GrayscaleAuditEffect,
  LuminanceFilmGrainEffect,
} from './shaders/optics.glsl';

// ---------------------------------------------------------------------------
// Custom Pass: Snapshots Layer A HDR color into opaqueCopyRT, then renders
// Layer B (Water + 6a Plumes + 6b Sparks/Shafts/Dust) over fresh opaque depth
// with ZERO WebGL2 framebuffer feedback loops.
// ---------------------------------------------------------------------------
class WaterAndVfxPass extends Pass {
  private readonly waterScene: THREE.Scene;
  private readonly opaqueCopyRT: THREE.WebGLRenderTarget;
  private readonly copyQuadScene: THREE.Scene;
  private readonly copyQuadCamera: THREE.OrthographicCamera;
  private readonly copyMaterial: THREE.ShaderMaterial;
  private readonly copyMesh: THREE.Mesh;
  private readonly getN8aoEnabled: () => boolean;
  private readonly onBindOpaque: (colorTex: THREE.Texture, depthTex: THREE.Texture | null) => void;
  private stableDepthTexture: THREE.Texture | null = null;
  public skipRender = false;

  constructor(
    waterScene: THREE.Scene,
    camera: THREE.Camera,
    opaqueCopyRT: THREE.WebGLRenderTarget,
    getN8aoEnabled: () => boolean,
    onBindOpaque: (colorTex: THREE.Texture, depthTex: THREE.Texture | null) => void,
  ) {
    super('WaterAndVfxPass', waterScene, camera);
    this.waterScene = waterScene;
    this.opaqueCopyRT = opaqueCopyRT;
    this.getN8aoEnabled = getN8aoEnabled;
    this.onBindOpaque = onBindOpaque;
    this.needsDepthTexture = true;
    this.needsSwap = false;

    this.copyQuadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.copyQuadScene = new THREE.Scene();
    this.copyMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(tDiffuse, vUv);
        }
      `,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    const geom = new THREE.PlaneGeometry(2, 2);
    this.copyMesh = new THREE.Mesh(geom, this.copyMaterial);
    this.copyMesh.frustumCulled = false;
    this.copyQuadScene.add(this.copyMesh);
  }

  override setDepthTexture(depthTexture: THREE.Texture): void {
    this.stableDepthTexture = depthTexture;
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    if (this.opaqueCopyRT.width !== w || this.opaqueCopyRT.height !== h) {
      this.opaqueCopyRT.setSize(w, h);
    }
  }

  override render(
    renderer: THREE.WebGLRenderer,
    inputBuffer: THREE.WebGLRenderTarget | null,
    outputBuffer: THREE.WebGLRenderTarget | null,
  ): void {
    if (!inputBuffer || !outputBuffer) return;

    const n8aoActive = this.getN8aoEnabled();
    // When N8AO ran, it swapped buffers so `outputBuffer` holds the fresh opaque depth
    // from RenderPass while `inputBuffer` holds the AO-composited HDR color.
    // When N8AO is disabled, `inputBuffer` holds both fresh opaque color and depth.
    this.needsSwap = n8aoActive;

    // 1. Copy Layer A HDR color into dedicated opaqueCopyRT (zero feedback loop!)
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    this.copyMaterial.uniforms.tDiffuse!.value = inputBuffer.texture;
    renderer.setRenderTarget(this.opaqueCopyRT);
    renderer.clear(true, false, false);
    renderer.render(this.copyQuadScene, this.copyQuadCamera);

    // 2. Choose destination buffer that contains fresh opaque depth attachment
    const destBuffer = n8aoActive ? outputBuffer : inputBuffer;
    if (n8aoActive) {
      // Copy AO-composited color into outputBuffer WITHOUT clearing or touching its depth!
      renderer.setRenderTarget(destBuffer);
      this.copyMaterial.uniforms.tDiffuse!.value = this.opaqueCopyRT.texture;
      renderer.render(this.copyQuadScene, this.copyQuadCamera);
    } else {
      renderer.setRenderTarget(destBuffer);
    }

    // 3. Render Layer B (Water + 6a plumes + 6b sparks/shafts/dust) unless isolating AO debug
    if (!this.skipRender) {
      this.onBindOpaque(this.opaqueCopyRT.texture, this.stableDepthTexture);
      renderer.render(this.waterScene, this.camera);
    }

    renderer.autoClear = prevAutoClear;
  }

  override dispose(): void {
    this.copyMesh.geometry.dispose();
    this.copyMaterial.dispose();
  }
}

// ---------------------------------------------------------------------------
// Public PostStack Interface
// ---------------------------------------------------------------------------
export interface PostStack {
  readonly composer: EffectComposer;
  readonly opaqueCopyRT: THREE.WebGLRenderTarget;
  readonly n8aoEnabled: boolean;
  readonly isHalfFloat: boolean;
  readonly fallbackDepthTex: THREE.DataTexture;
  setAoDebug: (enabled: boolean) => void;
  setN8aoEnabled: (enabled: boolean) => void;
  setAoFullRes: (full: boolean) => void;
  setQualityPreset: (quality: GraphicsQuality) => void;
  setGrayscaleAudit: (enabled: boolean) => void;
  /** CSS pixels, not device pixels. */
  setSize: (width: number, height: number) => void;
  render: (dt: number) => void;
  dispose: () => void;
}

export interface PostStackOptions {
  renderer: THREE.WebGLRenderer;
  opaqueScene: THREE.Scene;
  waterVfxScene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  tier: QualityTier;
  canUseHalfFloat: boolean;
  onBindOpaque: (colorTex: THREE.Texture, depthTex: THREE.Texture | null) => void;
  /** An optional pass over the finished water, before bloom. */
  overWater?: Pass;
}

export function createPostStack(opts: PostStackOptions): PostStack {
  const { renderer, opaqueScene, waterVfxScene, camera, tier, canUseHalfFloat, onBindOpaque } = opts;

  // Gate C3: Single tone mapping & single sRGB output inside EffectComposer
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const isHalfFloat = canUseHalfFloat;
  const bufferType = isHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

  // EffectComposer with multisampling: 0 (iOS WebKit safe!)
  const composer = new EffectComposer(renderer, {
    frameBufferType: bufferType,
    multisampling: 0,
  });

  const drawSize = renderer.getDrawingBufferSize(new THREE.Vector2());
  const initW = Math.max(2, Math.floor(drawSize.x));
  const initH = Math.max(2, Math.floor(drawSize.y));

  // Dedicated non-feedback Layer A HDR snapshot target
  const opaqueCopyRT = new THREE.WebGLRenderTarget(initW, initH, {
    type: bufferType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  opaqueCopyRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
  opaqueCopyRT.texture.name = 'OpaqueCopyHDR';

  // Safe 1x1 fallback depth texture so water sampler is never unbound
  const fallbackDepthData = new Uint8Array([255, 255, 255, 255]);
  const fallbackDepthTex = new THREE.DataTexture(fallbackDepthData, 1, 1, THREE.RGBAFormat);
  fallbackDepthTex.colorSpace = THREE.NoColorSpace;
  fallbackDepthTex.needsUpdate = true;

  // -------------------------------------------------------------------------
  // Pass A0: Opaque Pantheon + Slate + Bells + Hammers + Buoys
  // -------------------------------------------------------------------------
  const renderPass = new RenderPass(opaqueScene, camera);
  composer.addPass(renderPass);

  // -------------------------------------------------------------------------
  // Pass A1: N8AO Half-Res Contact Occlusion (gammaCorrection: false!)
  // -------------------------------------------------------------------------
  let n8aoEnabled = true;
  let aoDebugActive = false;

  const n8aoPass = new N8AOPostPass(opaqueScene, camera, initW, initH);
  n8aoPass.configuration.halfRes = true;
  n8aoPass.configuration.gammaCorrection = false;
  n8aoPass.configuration.aoRadius = 1.15;
  n8aoPass.configuration.distanceFalloff = 0.85;
  n8aoPass.configuration.intensity = 2.45;
  n8aoPass.configuration.aoSamples = tier === 'mobile' ? 8 : 16;
  n8aoPass.configuration.denoiseSamples = tier === 'mobile' ? 4 : 8;
  n8aoPass.configuration.denoiseRadius = 12;
  n8aoPass.configuration.depthAwareUpsampling = true;
  n8aoPass.setDisplayMode('Combined');
  composer.addPass(n8aoPass);

  // -------------------------------------------------------------------------
  // Pass B: Non-feedback opaqueCopyRT snapshot + Water + 6a Plumes + 6b Sparks
  // -------------------------------------------------------------------------
  const waterVfxPass = new WaterAndVfxPass(
    waterVfxScene,
    camera,
    opaqueCopyRT,
    () => n8aoEnabled,
    (colorTex, depthTex) => {
      onBindOpaque(colorTex, depthTex ?? fallbackDepthTex);
    },
  );
  composer.addPass(waterVfxPass);
  if (opts.overWater) composer.addPass(opts.overWater);

  // -------------------------------------------------------------------------
  // Pass C: Bloom(1.30) -> AgX -> AgXPunchyCDL -> SMAA -> CA(desktop) -> Vignette -> Grain -> Grayscale
  // Note: In postprocessing 6.39.6, SMAAEffect and ChromaticAberrationEffect BOTH carry
  // EffectAttribute.CONVOLUTION, so they cannot be merged into a single EffectPass.
  //  - Desktop: C1 (Bloom+AgX+CDL+SMAA, encodeOutput=false) -> C2 (CA+Vignette+Grain+Grayscale, encodeOutput=true)
  //  - Laptop/Mobile: single merged C1 (Bloom+AgX+CDL+SMAA+Vignette+Grain+Grayscale, encodeOutput=true)
  // -------------------------------------------------------------------------
  const bloom = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    mipmapBlur: true,
    luminanceThreshold: 1.30,
    luminanceSmoothing: 0.20,
    intensity: 0.42,
    radius: 0.72,
    levels: tier === 'mobile' ? 5 : 7,
  });
  // One invalid pixel in the bloom chain spreads into a black square, and phone GPUs differ in
  // what they make of edge-case shader maths. Drop such pixels before anything blurs them.
  const bright = bloom.luminanceMaterial;
  const guarded = bright.fragmentShader.replace(
    'vec4 texel=texture2D(inputBuffer,vUv);',
    `vec4 texel=texture2D(inputBuffer,vUv);
    bvec3 sane=bvec3(texel.r>=0.0&&texel.r<=65000.0,texel.g>=0.0&&texel.g<=65000.0,texel.b>=0.0&&texel.b<=65000.0);
    texel=all(sane)?min(texel,vec4(200.0)):vec4(0.0,0.0,0.0,1.0);`,
  );
  if (guarded === bright.fragmentShader) console.warn('Bloom guard did not apply');
  bright.fragmentShader = guarded;
  bright.needsUpdate = true;

  const toneMapping = new ToneMappingEffect({
    blendFunction: BlendFunction.SRC,
    mode: ToneMappingMode.AGX,
  });

  const agxCdl = new AgXPunchyCDLEffect(1.35, 1.22, 1.0, 0.0);

  const smaa = new SMAAEffect({
    preset: tier === 'mobile' ? SMAAPreset.MEDIUM : SMAAPreset.HIGH,
  });

  const vignette = new VignetteEffect({
    eskil: false,
    offset: 0.36,
    darkness: 0.34,
  });

  const filmGrain = new LuminanceFilmGrainEffect(0.022);
  const grayscaleAudit = new GrayscaleAuditEffect(false);

  let primaryEffectPass: EffectPass;
  let secondaryOpticsPass: EffectPass | null = null;
  let caEffect: ChromaticAberrationEffect | null = null;

  if (tier === 'desktop') {
    primaryEffectPass = new EffectPass(camera, bloom, toneMapping, agxCdl, smaa);
    (primaryEffectPass.fullscreenMaterial as EffectMaterial).encodeOutput = false;
    composer.addPass(primaryEffectPass);

    caEffect = new ChromaticAberrationEffect({
      offset: new THREE.Vector2(0.0009, 0.0006),
      radialModulation: true,
      modulationOffset: 0.30,
    });
    secondaryOpticsPass = new EffectPass(camera, caEffect, vignette, filmGrain, grayscaleAudit);
    (secondaryOpticsPass.fullscreenMaterial as EffectMaterial).encodeOutput = true;
    composer.addPass(secondaryOpticsPass);
  } else {
    // Single merged EffectPass on Laptop & Mobile (saves a full-screen HDR blit!)
    primaryEffectPass = new EffectPass(
      camera,
      bloom,
      toneMapping,
      agxCdl,
      smaa,
      vignette,
      filmGrain,
      grayscaleAudit,
    );
    (primaryEffectPass.fullscreenMaterial as EffectMaterial).encodeOutput = true;
    composer.addPass(primaryEffectPass);
  }

  return {
    composer,
    opaqueCopyRT,
    get n8aoEnabled(): boolean {
      return n8aoEnabled;
    },
    isHalfFloat,
    fallbackDepthTex,
    setAoDebug(enabled: boolean): void {
      aoDebugActive = enabled;
      n8aoPass.setDisplayMode(enabled ? 'AO' : 'Combined');
      waterVfxPass.skipRender = enabled;
      // Disable bloom/vignette/grain during AO diagnostic so pure AO reads cleanly
      if (enabled) {
        if (!n8aoEnabled) {
          n8aoPass.enabled = true;
        }
        primaryEffectPass.enabled = true;
        bloom.blendMode.opacity.value = 0;
        agxCdl.setLook(1.0, 1.0);
        vignette.darkness = 0;
        filmGrain.setIntensity(0);
      } else {
        n8aoPass.enabled = n8aoEnabled;
        bloom.blendMode.opacity.value = 1;
        agxCdl.setLook(1.35, 1.22);
        vignette.darkness = 0.34;
        filmGrain.setIntensity(0.022);
      }
    },
    setN8aoEnabled(enabled: boolean): void {
      n8aoEnabled = enabled;
      if (!aoDebugActive) {
        n8aoPass.enabled = enabled;
      }
    },
    setAoFullRes(full: boolean): void {
      if (n8aoPass.configuration.halfRes !== !full) n8aoPass.configuration.halfRes = !full;
    },
    setQualityPreset(quality: GraphicsQuality): void {
      if (quality === 'balanced') {
        n8aoPass.configuration.aoSamples = 8;
        n8aoPass.configuration.denoiseSamples = 4;
      } else {
        n8aoPass.configuration.aoSamples = 16;
        n8aoPass.configuration.denoiseSamples = 8;
      }
      n8aoEnabled = true;
      if (!aoDebugActive) {
        n8aoPass.enabled = true;
      }
    },
    setGrayscaleAudit(enabled: boolean): void {
      grayscaleAudit.setEnabled(enabled);
    },
    setSize(width: number, height: number): void {
      const w = Math.max(2, Math.floor(width));
      const h = Math.max(2, Math.floor(height));
      // EffectComposer takes CSS pixels: it resizes the renderer itself (applying the pixel ratio)
      // and passes the resulting drawing-buffer size to every pass. Handing it device pixels
      // applies the ratio twice and misaligns all screen-space refraction.
      composer.setSize(w, h, false);
    },
    render(dt: number): void {
      composer.render(dt);
    },
    dispose(): void {
      opaqueCopyRT.dispose();
      fallbackDepthTex.dispose();
      n8aoPass.dispose();
      waterVfxPass.dispose();
      bloom.dispose();
      toneMapping.dispose();
      agxCdl.dispose();
      smaa.dispose();
      caEffect?.dispose();
      vignette.dispose();
      filmGrain.dispose();
      grayscaleAudit.dispose();
      primaryEffectPass.dispose();
      secondaryOpticsPass?.dispose();
      renderPass.dispose();
      composer.dispose();
    },
  };
}
