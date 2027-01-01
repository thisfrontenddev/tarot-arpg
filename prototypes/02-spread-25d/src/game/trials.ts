/**
 * One trial per domain. Each trial sets the level's goal, can lock the exit,
 * and hooks into kills, attacks and the clock.
 */
import Phaser from 'phaser';
import type { GameScene } from '../scenes/GameScene';
import type { Enemy } from './enemies';
import type { CardId } from '../data/cards';
import { TILE, Pt } from '../gen/dungeon';
import { DEPTH_FLOOR_DECO, DEPTH_SORT } from '../world/world';
import { SHEET } from '../assets';

export interface Trial {
  /** Short goal line for the HUD. */
  objective(): string;
  exitOpen(): boolean;
  update(dt: number): void;
  onKill?(e: Enemy, executed: boolean): 'corpse' | 'dead';
  playerLight?: number;
  /** Hanged Man: time is stopped for everyone but the Fool. */
  frozen?: () => boolean;
}

/** Floor spots far apart along the path, at the given fractions of the longest path. */
function spreadSpots(s: GameScene, fracs: number[], clear = 10): Pt[] {
  const d = s.d;
  let max = 0;
  for (let i = 0; i < d.distFromStart.length; i++) max = Math.max(max, d.distFromStart[i]);
  const out: Pt[] = [];
  for (const f of fracs) {
    const want = Math.round(max * f);
    let best: Pt | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < d.distFromStart.length; i++) {
      const dd = d.distFromStart[i];
      if (dd < 0 || Math.abs(dd - want) > 6) continue;
      const c = d.cellCenter(i);
      if (!d.circleOpen(c.x, c.y, clear)) continue;
      const near = out.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < 90) || Math.hypot(c.x - s.exitPos.x, c.y - s.exitPos.y) < 60;
      const score = Math.abs(dd - want) + (near ? 100 : 0) + s.rng.next();
      if (score < bestScore) { bestScore = score; best = c; }
    }
    if (best) out.push(best);
  }
  return out;
}

// ------------------------------------------------------------------ Tower

class TowerTrial implements Trial {
  private t = 0;
  private grace = 5;
  private rate: number;
  private order: number[];
  private next = 0;
  private warnNext = 0;
  private collapsed: Uint8Array;
  private warnImgs = new Map<number, Phaser.GameObjects.Image>();
  private rockT = 3;
  front = -1;

  constructor(private s: GameScene) {
    this.rate = s.reversed ? 2.9 : 2.2;
    const d = s.d;
    this.collapsed = new Uint8Array(d.cols * d.rows);
    this.order = [];
    for (let i = 0; i < d.distFromStart.length; i++) if (d.walk[i] && d.distFromStart[i] >= 0) this.order.push(i);
    this.order.sort((a, b) => d.distFromStart[a] - d.distFromStart[b]);
  }

  objective(): string {
    if (this.t < this.grace) return `The keep will fall in ${Math.ceil(this.grace - this.t)}…`;
    return 'Outrun the collapse. Reach the exit.';
  }

  exitOpen(): boolean {
    return true;
  }

  isCollapsed(x: number, y: number): boolean {
    return this.collapsed[this.s.d.cellIndex(x, y)] === 1;
  }

