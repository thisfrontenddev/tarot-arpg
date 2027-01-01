import Phaser from 'phaser';
import { bossTheme, CARD_BY_ID, CardId, GOLD, ThemeDef } from '../data/cards';
import { createBossState, updateBoss } from '../game/boss';
import { Enemy, EnemyKind, updateEnemy } from '../game/enemies';
import { DEFAULT_GEN, generateLevel, Level, poisson, Pt } from '../gen/levelgen';
import { Circle, paintLevel } from '../gen/paint';
import { hashSeed, RNG } from '../gen/rng';
import { BOSS_LEVEL, run, SKILL_KEYS } from '../run';
import { SERIF } from '../ui/cardFace';
import { Hud } from '../ui/hud';

export interface Target {
  x: number;
  y: number;
  decoy: boolean;
}

interface Dash {
  vx: number;
  vy: number;
  t: number;
  onTouch?: (e: Enemy) => void;
  hit: Set<Enemy>;
  ghostT: number;
  tint: number;
}

export interface PlayerState {
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  aim: number;
  attackCd: number;
  dodgeCd: number;
  iframeT: number;
  invisibleT: number;
  dash: Dash | null;
}

interface Projectile {
  obj: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  owner: 'player' | 'enemy';
  life: number;
  homing: number;
  speed: number;
  target: Enemy | null;
  dead: boolean;
}

interface Telegraph {
  x: number;
  y: number;
  r: number;
  t: number;
  total: number;
  color: number;
  onFire: () => void;
  owner: 'player' | 'enemy' | 'hazard';
}

interface Zone {
  x: number;
  y: number;
  r: number;
  t: number;
  total: number;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const DODGE_CD = 0.7;

export class GameScene extends Phaser.Scene {
  level!: Level;
  theme!: ThemeDef;
  themeCard!: CardId;
  levelSeed = 0;
  isBoss = false;
  player!: PlayerState;
  enemies: Enemy[] = [];
  cds = [0, 0, 0];
  cdTotal = [1, 1, 1];
  cleared = false;
  exitPos: Pt | null = null;
  ending = false;

  private playerSprite!: Phaser.GameObjects.Image;
  private hud!: Hud;
  private projectiles: Projectile[] = [];
  private telegraphs: Telegraph[] = [];
  private zones: Zone[] = [];
  private timers: { t: number; fn: () => void }[] = [];
  private pools: Circle[] = [];
  private decoy: { obj: Phaser.GameObjects.Image; x: number; y: number; t: number } | null = null;
  private flow = new Int32Array(0);
  private flowCell = -1;
  private flowT = 0;
  private hitStopT = 0;
  private rockT = 2;
  private aimPt: Pt = { x: 0, y: 0 };
  private overlay!: Phaser.GameObjects.Graphics;
  private teleG!: Phaser.GameObjects.Graphics;
  private zoneG!: Phaser.GameObjects.Graphics;
  private fog: Phaser.GameObjects.Image | null = null;
  private exitObj: Phaser.GameObjects.Container | null = null;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private boss: Enemy | null = null;

  constructor() {
    super('Game');
  }

  create(): void {
    // Scene objects are reused between levels, so reset every field here.
    this.enemies = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.zones = [];
    this.timers = [];
    this.pools = [];
    this.decoy = null;
    this.cds = [0, 0, 0];
    this.cdTotal = [1, 1, 1];
    this.cleared = false;
    this.ending = false;
    this.hitStopT = 0;
    this.rockT = 2.5;
    this.flowCell = -1;
    this.flowT = 0;
    this.fog = null;
    this.exitObj = null;
    this.exitPos = null;
    this.boss = null;

    this.isBoss = run.level >= BOSS_LEVEL;
    this.themeCard = run.levelThemes[run.level - 1] ?? 'tower';
    const card = CARD_BY_ID[this.themeCard];
    this.theme = this.isBoss ? bossTheme(card.theme) : card.theme;
    this.levelSeed = hashSeed(run.seed, run.level, this.themeCard);
    this.level = generateLevel(this.levelSeed, { ...DEFAULT_GEN, ...this.theme.gen });
    const L = this.level;
    const rng = new RNG(this.levelSeed ^ 0x9e3779b9);

    if (this.theme.hazards.slowPools) {
      const cands = poisson(rng, L.width, L.height, 170).filter(
        (p) => L.sample(p.x, p.y) > 0.95 && dist(p, L.start) > 200 && dist(p, L.exit) > 150,
      );
      this.pools = rng.shuffle(cands).slice(0, this.theme.hazards.slowPools).map((p) => ({ x: p.x, y: p.y, r: rng.range(50, 90) }));
    }

    paintLevel(this, 'level-bg', L, this.theme, rng, this.pools);
    this.add.image(0, 0, 'level-bg').setOrigin(0).setDepth(0);
    this.cameras.main.setBackgroundColor(this.theme.palette.wall);
    this.cameras.main.setBounds(0, 0, L.width, L.height);
    this.flow = new Int32Array(L.cols * L.rows);

    this.player = {
      x: L.start.x, y: L.start.y, r: 13, hp: run.hp, maxHp: run.maxHp, speed: 220, aim: 0,
      attackCd: 0, dodgeCd: 0, iframeT: 1, invisibleT: 0, dash: null,
    };
    this.playerSprite = this.add.image(L.start.x, L.start.y, 'player').setDepth(14);
    this.cameras.main.startFollow(this.playerSprite, true, 0.14, 0.14);
    this.cameras.main.fadeIn(350);

    this.zoneG = this.add.graphics().setDepth(3);
    this.teleG = this.add.graphics().setDepth(5);
    this.overlay = this.add.graphics().setDepth(16);

    if (this.isBoss) this.spawnBoss();
    else {
      this.spawnEnemies(rng);
      this.makeExit(L.exit);
    }

    if (this.theme.hazards.fogRadius) this.makeFog(this.theme.hazards.fogRadius);

    this.hud = new Hud(this);
    this.hud.setBoss(this.boss);
    if (this.isBoss) this.hud.announce('The World', 'XXI · the final card. Survive its turning.', 2.4);
    else this.hud.announce(this.theme.name, `${this.theme.blurb}  Find the exit.`, 2.2);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,SPACE,' + SKILL_KEYS.join(',')) as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.mouse?.disableContextMenu();
  }

