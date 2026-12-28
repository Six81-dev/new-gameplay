declare module 'n8ao' {
  import type * as THREE from 'three';
  import type { Pass } from 'postprocessing';

  export interface N8AOConfiguration {
    halfRes: boolean;
    transparencyAware: boolean;
    aoSamples: number;
    denoiseSamples: number;
    denoiseIterations: number;
    denoiseRadius: number;
    depthAwareUpsampling: boolean;
    accumulate: boolean;
    aoRadius: number;
    screenSpaceRadius: boolean;
    logarithmicDepthBuffer: boolean;
    biasOffset: number;
    biasMultiplier: number;
    distanceFalloff: number;
    intensity: number;
    aoTones: number;
    renderMode: number;
    gammaCorrection: boolean;
    color: THREE.Color;
    colorMultiply: boolean;
    autoRenderBeauty: boolean;
    depthBufferType: number;
  }

  export class N8AOPostPass extends Pass {
    configuration: N8AOConfiguration;
    scene: THREE.Scene;
    camera: THREE.Camera;
    constructor(scene: THREE.Scene, camera: THREE.Camera, width?: number, height?: number);
    setDisplayMode(mode: 'Combined' | 'AO' | 'No AO' | 'Split' | 'Split AO'): void;
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
    enableDebugMode(): void;
    disableDebugMode(): void;
    setSize(width: number, height: number): void;
    dispose(): void;
  }

  export class N8AOPass {
    configuration: N8AOConfiguration;
    constructor(scene: THREE.Scene, camera: THREE.Camera, width?: number, height?: number);
    setDisplayMode(mode: 'Combined' | 'AO' | 'No AO' | 'Split' | 'Split AO'): void;
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
    setSize(width: number, height: number): void;
    dispose(): void;
  }
}