  update(dt: number): void {
    const s = this.s;
    const d = s.d;
    this.t += dt;
    if (this.t < this.grace) return;
    this.front = (this.t - this.grace) * this.rate;
    const exitCell = d.cellIndex(s.exitPos.x, s.exitPos.y);
    const exitDist = d.distFromStart[exitCell];
    const maxFront = exitDist - 3;
    // Warn 5 cells ahead.
    while (this.warnNext < this.order.length && d.distFromStart[this.order[this.warnNext]] < Math.min(maxFront, this.front + 5)) {
      const i = this.order[this.warnNext++];
      const c = d.cellCenter(i);
      const im = s.add.image(c.x, c.y, SHEET, 'floor_8').setDepth(DEPTH_FLOOR_DECO + 1).setTint(0x402020).setAlpha(0).setPipeline('Light2D');
      s.tweens.add({ targets: im, alpha: 0.55, duration: 400 });
      this.warnImgs.set(i, im);
    }
    let fell = 0;
    while (this.next < this.order.length && d.distFromStart[this.order[this.next]] < Math.min(maxFront, this.front)) {
      const i = this.order[this.next++];
      this.collapsed[i] = 1;
      this.warnImgs.get(i)?.destroy();
      this.warnImgs.delete(i);
      const c = d.cellCenter(i);
      const pit = s.add.image(c.x - 8, c.y - 8, SHEET, 'hole').setOrigin(0).setDepth(DEPTH_FLOOR_DECO + 2).setTint(0x2a2024);
      pit.setScale(1, 0.2);
      s.tweens.add({ targets: pit, scaleY: 1, duration: 180 });
      s.add.rectangle(c.x, c.y, 16, 16, 0x050407).setDepth(DEPTH_FLOOR_DECO + 1.5);
      if (fell++ < 2 && Math.random() < 0.3) s.debris(c.x, c.y);
    }
    if (fell && Math.random() < 0.15) s.shake(0.002, 80);
    // Fallers.
    const p = s.player;
    if (!p.dash && this.isCollapsed(p.x, p.y)) this.fall();
    for (const e of s.enemies) if (!e.dead && e.kind !== 'boss' && this.isCollapsed(e.x, e.y)) s.dropEnemy(e);
    if (s.reversed) {
      this.rockT -= dt;
      if (this.rockT <= 0) {
        this.rockT = 1.3 + Math.random() * 0.8;
        const a = Math.random() * Math.PI * 2;
        const r = 10 + Math.random() * 70;
        const x = p.x + Math.cos(a) * r;
        const y = p.y + Math.sin(a) * r;
        if (d.isOpen(x, y)) s.fallingStrike(x, y, 14, 1.0, 'rock', () => {
          s.shake(0.004, 80);
          if (Math.hypot(s.player.x - x, s.player.y - y) < 14) s.hurtPlayer(1, x, y);
          s.damageInCircle(x, y, 14, 25, 50);
        });
      }
    }
  }

  private fall(): void {
    const s = this.s;
    const d = s.d;
    const p = s.player;
    s.hurtPlayer(2, p.x, p.y, true);
    // Land on the nearest safe cell a few steps ahead of the front.
    let best: Pt | null = null;
    let bd = Infinity;
    for (let i = 0; i < d.distFromStart.length; i++) {
      const dd = d.distFromStart[i];
      if (!d.walk[i] || dd < this.front + 4 || dd > this.front + 12) continue;
      const c = d.cellCenter(i);
      if (!d.circleOpen(c.x, c.y, 6)) continue;
      const k = Math.hypot(c.x - p.x, c.y - p.y);
      if (k < bd) { bd = k; best = c; }
    }
    if (best) s.teleportPlayer(best.x, best.y);
    s.hud()?.message('You fell. Keep running!', '#ff9a80');
  }
}

// ------------------------------------------------------------------ Moon

interface Lantern {
  x: number;
  y: number;
  lit: boolean;
  prog: number;
  sprite: Phaser.GameObjects.Image;
  light: Phaser.GameObjects.Light;
}

class MoonTrial implements Trial {
  lanterns: Lantern[] = [];
  private huntT = 10;
  private g: Phaser.GameObjects.Graphics;
  playerLight = 62;

  constructor(private s: GameScene) {
    const n = s.reversed ? 4 : 3;
    const fr = n === 3 ? [0.3, 0.55, 0.8] : [0.25, 0.45, 0.65, 0.85];
    for (const p of spreadSpots(s, fr)) {
      const sprite = s.add.image(p.x, p.y, 'lantern_off').setOrigin(0.5, 1).setDepth(DEPTH_SORT + p.y);
      s.add.image(p.x, p.y, 'shadow').setDepth(DEPTH_SORT + p.y - 0.5);
      const light = s.lights.addLight(p.x, p.y - 10, 34, 0x8a70d0, 0.9);
      this.lanterns.push({ x: p.x, y: p.y, lit: false, prog: 0, sprite, light });
    }
    this.g = s.add.graphics().setDepth(DEPTH_SORT + 100000);
  }