  // ---------------------------------------------------------------- setup

  private spawnEnemies(rng: RNG): void {
    const L = this.level;
    const mix = Object.entries(this.theme.enemyMix) as [EnemyKind, number][];
    const packs = this.theme.packs + (run.level - 1);
    const hpMul = 1 + 0.2 * (run.level - 1);
    const centers = rng.shuffle(
      poisson(rng, L.width, L.height, 220).filter(
        (p) => L.sample(p.x, p.y) > 0.95 && L.pathDistFromStart(p.x, p.y) > 20 && dist(p, L.exit) > 120,
      ),
    ).slice(0, packs);
    for (const c of centers) {
      const n = rng.int(2, 4);
      for (let k = 0; k < n; k++) {
        const kind = rng.weighted(mix);
        for (let tries = 0; tries < 12; tries++) {
          const x = c.x + rng.range(-70, 70);
          const y = c.y + rng.range(-70, 70);
          if (!L.circleOpen(x, y, 20)) continue;
          const e = new Enemy(this, kind, x, y, hpMul);
          if (this.theme.hazards.ambush && (kind === 'stalker' || (kind === 'husk' && rng.chance(0.5)))) e.state = 'hidden';
          this.enemies.push(e);
          break;
        }
      }
    }
  }

  private spawnBoss(): void {
    const L = this.level;
    const e = new Enemy(this, 'boss', L.exit.x, L.exit.y);
    e.boss = createBossState();
    e.aggro = true;
    this.enemies.push(e);
    this.boss = e;
  }

  private makeExit(p: Pt): void {
    this.exitPos = p;
    const c = this.add.container(p.x, p.y).setDepth(2);
    const g = this.add.graphics();
    g.fillStyle(GOLD, 0.18);
    g.fillCircle(0, 0, 46);
    g.lineStyle(3, GOLD, 0.9);
    g.strokeCircle(0, 0, 34);
    g.lineStyle(2, 0xf1e4c3, 0.7);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.lineBetween(Math.cos(a) * 20, Math.sin(a) * 20, Math.cos(a) * 30, Math.sin(a) * 30);
    }
    g.fillStyle(0xf1e4c3);
    g.fillRoundedRect(-9, -14, 18, 28, 3);
    g.lineStyle(2, 0x1d1418);
    g.strokeRoundedRect(-9, -14, 18, 28, 3);
    c.add(g);
    this.exitObj = c;
    this.add.text(p.x, p.y - 56, 'EXIT', { fontFamily: SERIF, fontSize: '16px', color: '#f2b134', stroke: '#120a16', strokeThickness: 4 }).setOrigin(0.5).setDepth(2);
    this.tweens.add({ targets: c, angle: 360, duration: 9000, repeat: -1 });
  }

