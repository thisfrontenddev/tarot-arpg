/**
 * Card pairs: cast A, then B within 2 s, and a named combo fires on top of B.
 */
import type { GameScene } from '../scenes/GameScene';
import type { CardId } from './cards';

export interface PairDef {
  key: string;
  first: CardId;
  second: CardId;
  name: string;
  text: string;
  fire: (s: GameScene, at: { x: number; y: number }, mul: number) => void;
}

export const PAIR_WINDOW = 2;

export const PAIRS: PairDef[] = [
  {
    key: 'tower-star', first: 'tower', second: 'star', name: 'Meteor Shower',
    text: 'The Tower, then The Star: burning stars rain around the cursor.',
    fire(s, at, mul) {
      for (let k = 0; k < 9; k++) {
        s.timer(0.1 * k, () => {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * 50;
          const x = at.x + Math.cos(a) * r;
          const y = at.y + Math.sin(a) * r;
          if (!s.d.isOpen(x, y)) return;
          s.fallingStrike(x, y, 18, 0.45, 'meteor', () => {
            s.damageInCircle(x, y, 18, Math.round(16 * mul), 50);
            s.fxRing(x, y, 18, 0xff9a40);
          });
        });
      }
    },
  },
  {
    key: 'moon-death', first: 'moon', second: 'death', name: 'Silent Reaping',
    text: 'The Moon, then Death: every weakened foe near your decoy is executed.',
    fire(s, _at, mul) {
      const c = s.decoyPos() ?? s.player;
      for (const e of [...s.enemies]) {
        if (e.dead || e.kind === 'boss' || e.kind === 'champion') continue;
        if (Math.hypot(e.x - c.x, e.y - c.y) > 80) continue;
        if (e.corpse || e.hp <= e.maxHp * 0.5 * Math.min(1.4, mul)) s.executeEnemy(e);
      }
      s.fxRing(c.x, c.y, 80, 0x9dffc0);
    },
  },
  {
    key: 'chariot-tower', first: 'chariot', second: 'tower', name: 'Thunder Charge',
    text: 'The Chariot, then The Tower: lightning follows the path of your charge.',
    fire(s, _at, mul) {
      const p = s.player;
      const a = p.aim;
      for (let k = 1; k <= 5; k++) {
        const x = p.x - Math.cos(a) * k * 18;
        const y = p.y - Math.sin(a) * k * 18;
        s.timer(0.08 * k, () => {
          s.fxLightning(x, y, 16);
          s.damageInCircle(x, y, 18, Math.round(14 * mul), 40);
        });
      }
    },
  },
  {
    key: 'hanged-star', first: 'hanged', second: 'star', name: 'Frozen Constellation',
    text: 'The Hanged Man, then The Star: stars hang in the air and strike all at once.',
    fire(s, at, mul) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const x = at.x + Math.cos(a) * 40;
        const y = at.y + Math.sin(a) * 40;
        s.timer(0.9, () => {
          const ang = Math.atan2(at.y - y, at.x - x);
          s.spawnPlayerProjectile({ x, y, angle: ang, speed: 140, dmg: Math.round(14 * mul), r: 4, life: 1.2, homing: 4, tex: 'pstar', light: 0xbfeaff });
        });
        s.fxStarMark(x, y, 0.9);
      }
    },
  },
];

export function findPair(first: CardId, second: CardId): PairDef | null {
  return PAIRS.find((p) => p.first === first && p.second === second) ?? null;
}
