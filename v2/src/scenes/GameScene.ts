/**
 * A domain (or The World's arena): 2.5D world, the Fool, enemies, the card skills,
 * the domain's trial, and the exit gate.
 */
import Phaser from 'phaser';
import { CARD_BY_ID, CardDef, CardId, GOLD, WORLD_LOOK } from '../data/cards';
import { findPair, PAIR_WINDOW } from '../data/pairs';
import { createBossState, updateBoss } from '../game/boss';
import { DEFAULT_SPRITES, Enemy, EnemyKind, updateEnemy } from '../game/enemies';
import { BossTrial, makeTrial, Trial } from '../game/trials';
import { DEFAULT_GEN, Dungeon, generateDungeon, GenParams, poisson, Pt, TILE } from '../gen/dungeon';
import { hashSeed, RNG } from '../gen/rng';
import { BOSS_STAGE, cooldownOf, journal, powerOf, run, saveJournal, SKILL_KEYS, switches } from '../run';
import { DEPTH_FG, DEPTH_FLOOR_DECO, DEPTH_FX_TOP, DEPTH_SORT, World, WorldLook } from '../world/world';
import { SHEET } from '../assets';
import type { HudScene } from './HudScene';

export interface Target {
  x: number;
  y: number;
  decoy: boolean;
}

interface Dash {
  vx: number;
  vy: number;
  t: number;
  age: number;
  onTouch?: (e: Enemy) => void;
  hit: Set<Enemy>;
  ghostT: number;
  tint: number;
  dodge: boolean;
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
  swingT: number;
  swingDir: number;
}

interface Projectile {
  obj: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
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

export interface Prop {
  x: number;
  y: number;
  r: number;
  onHit: () => boolean;
}

interface Mote {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  ph: number;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const DODGE_CD = 0.7;
const FONT = '"Pixelify Sans", monospace';

export class GameScene extends Phaser.Scene {
  d!: Dungeon;
  world!: World;
  rng!: RNG;
  card: CardDef | null = null;
  reversed = false;
  isBoss = false;
  domainName = '';
  player!: PlayerState;
  enemies: Enemy[] = [];
  cds = [0, 0, 0];
  cdTotal = [1, 1, 1];
  exitPos: Pt = { x: 0, y: 0 };
  exitIsOpen = false;
  ending = false;
  trial!: Trial;
  dmgMul = 1;
  corpseTime = 4;
  enemyWindupMul = 1;
  boss: Enemy | null = null;
  stillness = false;

  private playerSprite!: Phaser.GameObjects.Sprite;
  private playerShadow!: Phaser.GameObjects.Image;
  private weapon!: Phaser.GameObjects.Image;
  private playerLight!: Phaser.GameObjects.Light;
  private camTarget!: Phaser.GameObjects.Zone;
  private projectiles: Projectile[] = [];
  private telegraphs: Telegraph[] = [];
  private zones: Zone[] = [];
  private props: Prop[] = [];
  private timers: { t: number; fn: () => void; real: boolean }[] = [];
  private decoy: { obj: Phaser.GameObjects.Sprite; x: number; y: number; t: number } | null = null;
  private flow = new Int32Array(0);
  private flowCell = -1;
  private flowT = 0;
  private hitStopT = 0;
  private slowmoT = 0;
  private aimPt: Pt = { x: 0, y: 0 };
  private overlay!: Phaser.GameObjects.Graphics;
  private teleG!: Phaser.GameObjects.Graphics;
  private zoneG!: Phaser.GameObjects.Graphics;
  private gate: Phaser.GameObjects.Image[] = [];
  private gateLight: Phaser.GameObjects.Light | null = null;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private lastCast: { id: CardId; t: number } | null = null;
  private clock = 0;
  private motes: Mote[] = [];
  private stillFx: Phaser.FX.ColorMatrix | null = null;

  constructor() {
    super('Game');
  }

  create(): void {
    this.enemies = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.zones = [];
    this.props = [];
    this.timers = [];
    this.decoy = null;
    this.cds = [0, 0, 0];
    this.cdTotal = [1, 1, 1];
    this.ending = false;
    this.hitStopT = 0;
    this.slowmoT = 0;
    this.flowCell = -1;
    this.flowT = 0;
    this.boss = null;
    this.exitIsOpen = false;
    this.dmgMul = 1;
    this.corpseTime = 4;
    this.lastCast = null;
    this.clock = 0;
    this.gate = [];
    this.gateLight = null;
    this.motes = [];
    this.stillness = false;
    this.stillFx = null;

    this.isBoss = run.stage >= BOSS_STAGE;
    const sc = run.spread[Math.min(run.stage, run.spread.length - 1)];
    this.card = !this.isBoss && sc ? CARD_BY_ID[sc.id] : null;
    this.reversed = !this.isBoss && !!sc?.reversed;
    this.enemyWindupMul = this.reversed ? 0.85 : 1;
    const seed = hashSeed(run.seed, run.stage, this.card?.id ?? 'world');
    this.rng = new RNG(seed ^ 0x9e3779b9);
    const gen: GenParams = this.isBoss
      ? { ...DEFAULT_GEN, mode: 'arena', cols: 56, rows: 50, arenaRadius: 17 }
      : { ...DEFAULT_GEN, ...this.card!.gen };
    this.d = generateDungeon(seed, gen);
    const look: WorldLook = this.isBoss ? WORLD_LOOK : this.card!.look;
    this.world = new World(this, this.d, look, this.rng);
    this.domainName = this.isBoss ? 'The World, reversed' : this.card!.domain;
    this.flow = new Int32Array(this.d.cols * this.d.rows);

    this.placeExit();
    this.placeBraziers(look);

    const st = this.d.start;
    this.player = {
      x: st.x, y: st.y, r: 4.5, hp: run.hp, maxHp: run.maxHp, speed: 80, aim: 0,
      attackCd: 0, dodgeCd: 0, iframeT: 1, invisibleT: 0, dash: null, swingT: 0, swingDir: 1,
    };
    this.playerShadow = this.add.image(st.x, st.y, 'shadow');
    this.playerSprite = this.add.sprite(st.x, st.y, SHEET, 'elf_m_idle_anim_f0').setOrigin(0.5, 1).setPipeline('Light2D').play('elf_m_idle_anim');
    this.weapon = this.add.image(st.x, st.y, SHEET, 'weapon_regular_sword').setOrigin(0.5, 0.95).setPipeline('Light2D');
    this.playerLight = this.lights.addLight(st.x, st.y - 12, 100, 0xffd9a0, 1.15);

    this.zoneG = this.add.graphics().setDepth(DEPTH_FLOOR_DECO + 5);
    this.teleG = this.add.graphics().setDepth(DEPTH_FLOOR_DECO + 6);
    this.overlay = this.add.graphics().setDepth(DEPTH_FX_TOP);

    if (this.isBoss) {
      this.trial = new BossTrial();
      this.spawnBoss();
    } else {
      this.trial = makeTrial(this, this.card!.id);
      this.spawnEnemies();
    }
    if (this.trial.exitOpen()) this.openExit(true);
    if (this.trial.playerLight) this.playerLight.radius = this.trial.playerLight;

    this.makeAtmosphere(look);

    const cam = this.cameras.main;
    this.camTarget = this.add.zone(st.x, st.y - 10, 1, 1);
    cam.setZoom(3).setRoundPixels(true);
    cam.setBounds(-16, -48, this.d.width + 32, this.d.height + 64);
    cam.startFollow(this.camTarget, true, 0.12, 0.12);
    cam.fadeIn(500, 0, 0, 0);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,SPACE,' + SKILL_KEYS.join(',')) as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.mouse?.disableContextMenu();

    this.scene.launch('Hud', { game: this });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scene.stop('Hud'));
    this.time.delayedCall(50, () => {
      const title = this.isBoss ? 'The World' : this.card!.domain;
      const sub = this.isBoss ? 'XXI · reversed. The last card.' : (this.reversed ? this.card!.trialReversed + ' ' : '') + this.card!.trialText;
      this.hud()?.announce(title, sub, 3);
    });
  }

