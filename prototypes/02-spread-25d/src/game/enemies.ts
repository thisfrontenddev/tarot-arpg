/**
 * Enemy kinds, stats and AI. Sprites come from the CC0 pack and depend on the domain.
 * Distances are world px (16 px tiles); the camera zooms 3x.
 */
import Phaser from 'phaser';
import type { GameScene, Target } from '../scenes/GameScene';
import type { BossState } from './boss';
import { SHEET } from '../assets';

export type EnemyKind = 'husk' | 'caster' | 'charger' | 'stalker' | 'champion' | 'boss';

export interface EnemyStats {
  hp: number;
  speed: number;
  r: number;
  dmg: number;
}

export const ENEMY_STATS: Record<EnemyKind, EnemyStats> = {
  husk: { hp: 34, speed: 34, r: 5, dmg: 1 },
  caster: { hp: 24, speed: 28, r: 5, dmg: 1 },
  charger: { hp: 44, speed: 36, r: 6, dmg: 2 },
  stalker: { hp: 26, speed: 60, r: 5, dmg: 1 },
  champion: { hp: 420, speed: 50, r: 10, dmg: 2 },
  boss: { hp: 1400, speed: 26, r: 18, dmg: 2 },
};

export const DEFAULT_SPRITES: Record<EnemyKind, string> = {
  husk: 'skelet', caster: 'orc_shaman', charger: 'chort', stalker: 'imp', champion: 'ogre', boss: '',
};

export type EState = 'idle' | 'chase' | 'windup' | 'charge' | 'stunned' | 'hidden' | 'reveal' | 'corpse';

export class Enemy {
  readonly r: number;
  speed: number;
  readonly dmg: number;
  hp: number;
  maxHp: number;
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  idleAnim: string;
  runAnim: string;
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
  moving = false;
  faceX = 1;
  boss?: BossState;

