/**
 * Zero-Text Adaptive Desktop/Touch Onboarding Prompt Helper — src/controls/onboarding.ts
 * 100% DOM-free, Three-free.
 */

import type { InputDeviceKind, KeyCluster, SimState } from '../sim/types';

export interface OnboardingPrompt {
  label: string;
  subLabel?: string;
  worldPos?: { x: number; z: number } | null;
  gesture?: 'tap' | 'hold' | 'swirl' | 'pinch' | 'hammer' | 'chord' | 'vacuum' | null;
}

const CLUSTER_KEYS: Record<KeyCluster, [string, string, string, string]> = {
  QWAS: ['Q', 'W', 'A', 'S'],
  IOKL: ['I', 'O', 'K', 'L'],
  UIJK: ['U', 'I', 'J', 'K'],
};

/**
 * Return the minimal zero-wall onboarding prompt for the current step and input device,
 * or null when onboarding is inactive/completed.
 */
export function getOnboardingPrompt(
  state: SimState,
  device: InputDeviceKind,
  keyCluster: KeyCluster,
): OnboardingPrompt | null {
  if (!state.onboarding.active || state.onboarding.complete) {
    return null;
  }

  const keys = CLUSTER_KEYS[keyCluster];
  const isTouch = device === 'touch' || device === 'pen';
  const step = state.onboarding.step;

  if (step === 0) {
    return {
      label: isTouch ? 'NW' : `[${keys[0]}]`,
      subLabel: isTouch ? 'Tap rim' : 'Drop hammer',
      worldPos: { x: -4.14, z: -4.14 },
      gesture: 'hammer',
    };
  }

  if (step === 1) {
    const target = state.enemies[0];
    const worldPos = target ? { x: target.x, z: target.z } : { x: -1.2, z: -1.2 };
    if (isTouch) {
      return {
        label: 'Hold → Lift',
        subLabel: 'Tap crest / Hold blast',
        worldPos,
        gesture: 'hold',
      };
    }
    return {
      label: 'LMB',
      subLabel: 'Release at crest',
      worldPos,
      gesture: 'tap',
    };
  }

  if (step === 2) {
    if (!state.onboarding.chordHit) {
      return {
        label: isTouch ? 'NW + SW' : `[${keys[2]}] + [${keys[3]}]`,
        subLabel: isTouch ? 'Slide chord' : 'Line front',
        worldPos: { x: -3.2, z: 2.2 },
        gesture: 'chord',
      };
    }
    return {
      label: isTouch ? 'Pinch / [VAC]' : '[SPACE]',
      subLabel: isTouch ? 'Two-finger inward' : 'Vacuum implosion',
      worldPos: { x: 0, z: 1.4 },
      gesture: isTouch ? 'pinch' : 'vacuum',
    };
  }

  if (step === 3) {
    return {
      label: 'ANTINODE',
      subLabel: 'I → IV → V',
      worldPos: { x: 0, z: 0 },
      gesture: null,
    };
  }

  return null;
}