  hud(): HudScene | null {
    const h = this.scene.get('Hud') as HudScene | null;
    return h && this.scene.isActive('Hud') ? h : null;
  }

  // ---------------------------------------------------------------- setup

  private placeExit(): void {
    const d = this.d;
    let best = d.exit;
    if (!this.isBoss) {
      let bd = Infinity;
      for (let i = 0; i < d.walk.length; i++) {
        if (!d.walk[i]) continue;
        const c = d.cellCenter(i);
        const k = Math.hypot(c.x - d.exit.x, c.y - d.exit.y);
        if (k < bd && k < 120 && d.circleOpen(c.x, c.y, 20) && d.isOpen(c.x, c.y - 36)) { bd = k; best = c; }
      }
    }
    this.exitPos = best;
    if (this.isBoss) return;
    const { x, y } = best;
    const dep = DEPTH_SORT + y;
    this.gate = [
      this.add.image(x - 24, y, SHEET, 'doors_frame_left').setOrigin(0.5, 1),
      this.add.image(x, y, SHEET, 'doors_leaf_closed').setOrigin(0.5, 1),
      this.add.image(x + 24, y, SHEET, 'doors_frame_right').setOrigin(0.5, 1),
      this.add.image(x, y - 32, SHEET, 'doors_frame_top').setOrigin(0.5, 1),
    ];
    for (const g of this.gate) g.setDepth(dep).setPipeline('Light2D');
    this.add.image(x, y + 1, 'shadow').setScale(4.5, 1.6).setDepth(DEPTH_FLOOR_DECO + 1);
    this.gateLight = this.lights.addLight(x, y - 14, 50, 0xc04040, 1.2);
  }

  openExit(silent = false): void {
    if (this.exitIsOpen || this.isBoss) return;
    this.exitIsOpen = true;
    this.gate[1]?.setFrame('doors_leaf_open');
    if (this.gateLight) {
      this.gateLight.color.set(1, 0.8, 0.4);
      this.gateLight.radius = 110;
      this.gateLight.intensity = 1.8;
    }
    const glow = this.add.image(this.exitPos.x, this.exitPos.y - 14, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(GOLD).setScale(0.8).setAlpha(0.5).setDepth(DEPTH_SORT + this.exitPos.y - 1);
    this.tweens.add({ targets: glow, alpha: 0.25, duration: 900, yoyo: true, repeat: -1 });
    if (!silent) {
      this.fxRing(this.exitPos.x, this.exitPos.y - 12, 30, GOLD);
      this.shake(0.003, 200);
    }
  }

  private placeBraziers(look: WorldLook): void {
    if (look.torchRate <= 0) return;
    const st = this.d.start;
    for (const p of poisson(this.rng, this.d.width, this.d.height, this.isBoss ? 90 : 150)) {
      if (!this.d.circleOpen(p.x, p.y, 18) || dist(p, st) < 40 || dist(p, this.exitPos) < 50) continue;
      this.world.addBrazier(p.x, p.y);
    }
    // A brazier at the start so the first room reads.
    const s2 = this.d.nearestFloor(st.x + 24, st.y - 8);
    if (this.d.circleOpen(s2.x, s2.y, 8)) this.world.addBrazier(s2.x, s2.y);
  }

  private makeAtmosphere(look: WorldLook): void {
    // Dust motes drifting in the light.
    for (let k = 0; k < 46; k++) {
      const img = this.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD).setTint(look.torchColor).setAlpha(0).setScale(0.5).setDepth(DEPTH_FX_TOP - 10);
      this.motes.push({ img, vx: (Math.random() - 0.5) * 4, vy: -1 - Math.random() * 3, ph: Math.random() * 10 });
    }
    // Foreground parallax: dark hanging chains and roots that slide faster than the floor.
    const n = Math.floor((this.d.width * this.d.height) / 26000);
    for (let k = 0; k < n; k++) {
      const x = this.rng.range(0, this.d.width);
      const y = this.rng.range(0, this.d.height);
      const key = this.rng.chance(0.6) ? 'fg_chain' : 'fg_root';
      this.add.image(x, y, key).setScrollFactor(1.35).setDepth(DEPTH_FG).setTint(0x000000).setAlpha(0.85).setScale(this.rng.range(1.2, 2));
    }
  }

  private spawnEnemies(): void {
    const c = this.card!;
    const d = this.d;
    const mix = Object.entries(c.mix) as [EnemyKind, number][];
    const packs = c.packs + run.stage + (this.reversed ? 2 : 0);
    const hpMul = (1 + 0.2 * run.stage) * (this.reversed ? 1.25 : 1);
    const centers = this.rng.shuffle(
      poisson(this.rng, d.width, d.height, 70).filter((p) => d.circleOpen(p.x, p.y, 14) && d.pathDist(p.x, p.y) > 16 && dist(p, this.exitPos) > 40),
    ).slice(0, packs);
    for (const ctr of centers) {
      const n = this.rng.int(2, 4);
      for (let k = 0; k < n; k++) {
        const kind = this.rng.weighted(mix);
        for (let tries = 0; tries < 12; tries++) {
          const x = ctr.x + this.rng.range(-22, 22);
          const y = ctr.y + this.rng.range(-22, 22);
          if (!d.circleOpen(x, y, 7)) continue;
          const e = this.spawnEnemyAt(kind, x, y, hpMul);
          if (c.id === 'moon' && (kind === 'stalker' || this.rng.chance(0.4))) e.state = 'hidden';
          break;
        }
      }
    }
  }

  spawnEnemyAt(kind: EnemyKind, x: number, y: number, hpMul = 1): Enemy {
    const base = this.card?.sprites[kind] ?? DEFAULT_SPRITES[kind];
    const e = new Enemy(this, kind, x, y, base, hpMul);
    this.enemies.push(e);
    return e;
  }

  /** A hunter appears out of sight near the Fool. */
  spawnHunter(kind: EnemyKind = 'stalker'): void {
    const p = this.player;
    for (let tries = 0; tries < 30; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = 90 + Math.random() * 60;
      const x = p.x + Math.cos(a) * r;
      const y = p.y + Math.sin(a) * r;
      if (!this.d.circleOpen(x, y, 7) || this.d.pathDist(x, y) < 0) continue;
      const e = this.spawnEnemyAt(kind, x, y, 1 + 0.2 * run.stage);
      e.aggro = true;
      return;
    }
  }

