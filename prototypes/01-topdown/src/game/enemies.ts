import Phaser from 'phaser';
import type { GameScene, Target } from '../scenes/GameScene';
import type { BossState } from './boss';

export type EnemyKind = 'husk' | 'archer' | 'charger' | 'stalker' | 'boss';

export interface EnemyStats {
  name: string;
  hp: number;
  speed: number;
  r: number;
  dmg: number;
  tex: string;
}

export const ENEMY_STATS: Record<EnemyKind, EnemyStats> = {
  husk: { name: 'Husk', hp: 34, speed: 95, r: 14, dmg: 10, tex: 'e-husk' },
  archer: { name: 'Archer', hp: 24, speed: 82, r: 13, dmg: 8, tex: 'e-archer' },
  charger: { name: 'Charger', hp: 44, speed: 100, r: 16, dmg: 16, tex: 'e-charger' },
  stalker: { name: 'Stalker', hp: 28, speed: 175, r: 13, dmg: 12, tex: 'e-stalker' },
  boss: { name: 'The World', hp: 1500, speed: 70, r: 50, dmg: 14, tex: 'e-boss' },
};

export type EState = 'idle' | 'chase' | 'windup' | 'charge' | 'stunned' | 'hidden' | 'reveal' | 'corpse';

export class Enemy {
  readonly r: number;
  readonly speed: number;
  readonly dmg: number;
  hp: number;
  maxHp: number;
  sprite: Phaser.GameObjects.Image;
  state: EState = 'idle';
  t = 0;
  windupTotal = 0;
  cd = 0;
  kx = 0;
  ky = 0;
  aggro = false;
  dead = false;
  corpse = false;
  revived = false;
  frozen = false;
  flashT = 0;
  dirX = 0;
  dirY = 0;
  wanderT = 0;
  strafe = 1;
  hitPlayer = false;
  boss?: BossState;