  objective(): string {
    const lit = this.lanterns.filter((l) => l.lit).length;
    return lit < this.lanterns.length ? `Light the lanterns: ${lit} / ${this.lanterns.length}. Stand next to one.` : 'The way is open. Reach the gate.';
  }

  exitOpen(): boolean {
    return this.lanterns.every((l) => l.lit);
  }

  update(dt: number): void {
    const s = this.s;
    const p = s.player;
    this.g.clear();
    for (const l of this.lanterns) {
      if (l.lit) {
        l.light.intensity = 1.6 + Math.sin(s.time.now / 180 + l.x) * 0.15;
        continue;
      }
      const near = Math.hypot(p.x - l.x, p.y - l.y) < 16;
      l.prog = near ? l.prog + dt / 1.2 : Math.max(0, l.prog - dt);
      l.light.intensity = 0.9 + Math.sin(s.time.now / 300 + l.x) * 0.3;
      if (l.prog > 0) {
        this.g.lineStyle(1.5, 0xd9c8ff, 0.9);
        this.g.beginPath();
        this.g.arc(l.x, l.y - 24, 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, l.prog));
        this.g.strokePath();
      }
      if (l.prog >= 1) {
        l.lit = true;
        l.sprite.setTexture('lantern_on');
        l.light.radius = 120;
        l.light.color.set(0.85, 0.7, 1);
        s.fxRing(l.x, l.y - 8, 20, 0xd9c8ff);
        const left = this.lanterns.filter((o) => !o.lit).length;
        s.hud()?.message(left ? `A lantern burns. ${left} left.` : 'Every lantern burns. The gate opens.', '#d9c8ff');
        if (!left) s.openExit();
        this.huntT = Math.min(this.huntT, 2);
      }
    }
    this.huntT -= dt;
    if (this.huntT <= 0) {
      this.huntT = s.reversed ? 8 : 12;
      s.spawnHunter();
    }
  }
}

// ------------------------------------------------------------------ Death

class DeathTrial implements Trial {
  executed = 0;
  need: number;

  constructor(private s: GameScene) {
    this.need = s.reversed ? 10 : 8;
    s.corpseTime = s.reversed ? 3 : 4;
  }

  objective(): string {
    return this.executed < this.need ? `Executions: ${this.executed} / ${this.need}. Strike corpses before they rise.` : 'Death is satisfied. Reach the gate.';
  }

  exitOpen(): boolean {
    return this.executed >= this.need;
  }

  update(): void {
    /* driven by kills */
  }

  onKill(_e: Enemy, executed: boolean): 'corpse' | 'dead' {
    if (!executed) return 'corpse';
    this.executed++;
    if (this.executed === this.need) {
      this.s.hud()?.message('Enough souls. The gate opens.', '#9dffc0');
      this.s.openExit();
    }
    // Keep the level populated so the quota stays reachable.
    const alive = this.s.enemies.filter((e) => !e.dead).length;
    if (alive < 6 && this.executed < this.need) this.s.spawnHunter('husk');
    return 'dead';
  }
}

// ------------------------------------------------------------------ Star

interface FallenStar {
  x: number;
  y: number;
  t: number;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  light: Phaser.GameObjects.Light;
}

class StarTrial implements Trial {
  caught = 0;
  need: number;
  private dropT = 1.5;
  private stars: FallenStar[] = [];

  constructor(private s: GameScene) {
    this.need = s.reversed ? 8 : 6;
  }

  objective(): string {
    return this.caught < this.need ? `Catch falling stars: ${this.caught} / ${this.need}` : 'The sky is pleased. Reach the gate.';
  }

  exitOpen(): boolean {
    return this.caught >= this.need;
  }

