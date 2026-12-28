/**
 * Style Multiplier, Grading & Safe Local Leaderboard — src/sim/scoring.ts
 * 100% DOM-free, Three-free, zero external imports.
 */

import type { LeaderboardEntry, SimState, StyleGrade } from './types';

const LEADERBOARD_STORAGE_KEY = 'antinode_daily_leaderboard_v1';
const MAX_LEADERBOARD_ENTRIES = 25;

/** Map style multiplier (1..12) to Style Grade (C → B → A → S → SS → Ω). */
export function multiplierToGrade(multiplier: number): StyleGrade {
  if (multiplier >= 11) return 'Ω';
  if (multiplier >= 8) return 'SS';
  if (multiplier >= 6) return 'S';
  if (multiplier >= 4) return 'A';
  if (multiplier >= 2) return 'B';
  return 'C';
}

/** Style point thresholds for each integer multiplier from 1× to 12×. */
export function pointsToMultiplier(stylePoints: number): number {
  if (stylePoints <= 0) return 1;
  const mult = 1 + Math.floor(Math.sqrt(stylePoints / 120));
  return Math.max(1, Math.min(12, mult));
}

/** Award score + style points, updating multiplier and grade deterministically. */
export function awardScore(state: SimState, basePoints: number, styleBonus: number = basePoints * 0.45): void {
  if (basePoints <= 0 && styleBonus <= 0) return;

  state.stylePoints = Math.min(20000, state.stylePoints + styleBonus);
  state.styleMultiplier = pointsToMultiplier(state.stylePoints);
  state.styleGrade = multiplierToGrade(state.styleMultiplier);
  state.styleDecayTimer = 4.2;

  const gained = Math.round(basePoints * state.styleMultiplier);
  state.score += gained;
}

/** Decay style points slowly when player goes quiet for > 4.2 s. */
export function tickStyleDecay(state: SimState, dt: number): void {
  if (state.styleDecayTimer > 0) {
    state.styleDecayTimer = Math.max(0, state.styleDecayTimer - dt);
    return;
  }
  if (state.stylePoints > 0) {
    state.stylePoints = Math.max(0, state.stylePoints - dt * 190);
    state.styleMultiplier = pointsToMultiplier(state.stylePoints);
    state.styleGrade = multiplierToGrade(state.styleMultiplier);
  }
}

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function getSafeStorage(): StorageLike | null {
  try {
    const g = globalThis as { localStorage?: StorageLike };
    if (g && g.localStorage && typeof g.localStorage.getItem === 'function') {
      return g.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/** Safely validate an unknown parsed leaderboard entry. */
function isValidEntry(raw: unknown): raw is LeaderboardEntry {
  if (typeof raw !== 'object' || raw === null) return false;
  const r = raw as Record<string, unknown>;
  const validGrades = new Set(['C', 'B', 'A', 'S', 'SS', 'Ω']);
  return (
    typeof r['score'] === 'number' &&
    Number.isFinite(r['score']) &&
    typeof r['grade'] === 'string' &&
    validGrades.has(r['grade']) &&
    typeof r['wave'] === 'number' &&
    typeof r['seed'] === 'number' &&
    (r['device'] === 'desktop' || r['device'] === 'touch') &&
    typeof r['date'] === 'string' &&
    typeof r['hash'] === 'string'
  );
}

/** Load Daily Seed leaderboard entries safely (returns [] in Node/private browsing). */
export function loadLeaderboard(): LeaderboardEntry[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LEADERBOARD_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(isValidEntry);
    valid.sort((a, b) => b.score - a.score);
    return valid.slice(0, MAX_LEADERBOARD_ENTRIES);
  } catch {
    return [];
  }
}

/** Save a new Daily Seed leaderboard entry tagged 'desktop' | 'touch'. Returns updated sorted list. */
export function saveLeaderboardEntry(entry: LeaderboardEntry): LeaderboardEntry[] {
  const current = loadLeaderboard();
  const normalized: LeaderboardEntry = {
    score: Math.max(0, Math.round(entry.score)),
    grade: entry.grade,
    wave: Math.max(1, Math.round(entry.wave)),
    seed: entry.seed >>> 0,
    device: entry.device === 'touch' ? 'touch' : 'desktop',
    date: entry.date,
    hash: entry.hash,
  };
  current.push(normalized);
  current.sort((a, b) => b.score - a.score);
  const trimmed = current.slice(0, MAX_LEADERBOARD_ENTRIES);

  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore quota/private-mode storage errors silently
    }
  }
  return trimmed;
}