  constructor(scene: Phaser.Scene, readonly kind: EnemyKind, public x: number, public y: number, hpMul = 1) {
    const st = ENEMY_STATS[kind];
    this.r = st.r;
    this.speed = st.speed;
    this.dmg = st.dmg;
    this.hp = this.maxHp = Math.round(st.hp * hpMul);
    this.sprite = scene.add.image(x, y, st.tex).setDepth(kind === 'boss' ? 12 : 10);
    this.cd = Math.random() * 0.8;
  }
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export function updateEnemy(s: GameScene, e: Enemy, dt: number): void {
  e.cd -= dt;
  e.t -= dt;
  const spd = s.slowAt(e.x, e.y) ? 0.5 : 1;

  if (e.state === 'hidden') {
    const p = s.player;
    if (!s.playerInvisible() && dist(e, p) < 190) {
      e.state = 'reveal';
      e.t = 0.35;
      e.aggro = true;
      s.fxText(e.x, e.y - 24, '!', '#f2b134', 26);
    }
    return;
  }
  if (e.state === 'reveal') {
    if (e.t <= 0) e.state = 'chase';
    return;
  }

  const tgt = s.enemyTarget(e);
  switch (e.kind) {
    case 'husk':
      melee(s, e, dt, tgt, 0.42, 16, 1.0, e.speed * spd);
      break;
    case 'stalker':
      melee(s, e, dt, tgt, 0.28, 14, 0.8, e.speed * spd);
      break;
    case 'archer':
      archer(s, e, dt, tgt, spd);
      break;
    case 'charger':
      charger(s, e, dt, tgt, spd);
      break;
    default:
      break;
  }
}

function wander(s: GameScene, e: Enemy, dt: number) {
  e.wanderT -= dt;
  if (e.wanderT <= 0) {
    e.wanderT = 1 + Math.random() * 2;
    if (Math.random() < 0.4) { e.dirX = 0; e.dirY = 0; } else {
      const a = Math.random() * Math.PI * 2;
      e.dirX = Math.cos(a);
      e.dirY = Math.sin(a);
    }
  }
  if (e.dirX || e.dirY) {
    const blocked = s.moveCircle(e, e.dirX * e.speed * 0.3 * dt, e.dirY * e.speed * 0.3 * dt, e.r);
    if (blocked) e.wanderT = 0;
  }
}

function melee(s: GameScene, e: Enemy, dt: number, tgt: Target | null, windup: number, reach: number, cd: number, speed: number) {
  if (e.state === 'windup') {
    if (e.t <= 0) {
      e.state = 'chase';
      e.cd = cd;
      const p = s.player;
      const a = tgt ? Math.atan2(tgt.y - e.y, tgt.x - e.x) : 0;
      s.fxSwipe(e.x, e.y, a, e.r + reach + 10, 0xff6a50);
      if (tgt && !tgt.decoy && dist(e, p) <= e.r + p.r + reach + 8) s.hurtPlayer(e.dmg, e.x, e.y);
    }
    return;
  }
  if (!tgt) { wander(s, e, dt); return; }
  e.state = 'chase';
  const d = dist(e, tgt);
  if (d <= e.r + s.player.r + reach) {
    if (e.cd <= 0) { e.state = 'windup'; e.t = e.windupTotal = windup; }
  } else {
    s.steer(e, tgt, speed, dt);
  }
}

function archer(s: GameScene, e: Enemy, dt: number, tgt: Target | null, spd: number) {
  if (e.state === 'windup') {
    if (e.t <= 0) {
      e.state = 'chase';
      e.cd = 1.8 + Math.random() * 0.5;
      if (tgt) {
        const a = Math.atan2(tgt.y - e.y, tgt.x - e.x);
        s.spawnEnemyBullet(e.x, e.y, a, 270, e.dmg, 'b-bolt', 6);
      }
    }
    return;
  }
  if (!tgt) { wander(s, e, dt); return; }
  const d = dist(e, tgt);
  const los = s.level.lineOfSight(e.x, e.y, tgt.x, tgt.y);
  const speed = e.speed * spd;
  if (los && e.cd <= 0 && d < 480) {
    e.state = 'windup';
    e.t = e.windupTotal = 0.45;
  } else if (d < 190 && los) {
    const dx = e.x - tgt.x;
    const dy = e.y - tgt.y;
    const L = Math.hypot(dx, dy) || 1;
    if (s.moveCircle(e, (dx / L) * speed * dt, (dy / L) * speed * dt, e.r)) e.strafe *= -1;
  } else if (d > 330 || !los) {
    s.steer(e, tgt, speed, dt);
  } else {
    const dx = tgt.x - e.x;
    const dy = tgt.y - e.y;
    const L = Math.hypot(dx, dy) || 1;
    if (Math.random() < dt * 0.4) e.strafe *= -1;
    if (s.moveCircle(e, (-dy / L) * e.strafe * speed * 0.6 * dt, (dx / L) * e.strafe * speed * 0.6 * dt, e.r)) e.strafe *= -1;
  }
}

function charger(s: GameScene, e: Enemy, dt: number, tgt: Target | null, spd: number) {
  if (e.state === 'windup') {
    if (e.t <= 0) { e.state = 'charge'; e.t = 0.5; e.hitPlayer = false; }
    return;
  }
  if (e.state === 'charge') {
    const v = 600 * spd;
    const blocked = s.moveCircle(e, e.dirX * v * dt, e.dirY * v * dt, e.r);
    const p = s.player;
    if (!e.hitPlayer && dist(e, p) < e.r + p.r + 4) {
      e.hitPlayer = true;
      s.hurtPlayer(e.dmg, e.x, e.y);
    }
    if (blocked) {
      e.state = 'stunned';
      e.t = 0.8;
      s.shake(0.004, 80);
      s.fxText(e.x, e.y - 22, 'stunned', '#f0c890', 14);
    } else if (e.t <= 0) {
      e.state = 'stunned';
      e.t = 0.45;
    }
    return;
  }
  if (e.state === 'stunned') {
    if (e.t <= 0) { e.state = 'chase'; e.cd = 1.1; }
    return;
  }
  if (!tgt) { wander(s, e, dt); return; }
  e.state = 'chase';
  const d = dist(e, tgt);
  if (e.cd <= 0 && d < 330 && s.level.lineOfSight(e.x, e.y, tgt.x, tgt.y)) {
    const L = d || 1;
    e.dirX = (tgt.x - e.x) / L;
    e.dirY = (tgt.y - e.y) / L;
    e.state = 'windup';
    e.t = e.windupTotal = 0.65;
  } else {
    s.steer(e, tgt, e.speed * spd, dt);
  }
}
