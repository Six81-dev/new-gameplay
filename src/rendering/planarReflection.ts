/**
 * src/rendering/planarReflection.ts
 * Half-res CSS-capped linear HDR planar reflection pass across y = 0 (Desktop tier).
 *
 * - Full CSS resolution (cap 1920x1080) at top quality, half (cap 960x540) on lower steps
 * - Linear HalfFloatType target (safe fallback to UnsignedByteType if FBO incomplete)
 * - ZERO tone mapping (renderer.toneMapping stays THREE.NoToneMapping)
 * - Mirrors camera vertically across y = 0 with up = (0, -1, 0) so winding stays FrontSide
 *   and screen-space reflection lookup is exact vec2(screenUv.x, 1.0 - screenUv.y)
 * - Uses renderer.clippingPlanes at y >= -0.02 so submerged basin floor never occludes the reflection
 */

import * as THREE from 'three';

export interface PlanarReflectionPass {
  readonly texture: THREE.Texture;
  readonly isHalfFloat: boolean;
  setSize: (cssWidth: number, cssHeight: number) => void;
  /** Full-resolution reflections for the top quality step, half resolution otherwise. */
  setFullRes: (full: boolean) => void;
  render: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    hideDuringReflection?: THREE.Object3D[],
  ) => void;
  dispose: () => void;
}

export function probeHalfFloatRenderTarget(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.createFramebuffer !== 'function') return false;

  // Enable EXT_color_buffer_float (and optional half_float fallback) without hard-failing
  const extFloat = gl.getExtension('EXT_color_buffer_float');
  const extHalf = gl.getExtension('EXT_color_buffer_half_float');
  if (!extFloat && !extHalf) return false;

  // Detect software SwiftShader renderer safely; still test FBO completeness
  let rt: THREE.WebGLRenderTarget | null = null;
  const prevTarget = renderer.getRenderTarget();
  try {
    rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    renderer.setRenderTarget(rt);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    return status === gl.FRAMEBUFFER_COMPLETE;
  } catch {
    return false;
  } finally {
    renderer.setRenderTarget(prevTarget);
    rt?.dispose();
  }
}

export function createPlanarReflection(
  _renderer: THREE.WebGLRenderer,
  cssWidth: number,
  cssHeight: number,
  canUseHalfFloat: boolean,
): PlanarReflectionPass {
  const isHalfFloat = canUseHalfFloat;
  const textureType = isHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

  let fullRes = true;
  let lastCss: [number, number] = [cssWidth, cssHeight];
  const computeDims = (cw: number, ch: number): [number, number] => [
    Math.max(2, Math.min(fullRes ? 1920 : 960, Math.floor(cw * (fullRes ? 1 : 0.5)))),
    Math.max(2, Math.min(fullRes ? 1080 : 540, Math.floor(ch * (fullRes ? 1 : 0.5)))),
  ];

  const [initW, initH] = computeDims(cssWidth, cssHeight);
  const rt = new THREE.WebGLRenderTarget(initW, initH, {
    type: textureType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
  rt.texture.name = 'PlanarReflectionHDR';

  const mirrorCam = new THREE.PerspectiveCamera();
  const waterClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.03); // keep y >= -0.03
  const tmpPos = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();

  return {
    get texture(): THREE.Texture {
      return rt.texture;
    },
    isHalfFloat,
    setSize(cw: number, ch: number): void {
      lastCss = [cw, ch];
      const [w, h] = computeDims(cw, ch);
      if (rt.width !== w || rt.height !== h) {
        rt.setSize(w, h);
      }
    },
    setFullRes(full: boolean): void {
      fullRes = full;
      const [w, h] = computeDims(lastCss[0], lastCss[1]);
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    },
    render(
      r: THREE.WebGLRenderer,
      scene: THREE.Scene,
      mainCamera: THREE.PerspectiveCamera,
      hideDuringReflection?: THREE.Object3D[],
    ): void {
      mainCamera.updateMatrixWorld();
      mainCamera.getWorldPosition(tmpPos);
      mainCamera.getWorldDirection(tmpDir);
      tmpTarget.copy(tmpPos).addScaledVector(tmpDir, 10.0);

      // Mirror across y = 0 with inverted world up so winding stays FrontSide
      mirrorCam.fov = mainCamera.fov;
      mirrorCam.aspect = mainCamera.aspect;
      mirrorCam.near = mainCamera.near;
      mirrorCam.far = mainCamera.far;
      mirrorCam.position.set(tmpPos.x, -tmpPos.y, tmpPos.z);
      mirrorCam.up.set(0, -1, 0);
      mirrorCam.lookAt(tmpTarget.x, -tmpTarget.y, tmpTarget.z);
      mirrorCam.updateProjectionMatrix();
      mirrorCam.updateMatrixWorld();

      const prevVisibility: boolean[] = [];
      if (hideDuringReflection) {
        for (let i = 0; i < hideDuringReflection.length; i++) {
          const obj = hideDuringReflection[i];
          if (obj) {
            prevVisibility[i] = obj.visible;
            obj.visible = false;
          }
        }
      }

      const prevRT = r.getRenderTarget();
      const prevShadowAuto = r.shadowMap.autoUpdate;
      const prevClip = r.clippingPlanes;
      const prevToneMapping = r.toneMapping;
      const prevXr = r.xr.enabled;

      r.xr.enabled = false;
      r.shadowMap.autoUpdate = false;
      r.toneMapping = THREE.NoToneMapping;
      r.clippingPlanes = [waterClipPlane];
      r.setRenderTarget(rt);
      r.clear(true, true, false);
      r.render(scene, mirrorCam);

      r.setRenderTarget(prevRT);
      r.clippingPlanes = prevClip;
      r.shadowMap.autoUpdate = prevShadowAuto;
      r.toneMapping = prevToneMapping;
      r.xr.enabled = prevXr;

      if (hideDuringReflection) {
        for (let i = 0; i < hideDuringReflection.length; i++) {
          const obj = hideDuringReflection[i];
          const vis = prevVisibility[i];
          if (obj && vis !== undefined) {
            obj.visible = vis;
          }
        }
      }
    },
    dispose(): void {
      rt.dispose();
    },
  };
}