  constructor(scene: Phaser.Scene, readonly kind: EnemyKind, public x: number, public y: number, base: string, hpMul = 1) {
    const st = ENEMY_STATS[kind];
    this.r = st.r;
    this.speed = st.speed;
    this.dmg = st.dmg;
    this.hp = this.maxHp = Math.round(st.hp * hpMul);
    const anims = scene.anims;
    this.idleAnim = anims.exists(`${base}_idle_anim`) ? `${base}_idle_anim` : `${base}_anim`;
    this.runAnim = anims.exists(`${base}_run_anim`) ? `${base}_run_anim` : this.idleAnim;
    this.shadow = scene.add.image(x, y, 'shadow').setScale(this.r / 5, 1 + (this.r - 5) / 10);
    this.sprite = scene.add.sprite(x, y, SHEET).setOrigin(0.5, 1).setPipeline('Light2D');
    if (anims.exists(this.idleAnim)) this.sprite.play({ key: this.idleAnim, startFrame: Math.floor(Math.random() * 4) });
    this.cd = Math.random() * 0.8;
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
  }
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export function updateEnemy(s: GameScene, e: Enemy, dt: number): void {
  e.cd -= dt;
  e.t -= dt;
  e.moving = false;

  if (e.state === 'hidden') {
    if (!s.playerInvisible() && dist(e, s.player) < 60) {
      e.state = 'reveal';
      e.t = 0.35;
      e.aggro = true;
      s.fxText(e.x, e.y - 20, '!', '#f2b134', 14);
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
      melee(s, e, dt, tgt, 0.45, 7, 1.0);
      break;
    case 'stalker':
      melee(s, e, dt, tgt, 0.3, 6, 0.8);
      break;
    case 'caster':
      caster(s, e, dt, tgt);
      break;
    case 'charger':
      charger(s, e, dt, tgt, 0.65, 200, 0.5);
      break;
    case 'champion':
      charger(s, e, dt, tgt, s.reversed ? 0.5 : 0.65, s.reversed ? 250 : 220, 0.7);
      break;
    default:
      break;
  }
}

function wander(s: GameScene, e: Enemy, dt: number) {
  e.wanderT -= dt;
  if (e.wanderT <= 0) {
    e.wanderT = 1 + Math.random() * 2;
    if (Math.random() < 0.45) { e.dirX = 0; e.dirY = 0; } else {
      const a = Math.random() * Math.PI * 2;
      e.dirX = Math.cos(a);
      e.dirY = Math.sin(a);
    }
  }
  if (e.dirX || e.dirY) {
    e.moving = true;
    e.faceX = e.dirX || e.faceX;
    if (s.moveCircle(e, e.dirX * e.speed * 0.3 * dt, e.dirY * e.speed * 0.3 * dt, e.r)) e.wanderT = 0;
  }
}

function melee(s: GameScene, e: Enemy, dt: number, tgt: Target | null, windup: number, reach: number, cd: number) {
  if (e.state === 'windup') {
    if (e.t <= 0) {
      e.state = 'chase';
      e.cd = cd;
      const p = s.player;
      const a = tgt ? Math.atan2(tgt.y - e.y, tgt.x - e.x) : 0;
      s.fxSwipe(e.x, e.y - 4, a, e.r + reach + 4, 0xff6a50);
      if (tgt && !tgt.decoy && dist(e, p) <= e.r + p.r + reach + 3) s.hurtPlayer(e.dmg, e.x, e.y);
    }
    return;
  }
  if (!tgt) { wander(s, e, dt); return; }
  e.state = 'chase';
  const d = dist(e, tgt);
  e.faceX = Math.sign(tgt.x - e.x) || e.faceX;
  if (d <= e.r + s.player.r + reach) {
    if (e.cd <= 0) { e.state = 'windup'; e.t = e.windupTotal = windup * s.enemyWindupMul; }
  } else {
    s.steer(e, tgt, e.speed * s.enemySpeedMul(e), dt);
    e.moving = true;
  }
}

function caster(s: GameScene, e: Enemy, dt: number, tgt: Target | null) {
  if (e.state === 'windup') {
    if (e.t <= 0) {
      e.state = 'chase';
      e.cd = 1.9 + Math.random() * 0.6;
      if (tgt) s.spawnEnemyBullet(e.x, e.y - 8, Math.atan2(tgt.y - e.y, tgt.x - e.x), 80, e.dmg, 'bolt', 2.5);
    }
    return;
  }
  if (!tgt) { wander(s, e, dt); return; }
  const d = dist(e, tgt);
  e.faceX = Math.sign(tgt.x - e.x) || e.faceX;
  const los = s.d.lineOfSight(e.x, e.y - 4, tgt.x, tgt.y - 4);
  const speed = e.speed * s.enemySpeedMul(e);
  if (los && e.cd <= 0 && d < 150) {
    e.state = 'windup';
    e.t = e.windupTotal = 0.5 * s.enemyWindupMul;
  } else if (d < 60 && los) {
    const dx = e.x - tgt.x;
    const dy = e.y - tgt.y;
    const L = Math.hypot(dx, dy) || 1;
    e.moving = true;
    if (s.moveCircle(e, (dx / L) * speed * dt, (dy / L) * speed * dt, e.r)) e.strafe *= -1;
  } else if (d > 105 || !los) {
    s.steer(e, tgt, speed, dt);
    e.moving = true;
  } else {
    const dx = tgt.x - e.x;
    const dy = tgt.y - e.y;
    const L = Math.hypot(dx, dy) || 1;
    if (Math.random() < dt * 0.4) e.strafe *= -1;
    e.moving = true;
    if (s.moveCircle(e, (-dy / L) * e.strafe * speed * 0.6 * dt, (dx / L) * e.strafe * speed * 0.6 * dt, e.r)) e.strafe *= -1;
  }
}

function charger(s: GameScene, e: Enemy, dt: number, tgt: Target | null, windup: number, v: number, chargeT: number) {
  if (e.state === 'windup') {
    if (e.t <= 0) { e.state = 'charge'; e.t = chargeT; e.hitPlayer = false; }
    return;
  }
  if (e.state === 'charge') {
    const blocked = s.moveCircle(e, e.dirX * v * dt, e.dirY * v * dt, e.r);
    e.moving = true;
    const p = s.player;
    if (!e.hitPlayer && dist(e, p) < e.r + p.r + 2) {
      e.hitPlayer = true;
      s.hurtPlayer(e.dmg, e.x, e.y);
    }
    s.dustAt(e.x, e.y);
    if (blocked) {
      e.state = 'stunned';
      e.t = e.kind === 'champion' ? 0.9 : 0.8;
      s.shake(0.004, 80);
      s.fxText(e.x, e.y - 20, 'stunned', '#f0c890', 9);
    } else if (e.t <= 0) {
      e.state = 'stunned';
      e.t = 0.45;
    }
    return;
  }
  if (e.state === 'stunned') {
    if (e.t <= 0) { e.state = 'chase'; e.cd = e.kind === 'champion' ? (s.reversed ? 0.9 : 1.4) : 1.1; }
    return;
  }
  if (!tgt) { wander(s, e, dt); return; }
  e.state = 'chase';
  const d = dist(e, tgt);
  e.faceX = Math.sign(tgt.x - e.x) || e.faceX;
  const range = e.kind === 'champion' ? 130 : 100;
  if (e.cd <= 0 && d < range && s.d.lineOfSight(e.x, e.y, tgt.x, tgt.y)) {
    const L = d || 1;
    e.dirX = (tgt.x - e.x) / L;
    e.dirY = (tgt.y - e.y) / L;
    e.state = 'windup';
    e.t = e.windupTotal = windup * s.enemyWindupMul;
  } else {
    s.steer(e, tgt, e.speed * s.enemySpeedMul(e), dt);
    e.moving = true;
  }
}