  update(dt: number): void {
    const s = this.s;
    const p = s.player;
    this.dropT -= dt;
    if (this.dropT <= 0 && this.caught < this.need + 2) {
      this.dropT = 2.4 + Math.random() * 0.8;
      for (let tries = 0; tries < 10; tries++) {
        const a = Math.random() * Math.PI * 2;
        const r = 35 + Math.random() * 75;
        const x = p.x + Math.cos(a) * r;
        const y = p.y + Math.sin(a) * r;
        if (!s.d.circleOpen(x, y, 6)) continue;
        s.fallingStrike(x, y, 10, 1.3, 'star_pickup', () => {
          if (s.reversed && Math.hypot(s.player.x - x, s.player.y - y) < 10) s.hurtPlayer(1, x, y);
          s.fxRing(x, y, 14, 0xfff0b0);
          const img = s.add.image(x, y, 'star_pickup').setOrigin(0.5, 1).setDepth(DEPTH_SORT + y);
          const glow = s.add.image(x, y - 4, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe080).setScale(0.5).setDepth(DEPTH_SORT + y + 0.1);
          const light = s.lights.addLight(x, y - 6, 60, 0xffe080, 1.4);
          this.stars.push({ x, y, t: 4, img, glow, light });
        });
        break;
      }
    }
    for (const st of this.stars) {
      st.t -= dt;
      const k = Math.max(0, Math.min(1, st.t / 4));
      st.img.setScale(0.5 + 0.5 * k).setAlpha(st.t < 1 ? (Math.floor(st.t * 10) % 2 ? 0.4 : 1) : 1);
      st.img.y = st.y - 2 - Math.sin(s.time.now / 200 + st.x) * 1.5;
      st.light.intensity = 1.4 * k;
      if (Math.hypot(p.x - st.x, p.y - st.y) < 10) {
        st.t = -1;
        this.caught++;
        s.healPlayer(1);
        s.dmgMul += 0.08;
        s.fxText(st.x, st.y - 16, 'caught!', '#fff0b0', 9);
        if (this.caught === this.need) {
          s.hud()?.message('Enough starlight. The gate opens.', '#fff0b0');
          s.openExit();
        }
      }
      if (st.t <= 0) {
        st.img.destroy();
        st.glow.destroy();
        s.lights.removeLight(st.light);
      }
    }
    this.stars = this.stars.filter((st) => st.t > 0);
  }
}

// ------------------------------------------------------------------ Chariot

class ChariotTrial implements Trial {
  private t = 0;
  private champ: Enemy | null = null;
  private total: number;

  constructor(private s: GameScene) {
    this.total = Math.max(1, s.d.pathDist(s.exitPos.x, s.exitPos.y));
  }

  objective(): string {
    const p = this.s.player;
    const pct = Math.round(100 * Math.max(0, this.s.d.pathDist(p.x, p.y)) / this.total);
    if (this.t < 3) return 'Something is coming. Run.';
    return `The champion hunts you. Reach the end of the road: ${Math.min(100, pct)}%`;
  }

  exitOpen(): boolean {
    return true;
  }

  update(dt: number): void {
    const s = this.s;
    this.t += dt;
    if (!this.champ && this.t > 3) {
      const st = s.d.start;
      this.champ = s.spawnEnemyAt('champion', st.x, st.y, 1);
      this.champ.aggro = true;
      if (s.reversed) this.champ.speed = 60;
      s.hud()?.message('The champion of the Chariot gives chase!', '#f2b134');
      s.shake(0.006, 300);
    }
    if (this.champ && !this.champ.dead) {
      // Never lose the Fool: the champion always knows where you are.
      this.champ.aggro = true;
      const d = Math.hypot(this.champ.x - s.player.x, this.champ.y - s.player.y);
      if (d > 220) {
        // Catch up out of sight.
        const p = s.d.nearestFloor(s.player.x - Math.cos(s.player.aim) * 150, s.player.y - Math.sin(s.player.aim) * 150);
        if (!s.cameras.main.worldView.contains(p.x, p.y)) { this.champ.x = p.x; this.champ.y = p.y; }
      }
    }
  }
}

// ------------------------------------------------------------------ Hanged Man

interface Seal {
  x: number;
  y: number;
  hp: number;
  sprite: Phaser.GameObjects.Image;
  light: Phaser.GameObjects.Light;
}

