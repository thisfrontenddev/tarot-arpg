/**
 * The World, reversed (XXI). Three patterns, cycled in a fixed order (Mastery) or shuffled:
 *  - Orbit: rings of orbs that spiral out
 *  - Continents: telegraphed blasts that land where you stand
 *  - Axis: locks on, then dashes across the arena
 * At 50% it turns: brief immunity, the Reader speaks, summons, everything faster.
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
  fixedOrder: boolean;
}

export function createBossState(fixedOrder: boolean): BossState {
  return { phase: 1, mode: 'rest', t: 2.2, step: 0, count: 0, angle: 0, spin: 1, cycle: 0, trailT: 0, contactCd: 0, fixedOrder };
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
    b.t = 2.2;
    e.state = 'chase';
    s.bossPhaseTwo(e);
    return;
  }

  const d = Math.hypot(p.x - e.x, p.y - e.y);
  if (d < e.r + p.r && b.contactCd <= 0) {
    b.contactCd = 0.7;
    s.hurtPlayer(e.dmg, e.x, e.y);
  }

  switch (b.mode) {
    case 'turn':
      if (b.t <= 0) { b.mode = 'rest'; b.t = 0.6; }
      break;

    case 'rest': {
      const want = d > 85 ? 1 : d < 55 ? -1 : 0;
      if (want) s.moveCircle(e, ((p.x - e.x) / d) * e.speed * want * dt, ((p.y - e.y) / d) * e.speed * want * dt, e.r);
      if (b.t <= 0) startPattern(s, e, b);
      break;
    }

    case 'orbit':
      if (b.t <= 0) {
        const n = p2 ? 20 : 14;
        for (let k = 0; k < n; k++) s.spawnEnemyBullet(e.x, e.y - 14, b.angle + (k * Math.PI * 2) / n, p2 ? 66 : 56, 1, 'orb', 3.2);
        b.angle += (p2 ? 0.16 : 0.2) * b.spin;
        b.count--;
        b.t = p2 ? 0.32 : 0.5;
        if (b.count <= 0) endPattern(b, p2 ? 1.0 : 1.3);
      }
      break;

    case 'continents':
      if (b.t <= 0 && b.count > 0) {
        const first = b.step === 0;
        b.step++;
        const off = first ? 0 : 20 + Math.random() * 45;
        const a = Math.random() * Math.PI * 2;
        const x = p.x + Math.cos(a) * off;
        const y = p.y + Math.sin(a) * off;
        s.telegraph(x, y, 26, p2 ? 0.85 : 1.0, 0x5fae6a, () => {
          s.fxRing(x, y, 26, 0x7fdc8a);
          s.shake(0.004, 70);
          if (Math.hypot(s.player.x - x, s.player.y - y) < 26 + s.player.r * 0.5) s.hurtPlayer(2, x, y);
        }, 'enemy');
        b.count--;
        b.t = p2 ? 0.16 : 0.28;
        if (b.count <= 0) {
          if (p2) s.timer(1.0, () => { for (let k = 0; k < 14; k++) s.spawnEnemyBullet(e.x, e.y - 14, (k * Math.PI * 2) / 14, 60, 1, 'orb', 3.2); });
          endPattern(b, 1.6);
        }
      }
      break;

    case 'axis':
      if (b.step === 0) {
        if (b.t > 0.25) {
          const L = d || 1;
          e.dirX = (p.x - e.x) / L;
          e.dirY = (p.y - e.y) / L;
        }
        if (b.t <= 0) { b.step = 1; b.t = 1.0; e.state = 'charge'; }
      } else {
        const v = p2 ? 330 : 280;
        const blocked = s.moveCircle(e, e.dirX * v * dt, e.dirY * v * dt, e.r);
        if (p2) {
          b.trailT -= dt;
          if (b.trailT <= 0) {
            b.trailT = 0.08;
            const a = Math.atan2(e.dirY, e.dirX);
            s.spawnEnemyBullet(e.x, e.y - 10, a + Math.PI / 2, 38, 1, 'orb', 3);
            s.spawnEnemyBullet(e.x, e.y - 10, a - Math.PI / 2, 38, 1, 'orb', 3);
          }
        }
        if (blocked || b.t <= 0) {
          if (blocked) s.shake(0.008, 120);
          b.count--;
          if (b.count > 0) { b.step = 0; b.t = p2 ? 0.55 : 0.75; e.state = 'windup'; e.windupTotal = b.t; }
          else { e.state = 'chase'; endPattern(b, 1.3); }
        }
      }
      break;
  }
}

function startPattern(s: GameScene, e: Enemy, b: BossState) {
  const p2 = b.phase === 2;
  const order: BossMode[] = ['orbit', 'continents', 'axis'];
  b.mode = b.fixedOrder ? order[b.cycle % 3] : order[Math.floor(Math.random() * 3)];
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
      b.t = p2 ? 0.65 : 0.85;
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
