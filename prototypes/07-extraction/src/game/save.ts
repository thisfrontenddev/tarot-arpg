// What survives between runs: the cards you own, and the cards you died with. Kept in the browser.
import { ALL_CARDS, CardId } from './cards';

const KEY = 'arcana-crypt-07-extraction';
export const STARTER: CardId[] = ['tower', 'death', 'moon'];

export interface Save {
  owned: CardId[];
  /** Cards you died with. The dungeon starts each run with them until you win them back. */
  lost: CardId[];
}

function fresh(): Save {
  return { owned: [...STARTER], lost: [] };
}

/** Keeps known card ids, once each. */
function clean(list: unknown): CardId[] {
  return Array.isArray(list) ? ALL_CARDS.filter((c) => list.includes(c)) : [];
}

/** A missing or broken save starts a new player. */
export function loadSave(): Save {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Save> | null;
    if (!raw || !Array.isArray(raw.owned) || !Array.isArray(raw.lost)) return fresh();
    const owned = clean(raw.owned);
    return { owned, lost: clean(raw.lost).filter((c) => !owned.includes(c)) };
  } catch {
    return fresh();
  }
}

/** False if the browser refuses to store it (private windows, blocked storage): the game goes on. */
export function writeSave(s: Save): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function resetSave(): Save {
  const s = fresh();
  writeSave(s);
  return s;
}