class HangedTrial implements Trial {
  seals: Seal[] = [];
  private t = 0;
  private still = false;
  private normalLen: number;
  private stillLen: number;

  constructor(private s: GameScene) {
    this.normalLen = s.reversed ? 5.5 : 6;
    this.stillLen = s.reversed ? 1.9 : 2.6;
    const hp = s.reversed ? 4 : 3;
    for (const p of spreadSpots(s, [0.3, 0.55, 0.8])) {
      const sprite = s.add.image(p.x, p.y, 'seal').setOrigin(0.5, 1).setDepth(DEPTH_SORT + p.y);
      s.add.image(p.x, p.y, 'shadow').setDepth(DEPTH_SORT + p.y - 0.5);
      const light = s.lights.addLight(p.x, p.y - 10, 50, 0x60e0d0, 1.1);
      this.seals.push({ x: p.x, y: p.y, hp, sprite, light });
      s.addProp({ x: p.x, y: p.y - 6, r: 7, onHit: () => this.hitSeal(p.x, p.y) });
    }
  }

  frozen = (): boolean => this.still;

  objective(): string {
    const left = this.seals.filter((x) => x.hp > 0).length;
    const phase = this.still ? 'Time is still: strike!' : `Stillness in ${Math.max(0, Math.ceil(this.normalLen - this.t))}`;
    return left ? `Break the seals: ${this.seals.length - left} / ${this.seals.length}.  ${phase}` : 'The seals are broken. Reach the gate.';
  }

  exitOpen(): boolean {
    return this.seals.every((x) => x.hp <= 0);
  }

  private hitSeal(x: number, y: number): boolean {
    const s = this.s;
    const seal = this.seals.find((q) => q.x === x && q.y === y);
    if (!seal || seal.hp <= 0) return false;
    if (!this.still) {
      s.fxText(x, y - 24, 'only in stillness', '#9fe0d0', 8);
      return true;
    }
    seal.hp--;
    seal.sprite.setTintFill(0xffffff);
    s.time.delayedCall(70, () => seal.sprite.clearTint());
    s.shake(0.003, 60);
    for (let k = 0; k < 6; k++) s.spark(x, y - 10, 0x7fe0ff, 24);
    if (seal.hp <= 0) {
      seal.sprite.setAlpha(0.3).setTint(0x406060);
      s.lights.removeLight(seal.light);
      s.fxRing(x, y - 8, 24, 0x7fe0ff);
      const left = this.seals.filter((q) => q.hp > 0).length;
      s.hud()?.message(left ? `A seal breaks. ${left} left.` : 'The last seal breaks. The gate opens.', '#9fe0d0');
      if (!left) s.openExit();
    }
    return true;
  }

  update(dt: number): void {
    const s = this.s;
    this.t += dt;
    if (!this.still && this.t >= this.normalLen) {
      this.still = true;
      this.t = 0;
      s.setStillness(true);
    } else if (this.still && this.t >= this.stillLen) {
      this.still = false;
      this.t = 0;
      s.setStillness(false);
    }
    if (!this.still && this.normalLen - this.t < 1 && Math.floor(this.t * 6) !== Math.floor((this.t - dt) * 6)) {
      s.fxRing(s.player.x, s.player.y - 10, 18, 0x9fe0d0);
    }
  }
}

export function makeTrial(s: GameScene, id: CardId): Trial {
  switch (id) {
    case 'tower': return new TowerTrial(s);
    case 'moon': return new MoonTrial(s);
    case 'death': return new DeathTrial(s);
    case 'star': return new StarTrial(s);
    case 'chariot': return new ChariotTrial(s);
    case 'hanged': return new HangedTrial(s);
  }
}

/** The World's arena has no trial beyond the fight itself. */
export class BossTrial implements Trial {
  objective(): string {
    return 'Defeat The World, reversed.';
  }
  exitOpen(): boolean {
    return false;
  }
  update(): void {
    /* the fight is the trial */
  }
}

export const TILE_PX = TILE;