  private makeFog(radius: number): void {
    const key = `fog-${radius}`;
    if (!this.textures.exists(key)) {
      const cv = document.createElement('canvas');
      cv.width = 2600;
      cv.height = 1500;
      const ctx = cv.getContext('2d')!;
      const grd = ctx.createRadialGradient(1300, 750, radius * 0.45, 1300, 750, radius);
      grd.addColorStop(0, 'rgba(10,16,14,0)');
      grd.addColorStop(0.6, 'rgba(10,16,14,0.75)');
      grd.addColorStop(1, 'rgba(8,12,11,0.9)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, cv.width, cv.height);
      this.textures.addCanvas(key, cv);
    }
    this.fog = this.add.image(0, 0, key).setScrollFactor(0).setDepth(50);
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    if (this.ending) return;
    if (this.hitStopT > 0) {
      this.hitStopT -= dt;
      return;
    }
    this.updatePlayer(dt);
    this.updateFlow(dt);
    this.updateZones(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateTelegraphs(dt);
    this.updateTimers(dt);
    this.updateHazards(dt);
    this.updateDecoy(dt);
    if (this.ending) return;
    this.drawOverlay();

    if (this.exitPos && dist(this.player, this.exitPos) < 40) {
      this.completeLevel();
      return;
    }
    if (!this.isBoss && !this.cleared && this.enemies.length === 0) {
      this.cleared = true;
      const heal = Math.round(this.player.maxHp * 0.4);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.hud.message(`All foes cleared · +${heal} HP`);
      this.fxText(this.player.x, this.player.y - 30, `+${heal}`, '#9dffc0', 26);
    }
    if (this.fog) {
      const cam = this.cameras.main;
      this.fog.setPosition(this.player.x - cam.worldView.x, this.player.y - cam.worldView.y);
    }
    this.hud.update(dt);
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const cam = this.cameras.main;
    const ptr = this.input.activePointer;
    const wp = cam.getWorldPoint(ptr.x, ptr.y);
    this.aimPt = { x: wp.x, y: wp.y };
    p.aim = Math.atan2(wp.y - p.y, wp.x - p.x);
    p.attackCd -= dt;
    p.dodgeCd -= dt;
    p.iframeT -= dt;
    p.invisibleT -= dt;
    for (let i = 0; i < 3; i++) this.cds[i] = Math.max(0, this.cds[i] - dt);

    const k = this.keys;
    let mx = (k.D.isDown ? 1 : 0) - (k.A.isDown ? 1 : 0);
    let my = (k.S.isDown ? 1 : 0) - (k.W.isDown ? 1 : 0);
    const ml = Math.hypot(mx, my);
    if (ml) { mx /= ml; my /= ml; }

    if (p.dash) {
      const d = p.dash;
      this.moveCircle(p, d.vx * dt, d.vy * dt, p.r);
      d.t -= dt;
      d.ghostT -= dt;
      if (d.ghostT <= 0) {
        d.ghostT = 0.025;
        const gh = this.add.image(p.x, p.y, 'player').setRotation(p.aim).setTint(d.tint).setAlpha(0.5).setDepth(13);
        this.tweens.add({ targets: gh, alpha: 0, scale: 0.7, duration: 220, onComplete: () => gh.destroy() });
      }
      if (d.onTouch) {
        for (const e of this.enemies) {
          if (e.dead || d.hit.has(e)) continue;
          if (dist(e, p) < e.r + p.r + 8) { d.hit.add(e); d.onTouch(e); }
        }
      }
      if (d.t <= 0) p.dash = null;
    } else {
      const spd = p.speed * (this.slowAt(p.x, p.y) ? 0.55 : 1);
      this.moveCircle(p, mx * spd * dt, my * spd * dt, p.r);
      if (Phaser.Input.Keyboard.JustDown(k.SPACE) && p.dodgeCd <= 0) {
        const dx = ml ? mx : Math.cos(p.aim);
        const dy = ml ? my : Math.sin(p.aim);
        this.startDash({ dirX: dx, dirY: dy, speed: 640, duration: 0.2, tint: 0x6b8ff2 });
        p.dodgeCd = DODGE_CD;
      }
      if (ptr.leftButtonDown() && p.attackCd <= 0) this.basicAttack();
      for (let i = 0; i < 3; i++) if (Phaser.Input.Keyboard.JustDown(k[SKILL_KEYS[i]])) this.useSkill(i);
    }

    const sp = this.playerSprite;
    sp.setPosition(p.x, p.y).setRotation(p.aim);
    const blink = p.iframeT > 0 && !p.dash && Math.floor(p.iframeT * 20) % 2 === 0;
    sp.setAlpha(p.invisibleT > 0 ? 0.3 : blink ? 0.45 : 1);
  }

  private basicAttack(): void {
    const p = this.player;
    p.attackCd = 0.3;
    const range = 64;
    const arc = 1.05;
    this.fxSwipe(p.x, p.y, p.aim, range, 0xf1e4c3);
    let hits = 0;
    for (const e of this.enemies) {
      if (e.dead || e.corpse) continue;
      const d = dist(e, p);
      if (d > range + e.r) continue;
      const diff = Phaser.Math.Angle.Wrap(Math.atan2(e.y - p.y, e.x - p.x) - p.aim);
      if (Math.abs(diff) > arc && d > e.r + p.r + 4) continue;
      const ka = Math.atan2(e.y - p.y, e.x - p.x);
      this.damageEnemy(e, 12, Math.cos(ka) * 170, Math.sin(ka) * 170);
      hits++;
    }
    if (hits) {
      this.hitStop(0.035);
      this.shake(0.003, 60);
    }
    this.moveCircle(p, Math.cos(p.aim) * 5, Math.sin(p.aim) * 5, p.r);
  }

  private useSkill(i: number): void {
    const id = run.slots[i];
    if (!id) return;
    if (this.cds[i] > 0) return;
    const card = CARD_BY_ID[id];
    this.cds[i] = card.cooldown;
    this.cdTotal[i] = card.cooldown;
    card.cast(this, this.aimPt);
    this.fxText(this.player.x, this.player.y - 30, card.skill, '#f2b134', 14);
  }

  private updateFlow(dt: number): void {
    this.flowT -= dt;
    const c = this.level.cellIndex(this.player.x, this.player.y);
    if (c !== this.flowCell || this.flowT <= 0) {
      this.flowCell = c;
      this.flowT = 0.4;
      this.level.bfs(c, this.flow);
    }
  }

  private updateZones(dt: number): void {
    const g = this.zoneG;
    g.clear();
    for (const z of this.zones) {
      z.t -= dt;
      const a = Math.min(1, z.t * 3);
      g.fillStyle(0x8fd8ff, 0.16 * a);
      g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(3, 0xbfeaff, 0.8 * a);
      g.strokeCircle(z.x, z.y, z.r);
      // A clock hand sweeping back.
      const hand = -Math.PI / 2 + (z.t / z.total) * Math.PI * 2;
      g.lineStyle(2, 0xbfeaff, 0.6 * a);
      g.lineBetween(z.x, z.y, z.x + Math.cos(hand) * z.r * 0.8, z.y + Math.sin(hand) * z.r * 0.8);
      for (let k = 0; k < 12; k++) {
        const ta = (k * Math.PI) / 6;
        g.lineBetween(z.x + Math.cos(ta) * z.r * 0.88, z.y + Math.sin(ta) * z.r * 0.88, z.x + Math.cos(ta) * z.r, z.y + Math.sin(ta) * z.r);
      }
    }
    this.zones = this.zones.filter((z) => z.t > 0);
    if (this.pools.length) {
      for (const pl of this.pools) {
        if (Math.random() < dt * 0.6) {
          const bx = pl.x + (Math.random() - 0.5) * pl.r;
          const by = pl.y + (Math.random() - 0.5) * pl.r;
          const b = this.add.circle(bx, by, 3, 0x9fd0c0, 0.5).setDepth(1);
          this.tweens.add({ targets: b, scale: 3, alpha: 0, duration: 900, onComplete: () => b.destroy() });
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.flashT -= dt;
      if (e.corpse) {
        e.t -= dt;
        if (e.t <= 0) {
          e.corpse = false;
          e.revived = true;
          e.hp = Math.ceil(e.maxHp * 0.6);
          e.state = 'chase';
          e.aggro = true;
          e.sprite.setAngle(0).setAlpha(1);
          this.fxText(e.x, e.y - 24, 'rises!', '#9dffc0', 16);
          this.fxRing(e.x, e.y, 30, 0x9dffc0);
        }
        this.tintEnemy(e);
        continue;
      }
      const frozen = this.inZone(e.x, e.y);
      e.frozen = frozen;
      if (e.kind === 'boss') updateBoss(this, e, frozen ? dt * 0.35 : dt);
      else if (!frozen) {
        if (e.kx || e.ky) {
          this.moveCircle(e, e.kx * dt, e.ky * dt, e.r);
          const f = Math.exp(-9 * dt);
          e.kx *= f;
          e.ky *= f;
          if (Math.hypot(e.kx, e.ky) < 5) e.kx = e.ky = 0;
        }
        updateEnemy(this, e, dt);
      }
      if (this.ending) return;
    }

    // Separation between enemies, and from the player.
    const live = this.enemies.filter((e) => !e.dead && !e.corpse);
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = a.r + b.r;
        if (d >= min || d < 0.01) continue;
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        if (a.kind !== 'boss') this.moveCircle(a, -nx * push * (b.kind === 'boss' ? 2 : 1), -ny * push * (b.kind === 'boss' ? 2 : 1), a.r);
        if (b.kind !== 'boss') this.moveCircle(b, nx * push * (a.kind === 'boss' ? 2 : 1), ny * push * (a.kind === 'boss' ? 2 : 1), b.r);
      }
      if (p.dash || a.state === 'hidden') continue;
      const d = dist(a, p);
      const min = a.r + p.r;
      if (d < min && d > 0.01) {
        const nx = (a.x - p.x) / d;
        const ny = (a.y - p.y) / d;
        if (a.kind === 'boss') this.moveCircle(p, -nx * (min - d), -ny * (min - d), p.r);
        else this.moveCircle(a, nx * (min - d), ny * (min - d), a.r);
      }
    }

    for (const e of this.enemies) {
      if (e.dead) continue;
      e.sprite.setPosition(e.x, e.y);
      if (e.state === 'hidden') e.sprite.setAlpha(0.1 + 0.05 * Math.sin(this.time.now / 200 + e.x));
      else if (!e.corpse) e.sprite.setAlpha(1);
      const wind = e.state === 'windup' && e.windupTotal > 0 ? 1 - Math.max(0, e.t) / e.windupTotal : 0;
      if (e.kind !== 'boss') e.sprite.setScale(1 + wind * 0.25);
      else e.sprite.setRotation(e.sprite.rotation + dt * (e.boss?.phase === 2 ? 1.4 : 0.5));
      this.tintEnemy(e);
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  private tintEnemy(e: Enemy): void {
    const sp = e.sprite;
    if (e.flashT > 0) sp.setTintFill(0xffffff);
    else if (e.corpse) sp.setTint(0x555555);
    else if (e.frozen) sp.setTint(0x8fd8ff);
    else if (e.state === 'windup') sp.setTint(0xffe0b0);
    else if (e.revived) sp.setTint(0x9dffc0);
    else if (e.boss?.phase === 2) sp.setTint(0xffb8a8);
    else sp.clearTint();
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    for (const pr of this.projectiles) {
      if (pr.owner === 'enemy' && this.inZone(pr.x, pr.y)) {
        pr.obj.setTint(0x8fd8ff);
        continue;
      }
      pr.obj.clearTint();
      pr.life -= dt;
      if (pr.life <= 0) { pr.dead = true; continue; }
      if (pr.homing) {
        if (!pr.target || pr.target.dead || pr.target.corpse) pr.target = this.nearestEnemy(pr.x, pr.y, 700);
        if (pr.target) {
          const want = Math.atan2(pr.target.y - pr.y, pr.target.x - pr.x);
          let cur = Math.atan2(pr.vy, pr.vx);
          const diff = Phaser.Math.Angle.Wrap(want - cur);
          cur += Phaser.Math.Clamp(diff, -pr.homing * dt, pr.homing * dt);
          pr.vx = Math.cos(cur) * pr.speed;
          pr.vy = Math.sin(cur) * pr.speed;
        }
      }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.owner === 'enemy' && !this.level.isOpen(pr.x, pr.y)) { pr.dead = true; continue; }
      if (pr.owner === 'player') {
        for (const e of this.enemies) {
          if (e.dead || e.corpse || e.state === 'hidden') continue;
          if (dist(e, pr) < e.r + pr.r) {
            this.damageEnemy(e, pr.dmg, pr.vx * 0.3, pr.vy * 0.3);
            pr.dead = true;
            break;
          }
        }
        pr.obj.rotation += dt * 10;
      } else if (dist(p, pr) < p.r + pr.r && p.iframeT <= 0 && !p.dash) {
        this.hurtPlayer(pr.dmg, pr.x - pr.vx, pr.y - pr.vy);
        pr.dead = true;
      }
      pr.obj.setPosition(pr.x, pr.y);
    }
    for (const pr of this.projectiles) if (pr.dead) pr.obj.destroy();
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);
  }

  private updateTelegraphs(dt: number): void {
    const g = this.teleG;
    g.clear();
    const fire: Telegraph[] = [];
    for (const t of this.telegraphs) {
      t.t -= dt;
      const f = 1 - Math.max(0, t.t) / t.total;
      if (t.owner === 'hazard') {
        g.fillStyle(0x000000, 0.2 + 0.35 * f);
        g.fillCircle(t.x, t.y, t.r * (0.4 + 0.6 * f));
      } else {
        g.fillStyle(t.color, 0.12 + 0.2 * f);
        g.fillCircle(t.x, t.y, t.r * f);
        g.lineStyle(2, t.color, 0.9);
        g.strokeCircle(t.x, t.y, t.r);
      }
      if (t.t <= 0) fire.push(t);
    }
    this.telegraphs = this.telegraphs.filter((t) => t.t > 0);
    for (const t of fire) t.onFire();
  }

  private updateTimers(dt: number): void {
    const due: (() => void)[] = [];
    for (const t of this.timers) {
      t.t -= dt;
      if (t.t <= 0) due.push(t.fn);
    }
    this.timers = this.timers.filter((t) => t.t > 0);
    for (const fn of due) fn();
  }

  private updateHazards(dt: number): void {
    if (!this.theme.hazards.rockfall) return;
    this.rockT -= dt;
    if (this.rockT > 0) return;
    this.rockT = 1.1 + Math.random() * 0.7;
    const p = this.player;
    for (let tries = 0; tries < 6; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 230;
      const x = p.x + Math.cos(a) * r;
      const y = p.y + Math.sin(a) * r;
      if (!this.level.isOpen(x, y)) continue;
      this.telegraph(x, y, 46, 1.1, 0x000000, () => {
        this.shake(0.005, 90);
        this.fxRing(x, y, 46, 0xc9b9a0);
        const rock = this.add.graphics().setDepth(1);
        rock.fillStyle(0x5b534f);
        rock.fillCircle(x, y, 9);
        rock.fillCircle(x + 7, y + 4, 6);
        rock.fillStyle(0xa89a88, 0.6);
        rock.fillCircle(x - 2, y - 3, 4);
        for (let k = 0; k < 6; k++) this.spark(x, y, 0xa89a88);
        if (dist(this.player, { x, y }) < 46 + this.player.r * 0.5) this.hurtPlayer(14, x, y);
        this.damageInCircle(x, y, 46, 25, 150);
      }, 'hazard');
      break;
    }
  }

  private updateDecoy(dt: number): void {
    if (!this.decoy) return;
    this.decoy.t -= dt;
    if (this.decoy.t <= 0) {
      const o = this.decoy.obj;
      this.tweens.add({ targets: o, alpha: 0, scale: 1.6, duration: 250, onComplete: () => o.destroy() });
      this.decoy = null;
    }
  }

  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    for (const e of this.enemies) {
      if (e.dead || e.corpse || e.state === 'hidden') continue;
      if (e.state === 'windup' && (e.kind === 'charger' || e.kind === 'boss')) {
        const len = e.kind === 'boss' ? 900 : 330;
        const f = 1 - Math.max(0, e.t) / (e.windupTotal || 1);
        const a = Math.atan2(e.dirY, e.dirX);
        const w = e.r * 2;
        const cx = Math.cos(a);
        const sy = Math.sin(a);
        const pts = [
          { x: e.x - sy * w / 2, y: e.y + cx * w / 2 },
          { x: e.x + cx * len - sy * w / 2, y: e.y + sy * len + cx * w / 2 },
          { x: e.x + cx * len + sy * w / 2, y: e.y + sy * len - cx * w / 2 },
          { x: e.x + sy * w / 2, y: e.y - cx * w / 2 },
        ];
        g.fillStyle(0xe4472c, 0.12 + 0.22 * f);
        g.fillPoints(pts, true);
        g.lineStyle(2, 0xe4472c, 0.7);
        g.strokePoints(pts, true);
      } else if (e.state === 'windup' && e.kind !== 'archer') {
        g.lineStyle(2, 0xff6a50, 0.8);
        g.strokeCircle(e.x, e.y, e.r + 14 * (1 - Math.max(0, e.t) / (e.windupTotal || 1)) + 4);
      } else if (e.state === 'windup' && e.kind === 'archer') {
        g.fillStyle(0x9fc4ff, 0.7);
        g.fillCircle(e.x, e.y - e.r - 6, 3 + 4 * (1 - Math.max(0, e.t) / (e.windupTotal || 1)));
      }
      if (e.kind !== 'boss' && e.hp < e.maxHp) {
        g.fillStyle(0x120a16, 0.8);
        g.fillRect(e.x - 16, e.y - e.r - 10, 32, 5);
        g.fillStyle(e.hp <= e.maxHp * 0.2 && this.hasCard('death') ? 0x9dffc0 : 0xe4472c);
        g.fillRect(e.x - 15, e.y - e.r - 9, 30 * Math.max(0, e.hp / e.maxHp), 3);
      }
    }
  }

  // ---------------------------------------------------------------- flow

  completeLevel(): void {
    if (this.ending) return;
    this.ending = true;
    run.hp = Math.max(1, Math.ceil(this.player.hp));
    run.level++;
    this.cameras.main.fadeOut(400, 18, 10, 22);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Choice', { mode: 'reward' }));
  }

  private playerDied(): void {
    if (this.ending) return;
    this.ending = true;
    run.hp = 0;
    run.result = 'death';
    this.tweens.add({ targets: this.playerSprite, alpha: 0, scale: 2, angle: 180, duration: 700 });
    this.cameras.main.shake(300, 0.012);
    this.cameras.main.fadeOut(1100, 60, 8, 8);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Results'));
  }

  private bossDefeated(e: Enemy): void {
    e.dead = true;
    run.kills++;
    run.result = 'victory';
    run.hp = Math.ceil(this.player.hp);
    this.ending = true;
    for (const pr of this.projectiles) pr.obj.destroy();
    this.projectiles = [];
    this.telegraphs = [];
    this.teleG.clear();
    this.overlay.clear();
    this.hud.announce('The World is yours', '', 3);
    this.cameras.main.flash(500, 255, 240, 200);
    this.cameras.main.shake(600, 0.01);
    for (let k = 0; k < 30; k++) this.spark(e.x, e.y, k % 2 ? GOLD : 0x5fae6a, 260);
    this.tweens.add({ targets: e.sprite, scale: 2.2, alpha: 0, angle: 200, duration: 1400 });
    this.time.delayedCall(2200, () => {
      this.cameras.main.fadeOut(700, 18, 10, 22);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Results'));
    });
  }

  // ---------------------------------------------------------------- API used by cards, enemies, boss

  hasCard(id: CardId): boolean {
    return run.slots.includes(id);
  }

  playerInvisible(): boolean {
    return this.player.invisibleT > 0;
  }

  slowAt(x: number, y: number): boolean {
    for (const c of this.pools) if ((c.x - x) ** 2 + (c.y - y) ** 2 < c.r * c.r) return true;
    return false;
  }

  inZone(x: number, y: number): boolean {
    for (const z of this.zones) if ((z.x - x) ** 2 + (z.y - y) ** 2 < z.r * z.r) return true;
    return false;
  }

  enemyTarget(e: Enemy): Target | null {
    const p = this.player;
    if (this.decoy && (e.aggro || dist(e, this.decoy) < 420)) {
      e.aggro = true;
      return { x: this.decoy.x, y: this.decoy.y, decoy: true };
    }
    if (this.playerInvisible()) return null;
    if (!e.aggro) {
      const d = dist(e, p);
      if (d < 380 && this.level.lineOfSight(e.x, e.y, p.x, p.y)) {
        e.aggro = true;
        // Alert the rest of the pack.
        for (const o of this.enemies) if (!o.aggro && o.state !== 'hidden' && dist(o, e) < 170) o.aggro = true;
      } else return null;
    }
    return { x: p.x, y: p.y, decoy: false };
  }

  /** Moves a circle, sliding along walls. Returns true if anything blocked it. */
  moveCircle(o: { x: number; y: number }, dx: number, dy: number, r: number): boolean {
    const L = this.level;
    if (!L.circleOpen(o.x, o.y, r)) {
      // Stuck in a wall (after knockback): allow any move that heads into more open ground.
      if (L.sample(o.x + dx, o.y + dy) >= L.sample(o.x, o.y) || L.isOpen(o.x + dx, o.y + dy)) { o.x += dx; o.y += dy; }
      return true;
    }
    let blocked = false;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 6));
    const sx = dx / steps;
    const sy = dy / steps;
    for (let i = 0; i < steps; i++) {
      if (L.circleOpen(o.x + sx, o.y + sy, r)) { o.x += sx; o.y += sy; continue; }
      blocked = true;
      if (sx && L.circleOpen(o.x + sx, o.y, r)) o.x += sx;
      else if (sy && L.circleOpen(o.x, o.y + sy, r)) o.y += sy;
    }
    return blocked;
  }

  /** Move toward a target: straight if visible, else along the flow field toward the player. */
  steer(e: Enemy, t: Pt, speed: number, dt: number): void {
    let dx = t.x - e.x;
    let dy = t.y - e.y;
    if (!this.level.lineOfSight(e.x, e.y, t.x, t.y)) {
      const n = this.flowNext(e.x, e.y);
      if (n) { dx = n.x - e.x; dy = n.y - e.y; }
    }
    const L = Math.hypot(dx, dy);
    if (L < 1) return;
    this.moveCircle(e, (dx / L) * speed * dt, (dy / L) * speed * dt, e.r);
  }

  private flowNext(x: number, y: number): Pt | null {
    const L = this.level;
    const cols = L.cols;
    const i = L.cellIndex(x, y);
    const f = this.flow;
    let best = f[i] >= 0 ? f[i] : 1e9;
    let bi = -1;
    const cx = i % cols;
    const cy = (i - cx) / cols;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= L.rows) continue;
        const j = ny * cols + nx;
        if (!L.walk[j] || f[j] < 0) continue;
        if (dx && dy && (!L.walk[cy * cols + nx] || !L.walk[ny * cols + cx])) continue;
        if (f[j] < best) { best = f[j]; bi = j; }
      }
    }
    return bi >= 0 ? L.cellCenter(bi) : null;
  }

  nearestEnemy(x: number, y: number, maxD = Infinity): Enemy | null {
    let best: Enemy | null = null;
    let bd = maxD;
    for (const e of this.enemies) {
      if (e.dead || e.corpse || e.state === 'hidden') continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  clampRange(aim: Pt, max: number): Pt {
    const p = this.player;
    const dx = aim.x - p.x;
    const dy = aim.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d <= max) return { x: aim.x, y: aim.y };
    return { x: p.x + (dx / d) * max, y: p.y + (dy / d) * max };
  }

  hurtPlayer(dmg: number, fromX: number, fromY: number): void {
    const p = this.player;
    if (p.iframeT > 0 || p.dash || this.ending) return;
    if (run.god) {
      p.iframeT = 0.3;
      this.fxText(p.x, p.y - 24, 'god', '#f2b134', 14);
      return;
    }
    p.hp -= dmg;
    p.iframeT = 0.5;
    this.fxText(p.x, p.y - 24, `-${dmg}`, '#ff5a4a', 22);
    this.shake(0.008, 120);
    this.hud.flashDamage();
    this.playerSprite.setTintFill(0xff5a4a);
    this.time.delayedCall(90, () => this.playerSprite.clearTint());
    const a = Math.atan2(p.y - fromY, p.x - fromX);
    this.moveCircle(p, Math.cos(a) * 12, Math.sin(a) * 12, p.r);
    if (p.hp <= 0) this.playerDied();
  }

  damageEnemy(e: Enemy, dmg: number, kx: number, ky: number): void {
    if (e.dead || e.corpse) return;
    if (e.boss && e.boss.mode === 'turn') {
      this.fxText(e.x, e.y - e.r - 6, 'immune', '#d6c6cf', 14);
      return;
    }
    e.hp -= dmg;
    e.flashT = 0.08;
    e.aggro = true;
    if (e.state === 'hidden' || e.state === 'reveal') e.state = 'chase';
    if (e.kind !== 'boss') { e.kx += kx; e.ky += ky; }
    const big = dmg >= 30;
    this.fxText(e.x + (Math.random() - 0.5) * 16, e.y - e.r - 4, String(dmg), big ? '#f2b134' : '#ffffff', big ? 26 : 18);
    if (e.hp <= 0) this.killEnemy(e, false);
  }

  executeEnemy(e: Enemy): void {
    if (e.dead || e.kind === 'boss') return;
    this.fxText(e.x, e.y - e.r - 14, 'EXECUTED', '#9dffc0', 20);
    this.hitStop(0.06);
    this.shake(0.006, 90);
    e.corpse = false;
    e.hp = 0;
    this.killEnemy(e, true);
  }

  private killEnemy(e: Enemy, executed: boolean): void {
    if (e.kind === 'boss') { this.bossDefeated(e); return; }
    if (this.theme.hazards.revive && !e.revived && !executed) {
      e.corpse = true;
      e.state = 'corpse';
      e.t = 2.6;
      e.kx = e.ky = 0;
      e.sprite.setAlpha(0.6).setAngle(90).setScale(1);
      for (let k = 0; k < 5; k++) this.spark(e.x, e.y, 0x777777);
      return;
    }
    e.dead = true;
    run.kills++;
    for (let k = 0; k < 9; k++) this.spark(e.x, e.y, k % 2 ? 0xffffff : 0xe4472c);
    const sp = e.sprite;
    this.tweens.add({ targets: sp, scale: 1.5, alpha: 0, duration: 160, onComplete: () => sp.destroy() });
  }

  damageInCircle(x: number, y: number, r: number, dmg: number, knock = 0): number {
    let n = 0;
    for (const e of [...this.enemies]) {
      if (e.dead || e.corpse) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > r + e.r) continue;
      const a = Math.atan2(e.y - y, e.x - x);
      this.damageEnemy(e, dmg, Math.cos(a) * knock, Math.sin(a) * knock);
      n++;
    }
    return n;
  }

  telegraph(x: number, y: number, r: number, delay: number, color: number, onFire: () => void, owner: Telegraph['owner'] = 'player'): void {
    this.telegraphs.push({ x, y, r, t: delay, total: delay, color, onFire, owner });
  }

  timer(t: number, fn: () => void): void {
    this.timers.push({ t, fn });
  }

  startDash(o: { dirX: number; dirY: number; speed: number; duration: number; tint: number; onTouch?: (e: Enemy) => void }): void {
    const p = this.player;
    p.dash = { vx: o.dirX * o.speed, vy: o.dirY * o.speed, t: o.duration, onTouch: o.onTouch, hit: new Set(), ghostT: 0, tint: o.tint };
    p.iframeT = Math.max(p.iframeT, o.duration + 0.08);
  }

  spawnPlayerProjectile(o: { x: number; y: number; angle: number; speed: number; dmg: number; r: number; life: number; homing: number; tex: string }): void {
    const obj = this.add.image(o.x, o.y, o.tex).setDepth(15);
    this.projectiles.push({
      obj, x: o.x, y: o.y, vx: Math.cos(o.angle) * o.speed, vy: Math.sin(o.angle) * o.speed, r: o.r, dmg: o.dmg,
      owner: 'player', life: o.life, homing: o.homing, speed: o.speed, target: null, dead: false,
    });
  }

  spawnEnemyBullet(x: number, y: number, angle: number, speed: number, dmg: number, tex: string, r: number): void {
    const obj = this.add.image(x, y, tex).setDepth(15);
    this.projectiles.push({
      obj, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r, dmg,
      owner: 'enemy', life: 6, homing: 0, speed, target: null, dead: false,
    });
  }

  spawnDecoy(x: number, y: number, dur: number): void {
    if (this.decoy) this.decoy.obj.destroy();
    const obj = this.add.image(x, y, 'decoy').setDepth(9);
    this.tweens.add({ targets: obj, scale: { from: 0.4, to: 1 }, duration: 200 });
    this.decoy = { obj, x, y, t: dur };
    this.fxRing(x, y, 60, 0xb9a6d9);
  }

  setInvisible(dur: number): void {
    this.player.invisibleT = dur;
  }

  addFreezeZone(x: number, y: number, r: number, dur: number): void {
    this.zones.push({ x, y, r, t: dur, total: dur });
    this.fxRing(x, y, r, 0xbfeaff);
  }

  summonAround(e: Enemy, n: number): void {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random();
      const x = e.x + Math.cos(a) * (e.r + 50);
      const y = e.y + Math.sin(a) * (e.r + 50);
      if (!this.level.circleOpen(x, y, 16)) continue;
      const m = new Enemy(this, 'husk', x, y, 1.2);
      m.aggro = true;
      this.enemies.push(m);
      this.fxRing(x, y, 24, 0x5fae6a);
    }
  }

  bossAnnounce(name: string): void {
    if (name) this.hud.message(name, '#f1e4c3');
  }

  bossPhaseTwo(e: Enemy): void {
    this.hud.announce('The World turns', 'Everything is faster now.', 1.6);
    this.cameras.main.flash(300, 255, 255, 255);
    this.shake(0.014, 400);
    this.summonAround(e, 4);
    for (const pr of this.projectiles) if (pr.owner === 'enemy') pr.dead = true;
  }

  // ---------------------------------------------------------------- feedback

  shake(intensity: number, ms: number): void {
    this.cameras.main.shake(ms, intensity);
  }

  hitStop(s: number): void {
    this.hitStopT = Math.max(this.hitStopT, s);
  }

  fxText(x: number, y: number, text: string, color: string, size: number): void {
    const t = this.add
      .text(x, y, text, { fontFamily: SERIF, fontSize: `${size}px`, color, stroke: '#120a16', strokeThickness: 4, fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(40);
    this.tweens.add({ targets: t, y: y - 32, alpha: 0, duration: 750, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  fxSwipe(x: number, y: number, angle: number, r: number, color: number): void {
    const g = this.add.graphics().setDepth(17);
    g.fillStyle(color, 0.45);
    g.slice(x, y, r, angle - 1.0, angle + 1.0, false);
    g.fillPath();
    this.tweens.add({ targets: g, alpha: 0, duration: 140, onComplete: () => g.destroy() });
  }

  fxRing(x: number, y: number, r: number, color: number): void {
    const g = this.add.graphics().setDepth(17).setPosition(x, y);
    g.lineStyle(4, color, 0.9);
    g.strokeCircle(0, 0, r);
    g.setScale(0.6);
    this.tweens.add({ targets: g, scale: 1.1, alpha: 0, duration: 320, onComplete: () => g.destroy() });
  }

  fxLightning(x: number, y: number, r: number): void {
    const g = this.add.graphics().setDepth(30);
    g.fillStyle(0xfff6d0, 0.5);
    g.fillCircle(x, y, r);
    const pts: Pt[] = [];
    let cx = x + (Math.random() - 0.5) * 120;
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      cx += (Math.random() - 0.5) * 40;
      pts.push({ x: cx * (1 - t) + x * t, y: y - 520 * (1 - t) });
    }
    g.lineStyle(9, GOLD, 0.6);
    g.strokePoints(pts);
    g.lineStyle(4, 0xffffff, 1);
    g.strokePoints(pts);
    this.tweens.add({ targets: g, alpha: 0, duration: 300, onComplete: () => g.destroy() });
    for (let k = 0; k < 12; k++) this.spark(x, y, GOLD, 180);
  }

  spark(x: number, y: number, color: number, spread = 90): void {
    const s = this.add.image(x, y, 'spark').setTint(color).setDepth(18).setScale(0.5 + Math.random() * 0.7);
    const a = Math.random() * Math.PI * 2;
    const d = spread * (0.3 + Math.random() * 0.7);
    this.tweens.add({ targets: s, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, scale: 0.1, duration: 300 + Math.random() * 250, onComplete: () => s.destroy() });
  }

  // ---------------------------------------------------------------- debug

  debugSkip(): void {
    if (this.isBoss && this.boss && !this.boss.dead) this.bossDefeated(this.boss);
    else this.completeLevel();
  }

  debugKillAll(): void {
    for (const e of [...this.enemies]) {
      if (e.kind === 'boss') continue;
      if (e.corpse) this.executeEnemy(e);
      else { e.hp = 0; this.killEnemy(e, true); }
    }
  }

  debugGrant(slot: number, id: CardId): void {
    // Debug grants fill a slot but are not "taken" picks, so the results screen stays honest.
    run.slots[slot] = id;
    this.cds[slot] = 0;
    this.hud.refreshSlots();
  }
}
