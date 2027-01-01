/**
 * The World (XXI). Three attack patterns, cycled:
 *  - Orbit: rings of bullets that spiral out
 *  - Continents: telegraphed blasts that land where you stand
 *  - Axis: locks on, then dashes across the arena
 * At 50% health it turns: brief immunity, summons husks, everything gets faster and denser.
 */
import type { GameScene } from '../scenes/GameScene';
import type { Enemy } from './enemies';

export type BossMode = 'rest' | 'orbit' | 'continents' | 'axis' | 'turn';

export interface BossState {
  phase: 1 | 2;
  mode: BossMode;
  t: number;
  step: number;
  count: number;
  angle: number;
  spin: number;
  cycle: number;
  trailT: number;
  contactCd: number;
}

export function createBossState(): BossState {
  return { phase: 1, mode: 'rest', t: 1.8, step: 0, count: 0, angle: 0, spin: 1, cycle: 0, trailT: 0, contactCd: 0 };
}

export const PATTERN_NAMES: Record<BossMode, string> = {
  rest: '', turn: 'The World turns', orbit: 'Orbit', continents: 'Continents', axis: 'Axis',
};

export function updateBoss(s: GameScene, e: Enemy, dt: number): void {
  const b = e.boss!;
  const p = s.player;
  const p2 = b.phase === 2;
  b.t -= dt;
  b.contactCd -= dt;

  if (b.phase === 1 && e.hp <= e.maxHp / 2) {
    b.phase = 2;
    b.mode = 'turn';
    b.t = 1.6;
    e.state = 'chase';
    s.bossPhaseTwo(e);
    return;
  }

  const d = Math.hypot(p.x - e.x, p.y - e.y);
  if (d < e.r + p.r && b.contactCd <= 0) {
    b.contactCd = 0.6;
    s.hurtPlayer(e.dmg, e.x, e.y);
  }

  switch (b.mode) {
    case 'turn':
      if (b.t <= 0) { b.mode = 'rest'; b.t = 0.6; }
      break;

    case 'rest': {
      // Drift to keep a middle distance from the player.
      const want = d > 260 ? 1 : d < 170 ? -1 : 0;
      if (want) s.moveCircle(e, ((p.x - e.x) / d) * e.speed * want * dt, ((p.y - e.y) / d) * e.speed * want * dt, e.r);
      if (b.t <= 0) startPattern(s, e, b);
      break;
    }

    case 'orbit':
      if (b.t <= 0) {
        const n = p2 ? 22 : 16;
        for (let k = 0; k < n; k++) s.spawnEnemyBullet(e.x, e.y, b.angle + (k * Math.PI * 2) / n, p2 ? 205 : 175, 12, 'b-orb', 9);
        b.angle += (p2 ? 0.16 : 0.2) * b.spin;
        b.count--;
        b.t = p2 ? 0.3 : 0.48;
        if (b.count <= 0) endPattern(b, p2 ? 0.9 : 1.2);
      }
      break;

    case 'continents':
      if (b.t <= 0 && b.count > 0) {
        const first = b.step === 0;
        b.step++;
        const off = first ? 0 : 60 + Math.random() * 140;
        const a = Math.random() * Math.PI * 2;
        const x = p.x + Math.cos(a) * off;
        const y = p.y + Math.sin(a) * off;
        s.telegraph(x, y, 80, p2 ? 0.85 : 1.0, 0x4f9a5a, () => {
          s.fxRing(x, y, 80, 0x7fdc8a);
          s.shake(0.004, 70);
          if (Math.hypot(s.player.x - x, s.player.y - y) < 80 + s.player.r * 0.5) s.hurtPlayer(18, x, y);
        }, 'enemy');
        b.count--;
        b.t = p2 ? 0.15 : 0.26;
        if (b.count <= 0) {
          if (p2) {
            s.timer(1.0, () => {
              for (let k = 0; k < 14; k++) s.spawnEnemyBullet(e.x, e.y, (k * Math.PI * 2) / 14, 190, 12, 'b-orb', 9);
            });
          }
          endPattern(b, 1.6);
        }
      }
      break;

    case 'axis':
      if (b.step === 0) {
        // Windup: track the player until late in the windup, then lock.
        if (b.t > 0.25) {
          const L = d || 1;
          e.dirX = (p.x - e.x) / L;
          e.dirY = (p.y - e.y) / L;
        }
        if (b.t <= 0) { b.step = 1; b.t = 1.0; e.state = 'charge'; }
      } else {
        const v = p2 ? 1050 : 900;
        const blocked = s.moveCircle(e, e.dirX * v * dt, e.dirY * v * dt, e.r);
        if (p2) {
          b.trailT -= dt;
          if (b.trailT <= 0) {
            b.trailT = 0.07;
            const a = Math.atan2(e.dirY, e.dirX);
            s.spawnEnemyBullet(e.x, e.y, a + Math.PI / 2, 120, 10, 'b-orb', 8);
            s.spawnEnemyBullet(e.x, e.y, a - Math.PI / 2, 120, 10, 'b-orb', 8);
          }
        }
        if (blocked || b.t <= 0) {
          if (blocked) s.shake(0.008, 120);
          b.count--;
          if (b.count > 0) { b.step = 0; b.t = p2 ? 0.5 : 0.7; e.state = 'windup'; e.windupTotal = b.t; }
          else { e.state = 'chase'; endPattern(b, 1.3); }
        }
      }
      break;
  }
}

function startPattern(s: GameScene, e: Enemy, b: BossState) {
  const p2 = b.phase === 2;
  const order: BossMode[] = ['orbit', 'continents', 'axis'];
  b.mode = order[b.cycle % 3];
  b.cycle++;
  b.step = 0;
  if (p2 && b.cycle % 3 === 0) s.summonAround(e, 2);
  s.bossAnnounce(PATTERN_NAMES[b.mode]);
  switch (b.mode) {
    case 'orbit':
      b.count = p2 ? 8 : 5;
      b.t = 0.3;
      b.spin = Math.random() < 0.5 ? 1 : -1;
      break;
    case 'continents':
      b.count = p2 ? 9 : 5;
      b.t = 0.2;
      break;
    case 'axis':
      b.count = p2 ? 3 : 2;
      b.t = p2 ? 0.6 : 0.8;
      e.state = 'windup';
      e.windupTotal = b.t;
      break;
    default:
      break;
  }
}

function endPattern(b: BossState, rest: number) {
  b.mode = 'rest';
  b.t = rest;
}
