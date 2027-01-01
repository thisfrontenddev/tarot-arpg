import type { CardId } from './data/cards';
import { randomSeed } from './gen/rng';

/** Skill slot keys. W is taken by movement, so the spread sits on Q / E / R. */
export const SKILL_KEYS = ['Q', 'E', 'R'] as const;
export const REGULAR_LEVELS = 3;
export const BOSS_LEVEL = REGULAR_LEVELS + 1;

export interface RunState {
  seed: number;
  /** The level to play next, 1..BOSS_LEVEL. */
  level: number;
  slots: (CardId | null)[];
  /** Every card picked, in order. */
  taken: CardId[];
  /** Which card themed each level (index 0 = level 1). */
  levelThemes: CardId[];
  hp: number;
  maxHp: number;
  kills: number;
  startTime: number;
  result: 'victory' | 'death' | null;
  god: boolean;
}

export const run: RunState = makeRun(randomSeed());

function makeRun(seed: number): RunState {
  return {
    seed,
    level: 1,
    slots: [null, null, null],
    taken: [],
    levelThemes: [],
    hp: 100,
    maxHp: 100,
    kills: 0,
    startTime: performance.now(),
    result: null,
    god: false,
  };
}

export function newRun(seed?: number): void {
  const god = run.god;
  Object.assign(run, makeRun(seed ?? seedFromUrl() ?? randomSeed()));
  run.god = god;
}

let urlSeedUsed = false;
function seedFromUrl(): number | null {
  if (urlSeedUsed) return null;
  urlSeedUsed = true;
  const s = new URLSearchParams(location.search).get('seed');
  const n = s ? Number(s) : NaN;
  return Number.isFinite(n) ? n >>> 0 : null;
}

export function heldCards(): CardId[] {
  return run.slots.filter((c): c is CardId => c !== null);
}