  private spawnBoss(): void {
    const d = this.d;
    const e = new Enemy(this, 'boss', d.exit.x, d.exit.y - 30, '', 1);
    e.sprite.stop().setTexture('card_world_big').setOrigin(0.5, 1).setFlipY(true).setPipeline('Light2D');
    e.shadow.setScale(4, 2.4);
    e.boss = createBossState(switches.mastery);
    e.aggro = true;
    this.enemies.push(e);
    this.boss = e;
    this.lights.addLight(e.x, e.y - 30, 160, 0x9fe0a0, 1.0);
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    if (this.ending) { this.updateAtmosphere(dt); return; }
    if (this.hitStopT > 0) { this.hitStopT -= dt; return; }
    this.clock += dt;
    this.slowmoT -= dt;
    const frozenWorld = this.trial.frozen?.() ?? false;
    const edt = frozenWorld ? 0 : this.slowmoT > 0 ? dt * 0.3 : dt;

    this.updatePlayer(dt);
    this.updateFlow(dt);
    this.updateZones(dt);
    this.updateEnemies(edt, dt);
    this.updateProjectiles(dt, edt);
    this.updateTelegraphs(dt, edt);
    this.updateTimers(dt, edt);
    this.trial.update(dt);
    this.updateDecoy(dt);
    if (this.ending) return;
    this.drawOverlay();
    this.updateAtmosphere(dt);
    this.world.update(dt, this.cameras.main, this.player);

    if (this.exitIsOpen && Math.abs(this.player.x - this.exitPos.x) < 12 && Math.abs(this.player.y - this.exitPos.y) < 9) this.completeLevel();
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const cam = this.cameras.main;
    const ptr = this.input.activePointer;
    const wp = cam.getWorldPoint(ptr.x, ptr.y);
    this.aimPt = { x: wp.x, y: wp.y };
    p.aim = Math.atan2(wp.y - (p.y - 8), wp.x - p.x);
    p.attackCd -= dt;
    p.dodgeCd -= dt;
    p.iframeT -= dt;
    p.invisibleT -= dt;
    p.swingT -= dt;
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
      d.age += dt;
      d.ghostT -= dt;
      if (d.ghostT <= 0) {
        d.ghostT = 0.03;
        const gh = this.add.image(p.x, p.y, SHEET, this.playerSprite.frame.name).setOrigin(0.5, 1).setFlipX(this.playerSprite.flipX)
          .setTintFill(d.tint).setAlpha(0.45).setDepth(DEPTH_SORT + p.y - 0.2);
        this.tweens.add({ targets: gh, alpha: 0, duration: 200, onComplete: () => gh.destroy() });
      }
      if (d.onTouch) {
        for (const e of this.enemies) {
          if (e.dead || d.hit.has(e)) continue;
          if (dist(e, p) < e.r + p.r + 4) { d.hit.add(e); d.onTouch(e); }
        }
      }
      if (d.t <= 0) p.dash = null;
    } else {
      this.moveCircle(p, mx * p.speed * dt, my * p.speed * dt, p.r);
      if (ml && Math.random() < dt * 6) this.dustAt(p.x, p.y, 0.5);
      if (Phaser.Input.Keyboard.JustDown(k.SPACE) && p.dodgeCd <= 0) {
        const dx = ml ? mx : Math.cos(p.aim);
        const dy = ml ? my : Math.sin(p.aim);
        this.startDash({ dirX: dx, dirY: dy, speed: 230, duration: 0.2, tint: 0x8fb0ff, dodge: true });
        p.dodgeCd = DODGE_CD;
      }
      if (ptr.leftButtonDown() && p.attackCd <= 0) this.basicAttack();
      for (let i = 0; i < 3; i++) if (Phaser.Input.Keyboard.JustDown(k[SKILL_KEYS[i]])) this.useSkill(i);
    }

    // Sprite, weapon, light, shadow, camera look-ahead.
    const sp = this.playerSprite;
    const faceLeft = Math.cos(p.aim) < 0;
    sp.setPosition(p.x, p.y).setFlipX(faceLeft).setDepth(DEPTH_SORT + p.y);
    const want = ml || p.dash ? 'elf_m_run_anim' : 'elf_m_idle_anim';
    if (sp.anims.currentAnim?.key !== want) sp.play(want);
    const blink = p.iframeT > 0 && !p.dash && Math.floor(p.iframeT * 20) % 2 === 0;
    sp.setAlpha(p.invisibleT > 0 ? 0.3 : blink ? 0.5 : 1);
    this.playerShadow.setPosition(p.x, p.y).setDepth(DEPTH_SORT + p.y - 0.5);
    const swing = p.swingT > 0 ? (1 - p.swingT / 0.16) : 1;
    const base = p.aim + Math.PI / 2;
    const rot = p.swingT > 0 ? base + p.swingDir * (-1.9 + 3.8 * swing) : base + (faceLeft ? -0.5 : 0.5);
    const hx = p.x + (faceLeft ? -4 : 4);
    const hy = p.y - 9;
    this.weapon.setPosition(hx, hy).setRotation(rot).setFlipX(faceLeft).setAlpha(sp.alpha);
    this.weapon.setDepth(DEPTH_SORT + p.y + (Math.sin(p.aim) < -0.3 ? -0.3 : 0.3));
    this.playerLight.setPosition(p.x, p.y - 14);
    const look = 0.18;
    this.camTarget.setPosition(p.x + (this.aimPt.x - p.x) * look, p.y - 10 + (this.aimPt.y - p.y) * look);
  }

  private basicAttack(): void {
    const p = this.player;
    p.attackCd = 0.32;
    p.swingT = 0.16;
    p.swingDir *= -1;
    const range = 20;
    const arc = 1.15;
    const cx = p.x;
    const cy = p.y - 6;
    this.fxSlash(cx, cy, p.aim, range);
    let hits = 0;
    const dmg = Math.round(12 * this.dmgMul);
    for (const e of [...this.enemies]) {
      if (e.dead || e.state === 'hidden') continue;
      const ey = e.y - Math.min(8, e.r);
      const d = Math.hypot(e.x - cx, ey - cy);
      if (d > range + e.r) continue;
      const diff = Phaser.Math.Angle.Wrap(Math.atan2(ey - cy, e.x - cx) - p.aim);
      if (Math.abs(diff) > arc && d > e.r + p.r + 2) continue;
      if (e.corpse) { this.executeEnemy(e); hits++; continue; }
      const ka = Math.atan2(e.y - p.y, e.x - p.x);
      this.damageEnemy(e, dmg, Math.cos(ka) * 70, Math.sin(ka) * 70);
      hits++;
    }
    for (const pr of this.props) {
      if (Math.hypot(pr.x - cx, pr.y - cy) < range + pr.r && pr.onHit()) hits++;
    }
    if (hits) {
      this.hitStop(0.035);
      this.shake(0.002, 50);
    }
    this.moveCircle(p, Math.cos(p.aim) * 1.5, Math.sin(p.aim) * 1.5, p.r);
  }

  private useSkill(i: number): void {
    const h = run.slots[i];
    if (!h || this.cds[i] > 0) return;
    const card = CARD_BY_ID[h.id];
    const cd = cooldownOf(card.cooldown, h);
    this.cds[i] = cd;
    this.cdTotal[i] = cd;
    const pw = powerOf(h);
    pw.mul *= this.dmgMul;
    card.cast(this, this.aimPt, pw);
    this.fxText(this.player.x, this.player.y - 30, card.skill, '#f2b134', 8);
    // Card pairs.
    if (switches.discovery && this.lastCast && this.clock - this.lastCast.t <= PAIR_WINDOW) {
      const pair = findPair(this.lastCast.id, h.id);
      if (pair) {
        pair.fire(this, this.clampRange(this.aimPt, 150), pw.mul);
        const isNew = !journal.pairs.includes(pair.key);
        if (isNew) { journal.pairs.push(pair.key); saveJournal(); }
        if (!run.pairsThisRun.includes(pair.key)) run.pairsThisRun.push(pair.key);
        this.hud()?.pairPopup(pair.name, isNew);
        this.cameras.main.flash(150, 255, 230, 180);
        this.lastCast = null;
        return;
      }
    }
    this.lastCast = { id: h.id, t: this.clock };
  }

