/**
 * Run state (one reading) and the persistent profile: fun switches + journal.
 */
import { CardId } from './data/cards';
import { hashSeed, randomSeed } from './gen/rng';

export const SKILL_KEYS = ['Q', 'E', 'R'] as const;
export const POSITIONS = ['Past', 'Present', 'Future'] as const;
export const BOSS_STAGE = 3;

export interface Held {
  id: CardId;
  reversed: boolean;
  level: number;
}

export interface SpreadCard {
  id: CardId;
  reversed: boolean;
}

export interface RunState {
  seed: number;
  /** 0,1,2 = Past/Present/Future domains, 3 = The World. */
  stage: number;
  spread: SpreadCard[];
  slots: (Held | null)[];
  hp: number;
  maxHp: number;
  kills: number;
  pairsThisRun: string[];
  result: 'none' | 'death' | 'victory';
  god: boolean;
  walks: number;
}

export interface Switches {
  mastery: boolean;
  discovery: boolean;
  story: boolean;
  power: boolean;
  luck: boolean;
}

export interface Journal {
  endings: string[];
  pairs: string[];
  trueEnding: boolean;
  walks: number;
}

const SW_KEY = 'spread.switches.v1';
const J_KEY = 'spread.journal.v1';

function load<T>(key: string, def: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...def, ...JSON.parse(raw) } : def;
  } catch {
    return def;
  }
}

export const switches: Switches = load(SW_KEY, { mastery: true, discovery: true, story: true, power: true, luck: true });
export const journal: Journal = load(J_KEY, { endings: [], pairs: [], trueEnding: false, walks: 0 });

export function saveSwitches(): void {
  try { localStorage.setItem(SW_KEY, JSON.stringify(switches)); } catch { /* private mode */ }
}

export function saveJournal(): void {
  try { localStorage.setItem(J_KEY, JSON.stringify(journal)); } catch { /* private mode */ }
}

let urlSeedUsed = false;

export const run: RunState = newRunState();

function newRunState(): RunState {
  const q = new URLSearchParams(location.search).get('seed');
  let seed = randomSeed();
  if (q && !urlSeedUsed) {
    seed = /^\d+$/.test(q) ? Number(q) >>> 0 : hashSeed(q);
    urlSeedUsed = true;
  }
  return { seed, stage: 0, spread: [], slots: [null, null, null], hp: 10, maxHp: 10, kills: 0, pairsThisRun: [], result: 'none', god: false, walks: journal.walks };
}

export function newRun(): void {
  const god = run.god;
  Object.assign(run, newRunState());
  run.god = god;
}

export function heldIds(): CardId[] {
  return run.slots.filter((h): h is Held => !!h).map((h) => h.id);
}

export function heldOf(id: CardId): Held | null {
  return run.slots.find((h) => h?.id === id) ?? null;
}

/** Skill multiplier: reversed ×1.5, each upgrade level +30%. */
export function powerOf(h: Held): { mul: number; reversed: boolean; level: number } {
  return { mul: (h.reversed ? 1.5 : 1) * (1 + 0.3 * (h.level - 1)), reversed: h.reversed, level: h.level };
}

export function cooldownOf(base: number, h: Held): number {
  return base * (h.reversed ? 0.8 : 1) * Math.pow(0.88, h.level - 1);
}

export const TRUE_SPREAD: CardId[] = ['star', 'moon', 'hanged'];