  private updateFlow(dt: number): void {
    this.flowT -= dt;
    const c = this.d.cellIndex(this.player.x, this.player.y);
    if (c !== this.flowCell || this.flowT <= 0) {
      this.flowCell = c;
      this.flowT = 0.4;
      this.d.bfs(c, this.flow);
    }
  }

  private updateZones(dt: number): void {
    const g = this.zoneG;
    g.clear();
    for (const z of this.zones) {
      z.t -= dt;
      const a = Math.min(1, z.t * 3);
      g.fillStyle(0x8fd8ff, 0.14 * a);
      g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(1, 0xbfeaff, 0.8 * a);
      g.strokeCircle(z.x, z.y, z.r);
      const hand = -Math.PI / 2 + (z.t / z.total) * Math.PI * 2;
      g.lineBetween(z.x, z.y, z.x + Math.cos(hand) * z.r * 0.8, z.y + Math.sin(hand) * z.r * 0.8);
      for (let k = 0; k < 12; k++) {
        const ta = (k * Math.PI) / 6;
        g.lineBetween(z.x + Math.cos(ta) * z.r * 0.86, z.y + Math.sin(ta) * z.r * 0.86, z.x + Math.cos(ta) * z.r, z.y + Math.sin(ta) * z.r);
      }
    }
    this.zones = this.zones.filter((z) => z.t > 0);
  }

  private updateEnemies(edt: number, dt: number): void {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.flashT -= dt;
      if (e.corpse) {
        e.t -= edt;
        if (e.t < 1 && Math.floor(e.t * 8) % 2 === 0) e.sprite.setAlpha(0.9);
        else e.sprite.setAlpha(0.55);
        if (e.t <= 0) this.reviveEnemy(e);
        continue;
      }
      const frozen = this.inZone(e.x, e.y);
      e.frozen = frozen || edt === 0;
      const kdt = frozen ? 0 : edt;
      if (e.kind === 'boss') updateBoss(this, e, frozen ? edt * 0.35 : edt);
      else if (kdt > 0) {
        if (e.kx || e.ky) {
          this.moveCircle(e, e.kx * kdt, e.ky * kdt, e.r);
          const f = Math.exp(-9 * kdt);
          e.kx *= f;
          e.ky *= f;
          if (Math.hypot(e.kx, e.ky) < 3) e.kx = e.ky = 0;
        }
        updateEnemy(this, e, kdt);
      }
      if (this.ending) return;
    }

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
        const heavyA = a.kind === 'boss' || a.kind === 'champion';
        const heavyB = b.kind === 'boss' || b.kind === 'champion';
        if (!heavyA) this.moveCircle(a, -nx * push * (heavyB ? 2 : 1), -ny * push * (heavyB ? 2 : 1), a.r);
        if (!heavyB) this.moveCircle(b, nx * push * (heavyA ? 2 : 1), ny * push * (heavyA ? 2 : 1), b.r);
      }
      if (p.dash || a.state === 'hidden') continue;
      const d = dist(a, p);
      const min = a.r + p.r;
      if (d < min && d > 0.01) {
        const nx = (a.x - p.x) / d;
        const ny = (a.y - p.y) / d;
        if (a.kind === 'boss' || a.kind === 'champion') this.moveCircle(p, -nx * (min - d), -ny * (min - d), p.r);
        else this.moveCircle(a, nx * (min - d), ny * (min - d), a.r);
      }
    }

    for (const e of this.enemies) {
      if (e.dead) continue;
      const sp = e.sprite;
      sp.setPosition(e.x, e.y).setDepth(DEPTH_SORT + e.y);
      e.shadow.setPosition(e.x, e.y).setDepth(DEPTH_SORT + e.y - 0.5);
      if (e.kind === 'boss') {
        const bob = Math.sin(this.clock * 2) * 2;
        sp.setY(e.y - 6 + bob);
        sp.setScale(1 + (e.state === 'windup' ? 0.06 : 0));
        sp.setRotation(Math.sin(this.clock * (e.boss?.phase === 2 ? 3 : 1.2)) * 0.12);
      } else if (!e.corpse) {
        if (e.state === 'hidden') sp.setAlpha(0.08 + 0.04 * Math.sin(this.clock * 5 + e.x));
        else sp.setAlpha(1);
        sp.setFlipX(e.faceX < 0);
        const want = e.moving ? e.runAnim : e.idleAnim;
        if (!e.frozen && sp.anims.currentAnim?.key !== want && this.anims.exists(want)) sp.play(want);
        if (e.frozen) sp.anims.pause(); else if (sp.anims.isPaused) sp.anims.resume();
        const wind = e.state === 'windup' && e.windupTotal > 0 ? 1 - Math.max(0, e.t) / e.windupTotal : 0;
        sp.setScale(1 + wind * 0.15, 1 - wind * 0.1);
      }
      this.tintEnemy(e);
    }
    for (const e of this.enemies) if (e.dead) e.destroy();
    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  private tintEnemy(e: Enemy): void {
    const sp = e.sprite;
    if (e.flashT > 0) sp.setTintFill(0xffffff);
    else if (e.corpse) sp.setTint(0x607060);
    else if (e.frozen) sp.setTint(0x9fd8ff);
    else if (e.state === 'windup') sp.setTint(0xffc0a0);
    else if (e.revived) sp.setTint(0xa0ffc0);
    else if (e.boss?.phase === 2) sp.setTint(0xffc0b0);
    else sp.clearTint();
  }

  private updateProjectiles(dt: number, edt: number): void {
    const p = this.player;
    for (const pr of this.projectiles) {
      const frozen = pr.owner === 'enemy' && (edt === 0 || this.inZone(pr.x, pr.y));
      const pdt = pr.owner === 'enemy' ? (frozen ? 0 : edt) : dt;
      pr.obj.setTint(frozen ? 0x9fd8ff : 0xffffff);
      if (pdt === 0) continue;
      pr.life -= pdt;
      if (pr.life <= 0) { pr.dead = true; continue; }
      if (pr.homing) {
        if (!pr.target || pr.target.dead || pr.target.corpse) pr.target = this.nearestEnemy(pr.x, pr.y, 200);
        if (pr.target) {
          const want = Math.atan2(pr.target.y - pr.y, pr.target.x - pr.x);
          let cur = Math.atan2(pr.vy, pr.vx);
          cur += Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - cur), -pr.homing * pdt, pr.homing * pdt);
          pr.vx = Math.cos(cur) * pr.speed;
          pr.vy = Math.sin(cur) * pr.speed;
        }
      }
      pr.x += pr.vx * pdt;
      pr.y += pr.vy * pdt;
      if (!this.d.isOpen(pr.x, pr.y)) {
        pr.dead = true;
        for (let k = 0; k < 3; k++) this.spark(pr.x, pr.y - 8, pr.owner === 'enemy' ? 0x9fc4ff : 0xffe080, 12);
        continue;
      }
      if (pr.owner === 'player') {
        for (const e of this.enemies) {
          if (e.dead || e.corpse || e.state === 'hidden') continue;
          if (dist(e, pr) < e.r + pr.r) {
            this.damageEnemy(e, pr.dmg, pr.vx * 0.4, pr.vy * 0.4);
            pr.dead = true;
            break;
          }
        }
        pr.obj.rotation += pdt * 10;
      } else if (dist(p, pr) < p.r + pr.r) {
        if (this.hurtPlayer(pr.dmg, pr.x - pr.vx, pr.y - pr.vy)) pr.dead = true;
      }
      pr.obj.setPosition(pr.x, pr.y - 8).setDepth(DEPTH_SORT + pr.y + 1);
      pr.glow.setPosition(pr.x, pr.y - 8).setDepth(DEPTH_SORT + pr.y + 1.1);
      pr.shadow.setPosition(pr.x, pr.y).setDepth(DEPTH_SORT + pr.y - 0.6);
    }
    for (const pr of this.projectiles) if (pr.dead) { pr.obj.destroy(); pr.glow.destroy(); pr.shadow.destroy(); }
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);
  }

  private updateTelegraphs(dt: number, edt: number): void {
    const g = this.teleG;
    g.clear();
    const fire: Telegraph[] = [];
    for (const t of this.telegraphs) {
      t.t -= t.owner === 'player' ? dt : edt;
      const f = 1 - Math.max(0, t.t) / t.total;
      if (t.owner === 'hazard') {
        g.fillStyle(0x000000, 0.25 + 0.35 * f);
        g.fillCircle(t.x, t.y, t.r * (0.3 + 0.7 * f));
      } else {
        g.fillStyle(t.color, 0.1 + 0.2 * f);
        g.fillCircle(t.x, t.y, t.r * f);
        g.lineStyle(1, t.color, 0.9);
        g.strokeCircle(t.x, t.y, t.r);
      }
      if (t.t <= 0) fire.push(t);
    }
    this.telegraphs = this.telegraphs.filter((t) => t.t > 0);
    for (const t of fire) t.onFire();
  }

  private updateTimers(dt: number, edt: number): void {
    const due: (() => void)[] = [];
    for (const t of this.timers) {
      t.t -= t.real ? dt : edt;
      if (t.t <= 0) due.push(t.fn);
    }
    this.timers = this.timers.filter((t) => t.t > 0);
    for (const fn of due) fn();
  }

  private updateDecoy(dt: number): void {
    if (!this.decoy) return;
    this.decoy.t -= dt;
    if (this.decoy.t <= 0) {
      const o = this.decoy.obj;
      this.tweens.add({ targets: o, alpha: 0, duration: 250, onComplete: () => o.destroy() });
      this.decoy = null;
    }
  }

  private updateAtmosphere(dt: number): void {
    const v = this.cameras.main.worldView;
    for (const m of this.motes) {
      const im = m.img;
      m.ph += dt;
      im.x += (m.vx + Math.sin(m.ph) * 2) * dt;
      im.y += m.vy * dt;
      if (im.x < v.x || im.x > v.right || im.y < v.y || im.y > v.bottom) {
        im.setPosition(v.x + Math.random() * v.width, v.y + Math.random() * v.height);
        m.ph = 0;
      }
      im.setAlpha(Math.min(1, m.ph / 2) * (0.25 + 0.2 * Math.sin(m.ph * 1.7)));
    }
  }

  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    for (const e of this.enemies) {
      if (e.dead || e.corpse || e.state === 'hidden') continue;
      const wind = 1 - Math.max(0, e.t) / (e.windupTotal || 1);
      if (e.state === 'windup' && (e.kind === 'charger' || e.kind === 'champion' || e.kind === 'boss')) {
        const len = e.kind === 'boss' ? 300 : e.kind === 'champion' ? 130 : 100;
        const a = Math.atan2(e.dirY, e.dirX);
        const w = e.r * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const pts = [
          { x: e.x - (s * w) / 2, y: e.y + (c * w) / 2 },
          { x: e.x + c * len - (s * w) / 2, y: e.y + s * len + (c * w) / 2 },
          { x: e.x + c * len + (s * w) / 2, y: e.y + s * len - (c * w) / 2 },
          { x: e.x + (s * w) / 2, y: e.y - (c * w) / 2 },
        ];
        this.teleG.fillStyle(0xe4472c, 0.1 + 0.25 * wind);
        this.teleG.fillPoints(pts, true);
        this.teleG.lineStyle(1, 0xe4472c, 0.7);
        this.teleG.strokePoints(pts, true);
      } else if (e.state === 'windup' && e.kind === 'caster') {
        g.fillStyle(0x9fc4ff, 0.9);
        g.fillCircle(e.x, e.y - 22, 1 + 2 * wind);
      } else if (e.state === 'windup') {
        g.lineStyle(1, 0xff6a50, 0.9);
        g.strokeCircle(e.x, e.y - 6, e.r + 6 * (1 - wind) + 2);
      }
      if (e.kind !== 'boss' && e.hp < e.maxHp) {
        const w = e.kind === 'champion' ? 24 : 12;
        const top = e.y - e.sprite.displayHeight - 4;
        g.fillStyle(0x120a16, 0.85);
        g.fillRect(e.x - w / 2 - 1, top - 1, w + 2, 3);
        g.fillStyle(e.hp <= e.maxHp * 0.25 && run.slots.some((h) => h?.id === 'death') ? 0x9dffc0 : 0xe4472c);
        g.fillRect(e.x - w / 2, top, w * Math.max(0, e.hp / e.maxHp), 1);
      }
    }
  }

  // ---------------------------------------------------------------- flow

  completeLevel(): void {
    if (this.ending) return;
    this.ending = true;
    run.hp = Math.max(1, Math.ceil(this.player.hp));
    run.stage++;
    this.tweens.add({ targets: [this.playerSprite, this.weapon], alpha: 0, duration: 400 });
    this.cameras.main.fadeOut(600, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Reading'));
  }

  private playerDied(): void {
    if (this.ending) return;
    this.ending = true;
    run.hp = 0;
    run.result = 'death';
    journal.walks++;
    saveJournal();
    this.playerSprite.setTint(0x802020);
    this.tweens.add({ targets: [this.playerSprite, this.weapon], angle: 90, alpha: 0.4, duration: 600 });
    this.cameras.main.shake(300, 0.01);
    this.cameras.main.fadeOut(1400, 20, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('End'));
  }

  private bossDefeated(e: Enemy): void {
    e.dead = true;
    run.kills++;
    run.result = 'victory';
    run.hp = Math.ceil(this.player.hp);
    this.ending = true;
    for (const pr of this.projectiles) { pr.obj.destroy(); pr.glow.destroy(); pr.shadow.destroy(); }
    this.projectiles = [];
    this.telegraphs = [];
    this.teleG.clear();
    this.overlay.clear();
    this.hud()?.announce('The World rights itself', '', 3);
    this.cameras.main.flash(600, 255, 240, 200);
    this.cameras.main.shake(700, 0.01);
    for (let k = 0; k < 30; k++) this.spark(e.x, e.y - 30, k % 2 ? GOLD : 0x5fae6a, 80);
    this.tweens.add({ targets: e.sprite, angle: 180, scale: 1.4, alpha: 0, duration: 1600 });
    this.time.delayedCall(2600, () => {
      this.cameras.main.fadeOut(900, 0, 0, 0);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('End'));
    });
  }

  // ---------------------------------------------------------------- API for cards, enemies, boss, trials

  playerInvisible(): boolean {
    return this.player.invisibleT > 0;
  }

  enemySpeedMul(e: Enemy): number {
    return this.reversed && e.kind !== 'champion' ? 1.12 : 1;
  }

  inZone(x: number, y: number): boolean {
    for (const z of this.zones) if ((z.x - x) ** 2 + (z.y - y) ** 2 < z.r * z.r) return true;
    return false;
  }

  decoyPos(): Pt | null {
    return this.decoy ? { x: this.decoy.x, y: this.decoy.y } : null;
  }

  enemyTarget(e: Enemy): Target | null {
    const p = this.player;
    if (this.decoy && (e.aggro || dist(e, this.decoy) < 130)) {
      e.aggro = true;
      return { x: this.decoy.x, y: this.decoy.y, decoy: true };
    }
    if (this.playerInvisible()) return null;
    if (!e.aggro) {
      const d = dist(e, p);
      const sight = this.card?.id === 'moon' ? 80 : 125;
      if (d < sight && this.d.lineOfSight(e.x, e.y - 4, p.x, p.y - 4)) {
        e.aggro = true;
        for (const o of this.enemies) if (!o.aggro && o.state !== 'hidden' && dist(o, e) < 55) o.aggro = true;
      } else return null;
    }
    return { x: p.x, y: p.y, decoy: false };
  }

  moveCircle(o: { x: number; y: number }, dx: number, dy: number, r: number): boolean {
    const d = this.d;
    if (!d.circleOpen(o.x, o.y, r)) {
      if (d.isOpen(o.x + dx, o.y + dy) || !d.isOpen(o.x, o.y)) {
        const n = d.nearestFloor(o.x, o.y);
        if (!d.isOpen(o.x, o.y)) { o.x += (n.x - o.x) * 0.3; o.y += (n.y - o.y) * 0.3; } else { o.x += dx; o.y += dy; }
      }
      return true;
    }
    let blocked = false;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
    const sx = dx / steps;
    const sy = dy / steps;
    for (let i = 0; i < steps; i++) {
      if (d.circleOpen(o.x + sx, o.y + sy, r)) { o.x += sx; o.y += sy; continue; }
      blocked = true;
      if (sx && d.circleOpen(o.x + sx, o.y, r)) o.x += sx;
      else if (sy && d.circleOpen(o.x, o.y + sy, r)) o.y += sy;
    }
    return blocked;
  }

  steer(e: Enemy, t: Pt, speed: number, dt: number): void {
    let dx = t.x - e.x;
    let dy = t.y - e.y;
    if (!this.d.lineOfSight(e.x, e.y, t.x, t.y)) {
      const n = this.flowNext(e.x, e.y);
      if (n) { dx = n.x - e.x; dy = n.y - e.y; }
    }
    const L = Math.hypot(dx, dy);
    if (L < 0.5) return;
    this.moveCircle(e, (dx / L) * speed * dt, (dy / L) * speed * dt, e.r);
  }

  private flowNext(x: number, y: number): Pt | null {
    const d = this.d;
    const cols = d.cols;
    const i = d.cellIndex(x, y);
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
        if (nx < 0 || ny < 0 || nx >= cols || ny >= d.rows) continue;
        const j = ny * cols + nx;
        if (!d.walk[j] || f[j] < 0) continue;
        if (dx && dy && (!d.walk[cy * cols + nx] || !d.walk[ny * cols + cx])) continue;
        if (f[j] < best) { best = f[j]; bi = j; }
      }
    }
    return bi >= 0 ? d.cellCenter(bi) : null;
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
    const out = d <= max ? { x: aim.x, y: aim.y } : { x: p.x + (dx / d) * max, y: p.y + (dy / d) * max };
    if (!this.d.isOpen(out.x, out.y)) return this.d.nearestFloor(out.x, out.y);
    return out;
  }

  /** Returns true if the hit landed (or was dodged perfectly and consumed). */
  hurtPlayer(dmg: number, fromX: number, fromY: number, unavoidable = false): boolean {
    const p = this.player;
    if (this.ending) return false;
    if (!unavoidable) {
      if (p.dash?.dodge && p.dash.age < 0.16 && switches.mastery && this.slowmoT <= 0) {
        this.slowmoT = 0.6;
        p.dodgeCd = 0;
        this.fxText(p.x, p.y - 30, 'PERFECT', '#bfeaff', 9);
        this.cameras.main.flash(100, 190, 230, 255);
        return false;
      }
      if (p.iframeT > 0 || p.dash) return false;
    }
    if (run.god) {
      p.iframeT = 0.3;
      this.fxText(p.x, p.y - 26, 'god', '#f2b134', 8);
      return true;
    }
    p.hp -= dmg;
    p.iframeT = 0.6;
    this.fxText(p.x, p.y - 26, `-${dmg}`, '#ff5a4a', 10);
    this.shake(0.006, 120);
    this.hud()?.flashDamage();
    this.playerSprite.setTintFill(0xff5a4a);
    this.time.delayedCall(90, () => this.playerSprite.clearTint());
    const a = Math.atan2(p.y - fromY, p.x - fromX);
    this.moveCircle(p, Math.cos(a) * 4, Math.sin(a) * 4, p.r);
    if (p.hp <= 0) this.playerDied();
    return true;
  }

  healPlayer(n: number): void {
    const p = this.player;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + n);
    if (p.hp > before) this.fxText(p.x, p.y - 30, `+${p.hp - before}`, '#9dffc0', 9);
  }

  teleportPlayer(x: number, y: number): void {
    const p = this.player;
    p.x = x;
    p.y = y;
    p.dash = null;
    this.cameras.main.flash(120, 0, 0, 0);
  }

  damageEnemy(e: Enemy, dmg: number, kx: number, ky: number): void {
    if (e.dead || e.corpse) return;
    if (e.boss && e.boss.mode === 'turn') {
      this.fxText(e.x, e.y - 60, 'immune', '#d6c6cf', 8);
      return;
    }
    e.hp -= dmg;
    e.flashT = 0.08;
    e.aggro = true;
    if (e.state === 'hidden' || e.state === 'reveal') e.state = 'chase';
    const heavy = e.kind === 'boss' || e.kind === 'champion';
    if (!heavy) { e.kx += kx; e.ky += ky; }
    const big = dmg >= 30;
    const top = e.kind === 'boss' ? e.y - 70 : e.y - e.sprite.displayHeight - 2;
    this.fxText(e.x + (Math.random() - 0.5) * 8, top, String(dmg), big ? '#f2b134' : '#ffffff', big ? 11 : 8);
    for (let k = 0; k < 3; k++) this.spark(e.x, e.y - 6, 0xffffff, 14);
    if (e.hp <= 0) this.killEnemy(e, false);
  }

  executeEnemy(e: Enemy): void {
    if (e.dead || e.kind === 'boss' || e.kind === 'champion') return;
    this.fxText(e.x, e.y - 24, 'EXECUTED', '#9dffc0', 9);
    this.hitStop(0.06);
    this.shake(0.005, 90);
    e.corpse = false;
    e.hp = 0;
    this.killEnemy(e, true);
  }

  private reviveEnemy(e: Enemy): void {
    e.corpse = false;
    e.revived = true;
    e.hp = Math.ceil(e.maxHp * 0.6);
    e.state = 'chase';
    e.aggro = true;
    e.sprite.setAngle(0).setAlpha(1);
    this.fxText(e.x, e.y - 22, 'rises!', '#9dffc0', 8);
    this.fxRing(e.x, e.y, 10, 0x9dffc0);
  }

  private killEnemy(e: Enemy, executed: boolean): void {
    if (e.kind === 'boss') { this.bossDefeated(e); return; }
    const verdict = this.trial.onKill ? this.trial.onKill(e, executed) : 'dead';
    if (verdict === 'corpse' && e.kind !== 'champion') {
      e.corpse = true;
      e.state = 'corpse';
      e.t = this.corpseTime;
      e.kx = e.ky = 0;
      e.sprite.setAngle(e.faceX < 0 ? -90 : 90).setScale(1);
      e.sprite.anims.pause();
      for (let k = 0; k < 5; k++) this.spark(e.x, e.y - 4, 0x777777, 16);
      return;
    }
    e.dead = true;
    run.kills++;
    if (e.kind === 'champion') {
      this.hud()?.message('The champion falls!', '#f2b134');
      this.healPlayer(4);
    }
    for (let k = 0; k < 8; k++) this.spark(e.x, e.y - 6, k % 2 ? 0xffffff : 0xe4472c, 24);
    const ghost = this.add.image(e.x, e.y, SHEET, e.sprite.frame.name).setOrigin(0.5, 1).setFlipX(e.sprite.flipX).setTintFill(0xffffff).setDepth(DEPTH_SORT + e.y);
    this.tweens.add({ targets: ghost, alpha: 0, scaleX: 1.4, scaleY: 0.2, duration: 220, onComplete: () => ghost.destroy() });
    const skull = this.add.image(e.x, e.y, SHEET, 'skull').setOrigin(0.5, 1).setDepth(DEPTH_FLOOR_DECO + 3).setPipeline('Light2D').setAlpha(0.8);
    this.tweens.add({ targets: skull, alpha: 0, delay: 6000, duration: 1000, onComplete: () => skull.destroy() });
  }

  /** Enemy falls into a Tower pit. */
  dropEnemy(e: Enemy): void {
    if (e.dead) return;
    e.dead = true;
    const sp = this.add.image(e.x, e.y, SHEET, e.sprite.frame.name).setOrigin(0.5, 1).setDepth(DEPTH_FLOOR_DECO + 4).setPipeline('Light2D');
    this.tweens.add({ targets: sp, y: e.y + 20, scale: 0.3, alpha: 0, duration: 500, onComplete: () => sp.destroy() });
  }

  damageInCircle(x: number, y: number, r: number, dmg: number, knock = 0): number {
    let n = 0;
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > r + e.r) continue;
      if (e.corpse) { this.executeEnemy(e); n++; continue; }
      const a = Math.atan2(e.y - y, e.x - x);
      this.damageEnemy(e, dmg, Math.cos(a) * knock, Math.sin(a) * knock);
      n++;
    }
    for (const pr of this.props) if (Math.hypot(pr.x - x, pr.y - y) < r + pr.r) pr.onHit();
    return n;
  }

  addProp(p: Prop): void {
    this.props.push(p);
  }

  telegraph(x: number, y: number, r: number, delay: number, color: number, onFire: () => void, owner: Telegraph['owner'] = 'player'): void {
    this.telegraphs.push({ x, y, r, t: delay, total: delay, color, onFire, owner });
  }

  timer(t: number, fn: () => void, real = true): void {
    this.timers.push({ t, fn, real });
  }

  /** Something falls from above onto (x,y): its shadow grows while it drops, then onLand fires. */
  fallingStrike(x: number, y: number, r: number, delay: number, tex: string, onLand: () => void): void {
    const sh = this.add.image(x, y, 'shadow').setDepth(DEPTH_FLOOR_DECO + 4).setScale(0.2).setAlpha(0.3);
    const key = tex === 'rock' ? SHEET : tex;
    const obj = this.add.image(x, y - 140, key, tex === 'rock' ? 'skull' : undefined).setOrigin(0.5, 1).setDepth(DEPTH_SORT + y + 2);
    if (tex === 'rock') obj.setTint(0x8a8070).setPipeline('Light2D');
    const glow = tex !== 'rock' ? this.add.image(x, y - 140, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(tex === 'meteor' ? 0xff8040 : 0xffe080).setScale(0.5).setDepth(DEPTH_SORT + y + 2.1) : null;
    const light = tex !== 'rock' ? this.lights.addLight(x, y - 140, 40, tex === 'meteor' ? 0xff8040 : 0xffe080, 1.2) : null;
    this.tweens.add({ targets: sh, scale: (r / 7) * 1, alpha: 0.75, duration: delay * 1000, ease: 'Quad.easeIn' });
    this.tweens.add({
      targets: glow ? [obj, glow] : [obj], y: y - 2, duration: delay * 1000, ease: 'Quad.easeIn',
      onUpdate: () => { if (light) { light.y = obj.y - 4; } },
      onComplete: () => {
        obj.destroy();
        glow?.destroy();
        sh.destroy();
        if (light) this.lights.removeLight(light);
        for (let k = 0; k < 6; k++) this.spark(x, y - 2, tex === 'rock' ? 0xa89a88 : 0xffe0a0, 20);
        this.dustAt(x, y, 1.5);
        onLand();
      },
    });
  }

  startDash(o: { dirX: number; dirY: number; speed: number; duration: number; tint: number; onTouch?: (e: Enemy) => void; dodge?: boolean }): void {
    const p = this.player;
    p.dash = { vx: o.dirX * o.speed, vy: o.dirY * o.speed, t: o.duration, age: 0, onTouch: o.onTouch, hit: new Set(), ghostT: 0, tint: o.tint, dodge: !!o.dodge };
    p.iframeT = Math.max(p.iframeT, o.duration + 0.08);
  }

  spawnPlayerProjectile(o: { x: number; y: number; angle: number; speed: number; dmg: number; r: number; life: number; homing: number; tex: string; light?: number }): void {
    const obj = this.add.image(o.x, o.y - 8, o.tex);
    const glow = this.add.image(o.x, o.y - 8, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(o.light ?? 0xffe080).setScale(0.3).setAlpha(0.7);
    const shadow = this.add.image(o.x, o.y, 'shadow').setScale(0.4).setAlpha(0.6);
    this.projectiles.push({
      obj, glow, shadow, x: o.x, y: o.y + 8, vx: Math.cos(o.angle) * o.speed, vy: Math.sin(o.angle) * o.speed, r: o.r, dmg: o.dmg,
      owner: 'player', life: o.life, homing: o.homing, speed: o.speed, target: null, dead: false,
    });
  }

  spawnEnemyBullet(x: number, y: number, angle: number, speed: number, dmg: number, tex: string, r: number): void {
    const obj = this.add.image(x, y, tex);
    const glow = this.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(tex === 'orb' ? 0xc0a0ff : 0x80c0ff).setScale(0.35).setAlpha(0.8);
    const shadow = this.add.image(x, y + 8, 'shadow').setScale(0.4).setAlpha(0.6);
    this.projectiles.push({
      obj, glow, shadow, x, y: y + 8, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r, dmg,
      owner: 'enemy', life: 7, homing: 0, speed, target: null, dead: false,
    });
  }

  spawnDecoy(x: number, y: number, dur: number): void {
    if (this.decoy) this.decoy.obj.destroy();
    const obj = this.add.sprite(x, y, SHEET, 'elf_m_idle_anim_f0').setOrigin(0.5, 1).play('elf_m_idle_anim').setTint(0xb9a6ff).setAlpha(0.75).setDepth(DEPTH_SORT + y);
    this.decoy = { obj, x, y, t: dur };
    this.fxRing(x, y - 8, 20, 0xb9a6d9);
  }

  setInvisible(dur: number): void {
    this.player.invisibleT = dur;
  }

  addFreezeZone(x: number, y: number, r: number, dur: number): void {
    this.zones.push({ x, y, r, t: dur, total: dur });
    this.fxRing(x, y, r, 0xbfeaff);
  }

  /** Hanged Man trial: the whole world stops; only the Fool moves. */
  setStillness(on: boolean): void {
    this.stillness = on;
    const cam = this.cameras.main;
    if (on) {
      if (!this.stillFx) this.stillFx = cam.postFX.addColorMatrix();
      this.stillFx.reset();
      this.stillFx.saturate(-0.85);
      this.stillFx.brightness(0.9, true);
      cam.flash(120, 200, 240, 255);
      this.hud()?.message('Time stands still.', '#bfeaff');
    } else if (this.stillFx) {
      this.stillFx.reset();
    }
  }

  summonAround(e: Enemy, n: number): void {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random();
      const x = e.x + Math.cos(a) * (e.r + 16);
      const y = e.y + Math.sin(a) * (e.r + 16);
      if (!this.d.circleOpen(x, y, 6)) continue;
      const m = this.spawnEnemyAt('husk', x, y, 1.3);
      m.aggro = true;
      this.fxRing(x, y, 10, 0x5fae6a);
    }
  }

  bossAnnounce(name: string): void {
    if (name) this.hud()?.message(name, '#f1e4c3');
  }

  bossPhaseTwo(e: Enemy): void {
    this.cameras.main.flash(300, 255, 255, 255);
    this.shake(0.012, 400);
    this.summonAround(e, 4);
    for (const pr of this.projectiles) if (pr.owner === 'enemy') pr.dead = true;
    if (switches.story) this.hud()?.readerLine('"Stay, little Fool. I turned the World so you would never have to leave me."', 4.5);
    else this.hud()?.announce('The World turns', 'Everything is faster now.', 1.6);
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
      .text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, color, stroke: '#120a16', strokeThickness: 2 })
      .setOrigin(0.5)
      .setDepth(DEPTH_FX_TOP + 10);
    this.tweens.add({ targets: t, y: y - 10, alpha: 0, duration: 750, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  fxSlash(x: number, y: number, angle: number, r: number): void {
    const g = this.add.graphics().setDepth(DEPTH_SORT + this.player.y + 0.5).setBlendMode(Phaser.BlendModes.ADD);
    g.lineStyle(2, 0xffffff, 0.9);
    g.beginPath();
    g.arc(x, y, r * 0.85, angle - 1.0, angle + 1.0);
    g.strokePath();
    g.lineStyle(1, 0xffe0a0, 0.6);
    g.beginPath();
    g.arc(x, y, r * 0.6, angle - 0.8, angle + 0.8);
    g.strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: 130, onComplete: () => g.destroy() });
  }

  fxSwipe(x: number, y: number, angle: number, r: number, color: number): void {
    const g = this.add.graphics().setDepth(DEPTH_FX_TOP - 1);
    g.fillStyle(color, 0.4);
    g.slice(x, y, r, angle - 1.0, angle + 1.0, false);
    g.fillPath();
    this.tweens.add({ targets: g, alpha: 0, duration: 140, onComplete: () => g.destroy() });
  }

  fxRing(x: number, y: number, r: number, color: number): void {
    const g = this.add.graphics().setDepth(DEPTH_FX_TOP - 1).setPosition(x, y).setBlendMode(Phaser.BlendModes.ADD);
    g.lineStyle(1.5, color, 0.95);
    g.strokeCircle(0, 0, r);
    g.setScale(0.6);
    this.tweens.add({ targets: g, scale: 1.1, alpha: 0, duration: 320, onComplete: () => g.destroy() });
  }

  fxStarMark(x: number, y: number, dur: number): void {
    const img = this.add.image(x, y - 10, 'pstar').setDepth(DEPTH_FX_TOP - 2).setTint(0xbfeaff);
    this.tweens.add({ targets: img, alpha: 0.3, duration: dur * 1000, onComplete: () => img.destroy() });
  }

  fxLightning(x: number, y: number, r: number): void {
    const g = this.add.graphics().setDepth(DEPTH_FX_TOP).setBlendMode(Phaser.BlendModes.ADD);
    g.fillStyle(0xfff6d0, 0.35);
    g.fillCircle(x, y, r);
    const pts: Pt[] = [];
    let cx = x + (Math.random() - 0.5) * 40;
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      cx += (Math.random() - 0.5) * 14;
      pts.push({ x: cx * (1 - t) + x * t, y: y - 170 * (1 - t) });
    }
    g.lineStyle(4, GOLD, 0.6);
    g.strokePoints(pts);
    g.lineStyle(1.5, 0xffffff, 1);
    g.strokePoints(pts);
    this.tweens.add({ targets: g, alpha: 0, duration: 300, onComplete: () => g.destroy() });
    const light = this.lights.addLight(x, y - 20, r * 4, 0xfff0c0, 3);
    this.tweens.add({ targets: light, intensity: 0, duration: 350, onComplete: () => this.lights.removeLight(light) });
    for (let k = 0; k < 10; k++) this.spark(x, y, GOLD, 50);
  }

  spark(x: number, y: number, color: number, spread = 30): void {
    const s = this.add.image(x, y, 'spark').setTint(color).setDepth(DEPTH_FX_TOP - 3).setScale(0.5 + Math.random() * 0.5).setBlendMode(Phaser.BlendModes.ADD);
    const a = Math.random() * Math.PI * 2;
    const d = spread * (0.3 + Math.random() * 0.7);
    this.tweens.add({ targets: s, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.7, alpha: 0, scale: 0.1, duration: 280 + Math.random() * 240, onComplete: () => s.destroy() });
  }

  dustAt(x: number, y: number, size = 1): void {
    const s = this.add.image(x + (Math.random() - 0.5) * 4, y, 'shadow').setTint(0x9a8a7a).setAlpha(0.35).setScale(0.3 * size).setDepth(DEPTH_SORT + y - 0.4);
    this.tweens.add({ targets: s, y: y - 4, scale: 0.7 * size, alpha: 0, duration: 450, onComplete: () => s.destroy() });
  }

  debris(x: number, y: number): void {
    for (let k = 0; k < 3; k++) {
      const s = this.add.image(x + (Math.random() - 0.5) * 12, y - 40 - Math.random() * 30, SHEET, 'skull').setScale(0.35).setTint(0x6a6058).setDepth(DEPTH_SORT + y + 1).setPipeline('Light2D');
      this.tweens.add({ targets: s, y: y + 6, alpha: 0, duration: 450 + Math.random() * 200, ease: 'Quad.easeIn', onComplete: () => s.destroy() });
    }
  }

  // ---------------------------------------------------------------- debug

  debugSkip(): void {
    if (this.isBoss && this.boss && !this.boss.dead) this.bossDefeated(this.boss);
    else { this.openExit(true); this.completeLevel(); }
  }

  debugKillAll(): void {
    for (const e of [...this.enemies]) {
      if (e.kind === 'boss') continue;
      this.executeEnemy(e);
      if (!e.dead) { e.dead = true; }
    }
  }

  debugOpenExit(): void {
    this.openExit();
  }
}

export const TILE_SIZE = TILE;
