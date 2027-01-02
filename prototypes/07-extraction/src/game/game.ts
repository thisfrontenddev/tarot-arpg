// Arcana Crypt, extraction: bring up to three cards you own into one large crypt, find more in
// chests and on elites, and stand in one of the two exits to keep everything you carry. Every
// minute the dungeon draws a card nobody holds and gets stronger. Die, and it holds your cards
// on the next run, on elites you can win them back from. The Devil guards two cards near one exit.
import * as THREE from 'three';
import { Input } from '../input';
import { CELL, Crypt, generateCrypt } from '../gen/crypt';
import { hashSeed, randomSeed } from '../gen/rng';
import { CRYPT_LOOK, Stage } from '../render/stage';
import { Effects, Orb, Ring, additive, arcGeometry, floorPlane, glowSprite, hdr } from '../render/fx';
import { Rig, animateWalk, buildHero, initRig, setFlash } from '../render/models';
import { Body, BodyKey, Crowd } from '../render/crowd';
import { DevilModel } from '../render/devil';
import { Chest, EXIT_R, Level } from '../render/level';
import { TEX } from '../render/textures';
import { Hud, SLOT_KEYS, clock } from '../ui/hud';
import { ALL_CARDS, CARDS, CardId, cardCanvas } from './cards';
import { Save, loadSave, resetSave, writeSave } from './save';

type State = 'prep' | 'play' | 'bag' | 'dead' | 'escaped';
type Kind = 'skeleton' | 'ghoul' | 'cultist' | 'brute' | 'imp';

const MAX_HP = 10;
const SPEED = 6;
const HERO_R = 0.4;
/** Cards you can bring, carry and use at once. */
const BRING = 3;
const CARRY = 6;
const SLOTS = 4;

/** The Devil's hall, in metres: who counts as inside, where he wakes, how far he walks. */
const HALL_IN = 17;
const HALL_WAKE = 11;
const HALL_WALK = 9;

/** Tuning for the run. Times in seconds, distances in metres. */
const RUN = {
  drawEvery: 60,
  /** Enemy health gained each time the dungeon draws. */
  hpPerThreat: 0.15,
  /** Enemies that come along with each minute's elite. */
  escorts: 2,
  exitTime: 8,
  /** Everything this close wakes when you step into an exit, and more keep coming. */
  exitNoise: 40,
  hordeEvery: 1.5,
  hordeSize: 2,
  maxAlive: 50,
  start: { skeleton: 15, ghoul: 8, cultist: 7, brute: 3, imp: 0 } as Record<Kind, number>,
  eliteHp: 260,
  bossHp: 1300,
  chests: 5,
};

/** Tuning for the cards the dungeon holds. */
const CURSE = {
  stormEvery: [2.4, 4.0], stormDelay: 1.15, stormR: 2.3,
  healPerSec: 0.03, bossHealPerSec: 0.0025,
  reviveHp: 0.3, reviveDelay: 1.5,
  trailGap: 1.1, trailLife: 2.6, trailArm: 0.45, maxFires: 80,
  torchRange: 0.5,
  bigScale: 1.3, bigHp: 1.4, bossScale: 1.15, bossHp: 1.2,
  snareTime: 1.8, snareSpeed: 0.55,
  burstEvery: [2.5, 6], burstTime: 1.2, burstSpeed: 1.9,
};
interface Enemy {
  kind: Kind;
  body: Body;
  rig: Rig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  hp: number;
  max: number;
  /** Radius without Strength's growth. */
  r0: number;
  r: number;
  big: boolean;
  speed: number;
  state: 'idle' | 'chase' | 'windup' | 'attack' | 'recover' | 'dead';
  t: number;
  cd: number;
  aggro: boolean;
  phase: number;
  flash: number;
  burn: number;
  slow: number;
  suspend: number;
  stun: number;
  tx: number;
  tz: number;
  room: number;
  rope: THREE.Mesh | null;
  ring: Ring | null;
  spikeCycle: number;
  dead: number;
  wheelHit: number;
  /** Death (dungeon): has already come back once; seconds until it stands up again. */
  revived: boolean;
  reviveT: number;
  haste: Haste;
  trail: Trail;
  elite: boolean;
  /** Elites: the dungeon card it brings. */
  carries: CardId | null;
  marker: THREE.Group | null;
  /** Came for you during the run. */
  hunter: boolean;
}

/** A card on the floor. Locked ones are The Devil's until he falls. */
interface LooseCard {
  id: CardId;
  x: number;
  z: number;
  g: THREE.Group;
  armed: boolean;
  locked: boolean;
  /** Seconds it stays on show before you can take it. */
  wait: number;
  /** You have been told your bag is full. */
  told: boolean;
}

/** Wheel of Fortune (dungeon): time left in a speed burst, and until the next one. */
interface Haste {
  t: number;
  next: number;
}

/** The Sun (dungeon): where the last fire patch was dropped. */
interface Trail {
  x: number;
  z: number;
}

interface Fire {
  x: number;
  z: number;
  r: number;
  age: number;
  g: THREE.Group;
  glow: THREE.MeshBasicMaterial;
  flame: THREE.Sprite;
}

interface Shot {
  orb: Orb;
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  dmg: number;
  hostile: boolean;
  r: number;
  target: Enemy | null;
  speed: number;
}

interface Strike {
  x: number;
  z: number;
  r: number;
  delay: number;
  ring: Ring;
  kind: 'tower' | 'meteor' | 'storm';
  orb: Orb | null;
}

interface Drop {
  x: number;
  z: number;
  g: THREE.Group;
  t: number;
}

interface Boss {
  model: DevilModel;
  x: number;
  z: number;
  face: number;
  hp: number;
  max: number;
  big: boolean;
  phase2: boolean;
  state: 'dormant' | 'rising' | 'idle' | 'windup' | 'act' | 'recover' | 'dying';
  t: number;
  /** Seconds you have been out of his hall. */
  away: number;
  pattern: 'fan' | 'stomp' | 'lane' | 'rain' | 'summon';
  count: number;
  angle: number;
  ring: Ring | null;
  lane: THREE.Mesh | null;
  order: number;
  summonCd: number;
  exposed: number;
  flash: number;
  wheelHit: number;
  revived: boolean;
  haste: Haste;
  trail: Trail;
}

interface Wave {
  x: number;
  z: number;
  r: number;
  max: number;
  mesh: THREE.Mesh;
  hit: boolean;
}

const tmpV = new THREE.Vector3();

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function newHaste(): Haste {
  return { t: 0, next: 1 + Math.random() * CURSE.burstEvery[1] };
}

function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function pickOne<T>(list: T[]): T | null {
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

function rand(range: number[]): number {
  return range[0] + Math.random() * (range[1] - range[0]);
}

export class Game {
  readonly stage: Stage;
  readonly fx: Effects;
  readonly hud: Hud;
  readonly input: Input;
  private hero: Rig;
  private crowd: Crowd;
  state: State = 'prep';
  paused = false;
  private runSeed = randomSeed();
  private crypt!: Crypt;
  private level!: Level;
  private enemies: Enemy[] = [];
  private shots: Shot[] = [];
  private strikes: Strike[] = [];
  private drops: Drop[] = [];
  private waves: Wave[] = [];
  private fires: Fire[] = [];
  private chests: Chest[] = [];
  /** Cards lying on the floor. */
  private loose: LooseCard[] = [];
  private stormT = 3;
  /** You escaped: nothing can hurt you any more. */
  private safe = false;
  private boss: Boss | null = null;
  private flow: Int32Array = new Int32Array(1);
  private flowCell = -1;
  /** Walking distance to each exit, per cell. */
  private exitDist: Int32Array[] = [];
  private aim = new THREE.Vector3();
  private time = 0;
  private hitStop = 0;
  private fade = 0;
  private last = performance.now();

  // Between runs.
  save: Save = loadSave();
  /** Cards chosen for the next run. */
  private picked: CardId[] = [];
  private lent: CardId | null = null;

  // The run.
  runTime = 0;
  /** How many times the dungeon has grown stronger. */
  threat = 0;
  kills = 0;
  /** Every card you carry, up to six. */
  bag: CardId[] = [];
  /** The cards in use, by slot. Always from the bag. */
  active: (CardId | null)[] = [null, null, null, null];
  /** Cards you brought, and the lost ones the dungeon started with. */
  private brought: CardId[] = [];
  private lostAtStart: CardId[] = [];
  /** Cards the dungeon holds, oldest first. */
  dungeon: CardId[] = [];
  /** The Devil's two cards. */
  private guarded: CardId[] = [];
  /** Seconds stood in an exit. */
  exitT = 0;
  private hordeT = 0;

  // Player.
  p = {
    x: 0,
    z: 0,
    face: 0,
    hp: MAX_HP,
    iframes: 0,
    dodgeT: 0,
    dodgeCd: 0,
    dx: 0,
    dz: 0,
    atkCd: 0,
    combo: 0,
    comboT: 0,
    swingT: 1,
    swingMirror: false,
    walkPhase: 0,
    moveAmt: 0,
    leap: null as null | { sx: number; sz: number; tx: number; tz: number; t: number; dur: number },
    dash: null as null | { dx: number; dz: number; t: number; dur: number; hit: Set<Enemy | Boss>; ghost: number },
    wheel: 0,
    wheelAngle: 0,
    spikeCycle: -1,
    lit: false,
    snare: 0,
  };
  /** Test hook: aim at a world point instead of the mouse. */
  testAim: { x: number; z: number } | null = null;
  /** Test hook: force a camera zoom (close-ups). */
  camZoom: number | null = null;
  /** Cooldowns by card, so moving a card between slots does not refresh it. */
  private cds: Partial<Record<CardId, number>> = {};
  private wheelBlades: THREE.Group;
  private heroLight = new THREE.Vector3();
  private torchFlames: THREE.Sprite[] = [];

  constructor(container: HTMLElement, hudRoot: HTMLElement) {
    this.stage = new Stage(container);
    this.fx = new Effects(this.stage.scene);
    this.hud = new Hud(hudRoot);
    this.input = new Input(container);
    this.crowd = new Crowd(this.stage.scene);
    this.hero = buildHero();
    initRig(this.hero);
    this.stage.scene.add(this.hero.root);
    // The torch sits inside the hero; self-shadowing from it would black the model out.
    this.hero.root.traverse((o) => (o.castShadow = false));
    // The torch flame itself.
    const tip = this.hero.extra.torchTip;
    const f1 = glowSprite(0xff8a3a, 1.6, 0.55, TEX.flame);
    f1.center.set(0.5, 0.15);
    const f2 = glowSprite(0xffe2a0, 1.8, 0.3, TEX.flame);
    f2.center.set(0.5, 0.12);
    const f3 = glowSprite(0xff8a3a, 0.22, 1.4);
    f3.position.y = 0.15;
    tip.add(f3, f1, f2);
    this.torchFlames = [f1, f2];
    this.wheelBlades = this.makeWheel();
    this.stage.scene.add(this.wheelBlades);
    this.buildRun();
    this.showPrep();
    requestAnimationFrame(() => this.frame());
  }

  // ---------------------------------------------------------------- between runs

  /** Choose what to bring. With nothing owned, one random card is lent for the run. */
  private showPrep(): void {
    this.state = 'prep';
    this.picked = this.picked.filter((c) => this.save.owned.includes(c));
    this.lent = null;
    if (!this.save.owned.length) {
      // A card the dungeon does not hold, unless it holds them all.
      const spare = ALL_CARDS.filter((c) => !this.save.lost.includes(c));
      this.lent = pickOne(spare.length ? spare : this.save.lost)!;
      this.picked = [this.lent];
    }
    this.hud.showPrep(
      { owned: this.save.owned, lost: this.save.lost, lent: this.lent, max: BRING },
      this.picked,
      (ids) => this.startRun(ids),
      () => {
        this.save = resetSave();
        this.picked = [];
        this.showPrep();
      },
    );
  }

  private startRun(ids: CardId[]): void {
    this.picked = ids;
    this.runSeed = randomSeed();
    this.hud.hideOverlay();
    this.bag = [...ids];
    this.brought = [...ids];
    this.buildRun();
    this.state = 'play';
    this.hud.announce('Find a way out', 'Two exits. Keep what you carry out.');
  }

  /** A fresh crypt. The dungeon starts with the cards you lost; The Devil takes two nobody holds. */
  private buildRun(): void {
    this.clearField();
    this.runTime = 0;
    this.threat = 0;
    this.kills = 0;
    this.exitT = 0;
    this.hordeT = 0;
    this.stormT = 3;
    this.safe = false;
    this.cds = {};
    this.active = [0, 1, 2, 3].map((i) => this.bag[i] ?? null);

    const seed = hashSeed(this.runSeed, 'crypt');
    const c = (this.crypt = generateCrypt(seed));
    this.level = this.stage.build(c, seed, CRYPT_LOOK);
    const s = c.start;
    Object.assign(this.p, {
      x: s.x, z: s.z, face: Math.PI, hp: MAX_HP, iframes: 0, dodgeT: 0, dodgeCd: 0, atkCd: 0, combo: 0, comboT: 0, swingT: 1,
      moveAmt: 0, leap: null, dash: null, wheel: 0, snare: 0, spikeCycle: -1,
    });
    this.hero.root.rotation.set(0, 0, 0);
    this.stage.zoom = 1;
    this.stage.snap(s.x, s.z);
    this.flow = new Int32Array(c.cols * c.rows);
    this.flowCell = -1;
    this.updateFlow();
    this.exitDist = c.exits.map((e) => c.bfs(c.cellIndex(e.x, e.z)).slice());
    // The start room's braziers are already burning.
    for (const b of this.level.braziers) if (c.roomAt(b.x, b.z) === c.startRoom) this.level.lightBrazier(b);

    this.lostAtStart = this.save.lost.filter((id) => !this.bag.includes(id));
    this.dungeon = [...this.lostAtStart];
    this.guarded = [];
    const spare = shuffle(this.free());
    const taken = shuffle([...this.dungeon]);
    for (let k = 0; k < 2; k++) {
      const id = spare.pop() ?? taken.pop();
      if (id) this.guarded.push(id);
    }
    this.spawnBoss();
    this.spawnChests();
    this.spawnEnemies();
    for (const id of this.dungeon) if (!this.guarded.includes(id)) this.spawnElite(id, this.roomSpot());
    this.bagChanged();
    this.dungeonChanged();
    this.fade = 1;
  }

  private clearField(): void {
    for (const e of this.enemies) this.removeEnemy(e);
    this.enemies = [];
    for (const s of this.shots) s.orb.destroy();
    this.shots = [];
    this.clearHazards();
    for (const d of this.drops) d.g.removeFromParent();
    this.drops = [];
    for (const w of this.waves) w.mesh.removeFromParent();
    this.waves = [];
    for (const l of this.loose) this.freeCardProp(l.g);
    this.loose = [];
    this.chests = [];
    if (this.boss) {
      this.dropBossMarks(this.boss);
      this.boss.model.root.removeFromParent();
      this.boss = null;
    }
    this.fx.clear();
    this.hud.clearFloaters();
    this.hud.setBoss(null);
    this.hud.setArrow(null);
    this.hud.setExit(0, 0);
  }

  /** Pending strikes and fire on the ground. */
  private clearHazards(): void {
    for (const s of this.strikes) {
      this.fx.endRing(s.ring);
      s.orb?.destroy();
    }
    this.strikes = [];
    for (const f of this.fires) this.removeFire(f);
    this.fires = [];
  }

  // ---------------------------------------------------------------- who holds which card

  private cursed(id: CardId): boolean {
    return this.dungeon.includes(id);
  }

  /** Dead for good, not about to rise again. */
  private gone(e: Enemy): boolean {
    return e.state === 'dead' && e.reviveT <= 0;
  }

  /** Cards nobody holds: not you (here or at home), the dungeon, The Devil or the floor. */
  private free(): CardId[] {
    return ALL_CARDS.filter(
      (c) => !this.bag.includes(c) && !(this.save.owned.includes(c) && !this.brought.includes(c)) && !this.cursed(c) && !this.guarded.includes(c) && !this.loose.some((l) => l.id === c),
    );
  }

  /** Puts a card in the bag, and in use if a slot is free. */
  private gain(id: CardId): void {
    this.bag.push(id);
    const slot = this.active.indexOf(null);
    if (slot >= 0) this.active[slot] = id;
    this.bagChanged();
    this.hud.message(slot >= 0 ? `${SLOT_KEYS[slot]}: ${CARDS[id].skill} · escape to keep it` : `${CARDS[id].name} is in your bag · TAB to use it`, 3);
  }

  private bagChanged(): void {
    this.active.forEach((id, i) => this.hud.setSlot(i, id));
    this.hud.setBench(this.bag.filter((c) => !this.active.includes(c)), this.bag.length, CARRY);
  }

  private dungeonChanged(): void {
    const notes: Partial<Record<CardId, string>> = {};
    for (const e of this.enemies) if (e.carries && !this.gone(e)) notes[e.carries] = 'An elite carries it';
    for (const c of this.guarded) if (this.cursed(c)) notes[c] = 'The Devil guards it';
    this.hud.setDungeon(this.dungeon, notes);
    // Strength: living enemies grow or shrink at once.
    for (const e of this.enemies) if (e.state !== 'dead') this.setBig(e, this.cursed('strength'));
    if (this.boss) this.setBossBig(this.boss, this.cursed('strength'));
  }

  private openBag(): void {
    this.state = 'bag';
    const show = () =>
      this.hud.showBag(this.bag, this.active, CARRY, (id) => {
        const slot = this.active.indexOf(id);
        if (slot >= 0) this.active[slot] = null;
        else {
          const free = this.active.indexOf(null);
          if (free < 0) return 'All four are in use. Click one of them first.';
          this.active[free] = id;
        }
        this.bagChanged();
        show();
        return '';
      }, (id) => {
        this.bag = this.bag.filter((c) => c !== id);
        this.active = this.active.map((c) => (c === id ? null : c));
        this.dropCard(id, this.p.x, this.p.z, false);
        this.bagChanged();
        show();
      }, () => this.closeBag());
    show();
  }

  private closeBag(): void {
    if (this.state !== 'bag') return;
    this.hud.hideBag();
    this.state = 'play';
  }

  // ---------------------------------------------------------------- cards on the floor

  private cardProp(id: CardId, reversed: boolean): THREE.Group {
    const g = new THREE.Group();
    const halo = new THREE.Mesh(floorPlane, additive(hdr(CARDS[id].hex, 1.4), TEX.ring, 0.8));
    halo.position.y = 0.05;
    halo.scale.set(1.8, 1, 1.8);
    const tex = new THREE.CanvasTexture(cardCanvas(id, 100, 165));
    tex.colorSpace = THREE.SRGBColorSpace;
    const card = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, rotation: reversed ? Math.PI : 0, fog: false, depthTest: !reversed }));
    card.scale.set(0.8, 1.32, 1);
    card.position.y = 1.2;
    card.renderOrder = 9;
    g.add(halo, card);
    return g;
  }

  private freeCardProp(g: THREE.Group): void {
    g.removeFromParent();
    for (const o of g.children) {
      const m = (o as THREE.Mesh | THREE.Sprite).material as THREE.MeshBasicMaterial | THREE.SpriteMaterial;
      if (o instanceof THREE.Sprite) m.map?.dispose();
      m.dispose();
    }
  }

  /** `armed` false: you have to step away before you can pick it up again. */
  private dropCard(id: CardId, x: number, z: number, armed = true, locked = false): void {
    const g = this.cardProp(id, locked);
    g.position.set(x, 0, z);
    this.stage.scene.add(g);
    this.loose.push({ id, x, z, g, armed, locked, wait: 0.7, told: false });
  }

  private updateLoose(dt: number): void {
    const p = this.p;
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      l.g.children[1].position.y = 1.2 + Math.sin(this.time * 2.5 + i) * 0.1;
      l.wait -= dt;
      const d = Math.hypot(l.x - p.x, l.z - p.z);
      if (d > 1.8) {
        l.armed = true;
        l.told = false;
      }
      if (d > 1.1 || !l.armed || l.locked || l.wait > 0 || this.safe) continue;
      if (this.bag.length >= CARRY) {
        if (!l.told) this.hud.message('You carry six cards · TAB to leave one behind', 3);
        l.told = true;
        continue;
      }
      this.freeCardProp(l.g);
      this.loose.splice(i, 1);
      this.fx.burst(l.x, 1, l.z, CARDS[l.id].hex, 30, 3, 4, 3);
      this.gain(l.id);
    }
  }

  private openChest(c: Chest): void {
    this.level.openChest(c);
    this.fx.burst(c.x, 0.7, c.z, 0xf2b134, 40, 3, 5, 3);
    this.fx.light(c.x, 1.5, c.z, 0xf2b134, 40, 0.6, 10);
    const id = pickOne(this.free());
    const spot = this.openSpotNear(c.x, c.z, 1.5);
    if (id) {
      this.dropCard(id, spot.x, spot.z);
      this.hud.announce(CARDS[id].name, 'Take it, and get it out');
    } else {
      this.dropHeart(spot.x, spot.z);
      this.hud.message('No card left to find · a heart instead', 2.5);
    }
  }

  /** The side of (x, z) closest to the hero that is open floor. */
  private openSpotNear(x: number, z: number, r: number): { x: number; z: number } {
    const a0 = Math.atan2(this.p.z - z, this.p.x - x);
    for (let k = 0; k < 8; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4);
      const q = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (this.crypt.circleOpen(q.x, q.z, 0.4) && !this.level.solids.some((s) => Math.hypot(s.x - q.x, s.z - q.z) < s.r + 0.3)) return q;
    }
    return { x: this.p.x, z: this.p.z };
  }

  // ---------------------------------------------------------------- the clock and the exits

  /** Every minute the dungeon draws a card nobody holds, and everything in it gets tougher. */
  private updateClock(dt: number): void {
    this.runTime += dt;
    if (this.runTime < RUN.drawEvery * (this.threat + 1)) return;
    this.threat++;
    const grow = this.toughness(this.threat) / this.toughness(this.threat - 1);
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      e.max = Math.round(e.max * grow);
      e.hp *= grow;
    }
    const drawn = pickOne(this.free());
    if (drawn) this.dungeon.push(drawn);
    // An elite comes for you with a card no other elite has: the new one if there is one.
    const carried = this.enemies.filter((e) => e.carries && !this.gone(e)).map((e) => e.carries);
    const spare = this.dungeon.filter((c) => !carried.includes(c) && !this.guarded.includes(c));
    const card = drawn ?? pickOne(spare);
    const spot = this.hiddenSpot();
    if (card && spot) this.spawnElite(card, spot).aggro = true;
    for (let k = 0; k < RUN.escorts; k++) this.spawnHunter();
    this.dungeonChanged();
    if (drawn) this.hud.announce(`The dungeon draws ${CARDS[drawn].name}`, CARDS[drawn].curseDesc, 3.4);
    else this.hud.announce('The dungeon grows stronger', 'No card left to draw', 3);
    this.fx.shock(this.p.x, this.p.z, 6, 0xc060ff, 0.7);
  }

  private toughness(threat: number): number {
    return 1 + RUN.hpPerThreat * threat;
  }

  private updateExits(dt: number): void {
    const p = this.p;
    const at = this.level.exits.find((e) => Math.hypot(e.x - p.x, e.z - p.z) < EXIT_R);
    for (const e of this.level.exits) e.progress = 0;
    this.hordeT = Math.max(0, this.hordeT - dt);
    if (!at) {
      if (this.exitT > 0) this.hud.message('You left the circle · the timer starts over', 2);
      this.exitT = 0;
      this.hud.setExit(0, 0);
      return;
    }
    if (this.exitT === 0) {
      this.hud.message('The dead hear you. Hold the circle.', 2.5);
      for (const e of this.enemies) if (e.state !== 'dead' && Math.hypot(e.x - p.x, e.z - p.z) < RUN.exitNoise) this.wake(e);
    }
    this.exitT += dt;
    at.progress = Math.min(1, this.exitT / RUN.exitTime);
    this.hud.setExit(at.progress, RUN.exitTime - this.exitT);
    if (this.hordeT <= 0) {
      this.hordeT = RUN.hordeEvery;
      for (let k = 0; k < RUN.hordeSize + Math.min(2, Math.floor(this.threat / 2)); k++) this.spawnHunter();
    }
    if (this.exitT >= RUN.exitTime) this.escape();
  }

  /** The nearest exit on foot, for the arrow. */
  private nearestExit(): { x: number; z: number; metres: number } {
    const cell = this.crypt.cellIndex(this.p.x, this.p.z);
    const d = this.exitDist.map((m) => (m[cell] < 0 ? Infinity : m[cell]));
    const i = d[1] < d[0] ? 1 : 0;
    return { ...this.crypt.exits[i], metres: Number.isFinite(d[i]) ? d[i] * CELL : 0 };
  }

  // ---------------------------------------------------------------- how a run ends

  /** Everything carried is yours. Lost cards still down there stay with the dungeon. */
  private escape(): void {
    this.safe = true;
    this.clearHazards();
    const home = this.save.owned.filter((c) => !this.brought.includes(c));
    const owned = ALL_CARDS.filter((c) => home.includes(c) || this.bag.includes(c));
    this.finish({ owned, lost: this.lostAtStart.filter((c) => this.cursed(c)) });
    this.state = 'escaped';
    const fresh = this.bag.filter((c) => !this.brought.includes(c));
    this.showEnd('You escaped', this.bag.length ? 'Every card you carried is yours' : 'With empty hands', this.bag, (c) => (fresh.includes(c) ? 'New' : 'Kept'));
  }

  /** Everything carried goes to the dungeon, which starts the next run with it. */
  private die(): void {
    const home = this.save.owned.filter((c) => !this.brought.includes(c));
    const lost = ALL_CARDS.filter((c) => this.bag.includes(c) || (this.lostAtStart.includes(c) && this.cursed(c)));
    this.finish({ owned: home, lost });
    this.state = 'dead';
    this.hero.root.rotation.x = -Math.PI / 2;
    this.hero.root.position.y = 0.3;
    this.showEnd('You died', this.bag.length ? 'The dungeon takes what you carried. Kill its elites to win it back.' : 'You carried nothing', this.bag, () => 'Lost');
  }

  private finish(next: Save): void {
    this.save = next;
    if (!writeSave(next)) this.hud.message('This browser does not allow saving: cards last until you close the page', 6);
  }

  private showEnd(title: string, sub: string, cards: CardId[], label: (c: CardId) => string): void {
    this.hud.setExit(0, 0);
    const figs = cards.map((c, i) => `<figure data-i="${i}"><div class="slot"></div><figcaption>${CARDS[c].name}</figcaption><p>${label(c)}</p></figure>`).join('');
    this.hud.showOverlay(
      `<h1>${title}</h1><h2>${sub}</h2>
       <div class="hud-stats"><div><b>${clock(this.runTime)}</b>Time</div><div><b>${this.kills}</b>Kills</div><div><b>${this.save.owned.length} of ${ALL_CARDS.length}</b>Cards owned</div></div>
       ${figs ? `<div class="hud-reading">${figs}</div>` : ''}`,
      'Continue',
      () => {
        this.bag = [];
        this.brought = [];
        this.buildRun();
        this.showPrep();
      },
    );
    document.querySelectorAll<HTMLElement>('.hud-reading figure').forEach((f) => {
      f.querySelector('.slot')!.appendChild(cardCanvas(cards[Number(f.dataset.i)], 96, 158));
    });
  }

  // ---------------------------------------------------------------- spawning

  /** Is this floor cell clear for something of radius r? */
  private clearAt(x: number, z: number, r = 0.8): boolean {
    return (
      this.crypt.circleOpen(x, z, r) &&
      !this.level.solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + r + 0.2) &&
      !this.level.breakables.some((b) => b.alive && Math.hypot(b.x - x, b.z - z) < b.r + r)
    );
  }

  /** Floor cells of ordinary rooms: not the start, the exits or the Devil's hall. */
  private roomCells(): { x: number; z: number; room: number }[] {
    const c = this.crypt;
    const out: { x: number; z: number; room: number }[] = [];
    for (let i = 0; i < c.walk.length; i++) {
      const room = c.roomOf[i];
      if (!c.walk[i] || room < 0 || room === c.startRoom || room === c.hallRoom) continue;
      const q = c.cellCenter(i);
      if (Math.hypot(q.x - c.start.x, q.z - c.start.z) > 16 && this.clearAt(q.x, q.z)) out.push({ ...q, room });
    }
    return shuffle(out);
  }

  /** A clear spot in an ordinary room, away from other elites. */
  private roomSpot(): { x: number; z: number } {
    const cells = this.roomCells().filter((q) => !this.crypt.exitRooms.includes(q.room));
    const elites = this.enemies.filter((e) => e.elite);
    return cells.find((q) => elites.every((e) => Math.hypot(e.x - q.x, e.z - q.z) > 14)) ?? cells[0] ?? this.crypt.hall;
  }

  /** A clear spot out of view, a short walk from the hero. */
  private hiddenSpot(): { x: number; z: number } | null {
    const c = this.crypt;
    this.updateFlow();
    const list: number[] = [];
    for (let i = 0; i < this.flow.length; i++) if (this.flow[i] >= 9 && this.flow[i] <= 17 && c.roomOf[i] !== c.hallRoom) list.push(i);
    for (const i of shuffle(list)) {
      const q = c.cellCenter(i);
      if (Math.hypot(q.x - this.p.x, q.z - this.p.z) > 16.5 && this.clearAt(q.x, q.z)) return q;
    }
    return null;
  }

  private spawnChests(): void {
    const rooms = new Set<number>();
    for (const q of this.roomCells()) {
      if (this.chests.length >= RUN.chests) break;
      if (rooms.has(q.room) || this.crypt.exitRooms.includes(q.room) || !this.clearAt(q.x, q.z, 1)) continue;
      rooms.add(q.room);
      this.chests.push(this.level.addChest(q.x, q.z, Math.random() < 0.5 ? 0 : Math.PI / 2));
    }
  }

  private spawnEnemies(): void {
    const mix: Kind[] = [];
    for (const k of Object.keys(RUN.start) as Kind[]) for (let i = 0; i < RUN.start[k]; i++) mix.push(k);
    shuffle(mix);
    const placed: { x: number; z: number }[] = [];
    for (const q of this.roomCells()) {
      if (!mix.length) break;
      if (placed.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 3)) continue;
      placed.push(q);
      this.addEnemy(mix.pop()!, q.x, q.z);
    }
  }

  /** One more enemy from out of view, already after you. It drops no hearts, so there is nothing to farm. */
  private spawnHunter(): void {
    if (this.enemies.filter((e) => !this.gone(e)).length >= RUN.maxAlive) return;
    const spot = this.hiddenSpot();
    if (!spot) return;
    const r = Math.random();
    const e = this.addEnemy(r < 0.5 ? 'skeleton' : r < 0.85 ? 'ghoul' : 'cultist', spot.x, spot.z, true);
    e.hunter = true;
  }

  private addEnemy(kind: Kind, x: number, z: number, aggro = false, elite = false): Enemy {
    const key: BodyKey = elite ? 'elite' : kind === 'skeleton' ? (`skeleton${Math.floor(Math.random() * 4)}` as BodyKey) : kind;
    const body = this.crowd.take(key);
    const rig = body.rig;
    const stats: Record<Kind, [number, number, number]> = {
      skeleton: [34, 3.3, 0.45],
      ghoul: [22, 5.0, 0.42],
      cultist: [26, 2.6, 0.45],
      brute: [120, 2.1, 0.75],
      imp: [16, 5.5, 0.35],
    };
    const [hp0, speed, r] = stats[kind];
    const hp = Math.round((elite ? RUN.eliteHp : hp0) * this.toughness(this.threat));
    const e: Enemy = {
      kind, body, rig, x, z, vx: 0, vz: 0, face: Math.random() * Math.PI * 2, hp, max: hp, r0: r, r, big: false, speed: elite ? 2.9 : speed,
      state: aggro ? 'chase' : 'idle', t: 0, cd: 1 + Math.random(), aggro, phase: Math.random() * 6,
      flash: 0, burn: 0, slow: 0, suspend: 0, stun: 0, tx: 0, tz: 0, room: this.crypt.roomAt(x, z),
      rope: null, ring: null, spikeCycle: -1, dead: 0, wheelHit: 0,
      revived: false, reviveT: 0, haste: newHaste(), trail: { x, z }, elite, carries: null, marker: null, hunter: false,
    };
    if (elite) {
      rig.root.scale.multiplyScalar(1.25);
      rig.height *= 1.25;
    }
    setFlash(rig, 0);
    if (this.cursed('strength')) this.setBig(e, true);
    this.enemies.push(e);
    return e;
  }

  /** Strength (dungeon): bigger, with more health. Undone if you win the card back. */
  private setBig(e: Enemy, on: boolean): void {
    if (e.big === on) return;
    e.big = on;
    const k = on ? CURSE.bigScale : 1 / CURSE.bigScale;
    e.rig.root.scale.multiplyScalar(k);
    e.rig.height *= k;
    const hk = on ? CURSE.bigHp : 1 / CURSE.bigHp;
    e.max = Math.round(e.max * hk);
    e.hp = Math.max(1, e.hp * hk);
    // Spawn points are only checked for a 0.8 m circle, and it must not grow into a wall.
    const r = on ? Math.min(0.78, e.r0 * CURSE.bigScale) : e.r0;
    if (this.crypt.circleOpen(e.x, e.z, r)) e.r = r;
  }

  /** An elite with one of the dungeon's cards floating above it, upside down. */
  private spawnElite(card: CardId, at: { x: number; z: number }): Enemy {
    const e = this.addEnemy('brute', at.x, at.z, false, true);
    e.carries = card;
    e.marker = this.cardProp(card, true);
    e.marker.children[0].scale.set(3.4, 1, 3.4);
    this.stage.scene.add(e.marker);
    return e;
  }

  private removeEnemy(e: Enemy): void {
    if (e.ring) this.fx.endRing(e.ring);
    e.rope?.removeFromParent();
    if (e.marker) this.freeCardProp(e.marker);
    e.marker = null;
    this.crowd.give(e.body);
  }

  /** The Devil sleeps under his hall, with his cards on show behind him. */
  private spawnBoss(): void {
    const h = this.crypt.hall;
    const model = new DevilModel();
    model.root.position.set(h.x, -7, h.z - 2);
    this.stage.scene.add(model.root);
    this.boss = {
      model, x: h.x, z: h.z - 2, face: 0, hp: RUN.bossHp, max: RUN.bossHp, big: false, phase2: false, state: 'dormant', t: 0, away: 0,
      pattern: 'fan', count: 0, angle: 0, ring: null, lane: null, order: 0, summonCd: 0, exposed: 0, flash: 0, wheelHit: 0,
      revived: false, haste: newHaste(), trail: { x: h.x, z: h.z - 2 },
    };
    this.guarded.forEach((id, i) => this.dropCard(id, h.x + (i - (this.guarded.length - 1) / 2) * 3, h.z - 9, true, true));
  }

  private setBossBig(b: Boss, on: boolean): void {
    if (b.big === on) return;
    b.big = on;
    b.model.root.scale.setScalar(on ? CURSE.bossScale : 1);
    const k = on ? CURSE.bossHp : 1 / CURSE.bossHp;
    b.max = Math.round(b.max * k);
    b.hp *= k;
  }

  private dropBossMarks(b: Boss): void {
    if (b.ring) this.fx.endRing(b.ring);
    b.ring = null;
    b.lane?.removeFromParent();
    b.lane = null;
  }

  // ---------------------------------------------------------------- main loop

  private frame(): void {
    requestAnimationFrame(() => this.frame());
    const now = performance.now();
    const dt = Math.min(1 / 30, (now - this.last) / 1000);
    this.last = now;
    if (this.paused) return;
    this.step(dt);
    this.stage.render(dt);
  }

  /** Test hook: advance n fixed steps, then render once. */
  sim(n: number): void {
    for (let i = 0; i < n; i++) this.step(1 / 60);
    this.stage.render(1 / 60);
  }

  private step(dt: number): void {
    this.time += dt;
    const inp = this.input;
    this.fade = Math.max(0, this.fade - dt * 2.2);
    this.stage.post.grade.uniforms.fade.value = this.fade;

    if (this.state === 'bag') {
      if (inp.wasPressed('tab') || inp.wasPressed('escape')) this.closeBag();
      else for (let k = 0; k < CARRY; k++) if (inp.wasPressed(String(k + 1))) this.hud.clickBag(k);
    } else if (this.state === 'play' && inp.wasPressed('tab')) this.openBag();

    let simDt = dt;
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      simDt = dt * 0.08;
    }
    // The bag stops the world.
    const frozen = this.state === 'bag';
    if (this.state === 'play') {
      this.updateClock(dt);
      this.updatePlayer(simDt);
      this.updateCards(simDt);
      this.updateStorm(simDt);
    } else if (this.state === 'prep') this.idleHero(dt);
    if (this.state === 'play' || this.state === 'dead') {
      this.updateEnemies(simDt);
      this.updateShots(simDt);
      this.updateStrikes(simDt);
      this.updateWaves(simDt);
      this.updateBoss(simDt);
      this.updateFires(simDt);
      this.updateSpikes(simDt);
      this.updateWheel(simDt);
    }
    if (!frozen) {
      this.updateDrops(dt);
      this.fx.update(simDt);
    }
    if (this.state === 'play') {
      this.updateLoose(dt);
      this.updateExits(dt);
    }

    // Camera and lights.
    const p = this.p;
    let fxp = p.x + Math.max(-2.5, Math.min(2.5, (this.aim.x - p.x) * 0.18));
    let fzp = p.z + Math.max(-2, Math.min(2, (this.aim.z - p.z) * 0.18));
    const b = this.boss;
    this.stage.zoom = 1;
    if (b && b.state !== 'dormant' && this.inHall(p)) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      this.stage.zoom = 1.6;
      if (d < 22) {
        fxp += (b.x - p.x) * 0.3;
        fzp += (b.z - p.z) * 0.3;
      }
    }
    if (this.camZoom !== null) this.stage.zoom = this.camZoom;
    this.hero.extra.torchTip.getWorldPosition(this.heroLight);
    // The light sits above the flame, so it spreads instead of blowing out the hero.
    this.heroLight.set((this.heroLight.x + p.x) / 2, 2.9 + this.hero.root.position.y, (this.heroLight.z + p.z) / 2);
    for (const [k, f] of this.torchFlames.entries()) {
      const base = k ? 0.3 : 0.55;
      const q = 1 + Math.sin(this.time * 14 + k) * 0.08 + Math.sin(this.time * 31) * 0.05;
      f.scale.set(base * (2 - q) * 0.6, base * q, 1);
    }
    this.stage.torchRange = this.cursed('moon') ? CURSE.torchRange : 1;
    this.stage.update(dt, fxp, fzp, this.heroLight, tmpV.set(p.x, 0, p.z));
    this.stage.post.grade.uniforms.hurt.value = frozen ? 0 : Math.max(0, p.iframes - 0.4) * 0.8 + (p.hp <= 2 ? 0.2 + Math.sin(this.time * 5) * 0.08 : 0);
    this.stage.post.grade.uniforms.flash.value *= Math.exp(-dt * 10);

    // HUD.
    this.hud.setHearts(Math.max(0, p.hp), MAX_HP);
    this.hud.setLit(p.lit);
    this.active.forEach((id, i) => this.hud.setCooldown(i, id ? (this.cds[id] ?? 0) / CARDS[id].cd : 0, id ? (this.cds[id] ?? 0) : 0));
    this.hud.setDodge(p.dodgeCd <= 0);
    this.hud.setRun(this.runTime, RUN.drawEvery * (this.threat + 1) - this.runTime, this.threat, this.kills);
    if (this.state === 'play') {
      const e = this.nearestExit();
      const s = this.toScreen(tmpV.set(e.x, 1, e.z));
      this.hud.setArrow(s.x, s.y, `Exit ${Math.round(e.metres)} m`);
    } else this.hud.setArrow(null);
    this.hud.setBoss(b && b.state !== 'dormant' ? 'XV · The Devil' : null, b ? b.hp / b.max : 0, b?.phase2);
    this.hud.update(frozen ? 0 : dt);
    inp.endFrame();
  }

  private toScreen(v: THREE.Vector3): { x: number; y: number } {
    const q = v.clone().project(this.stage.camera);
    // Behind the camera the projection flips: send it far off the right edge of the screen instead.
    if (tmpV.copy(v).applyMatrix4(this.stage.camera.matrixWorldInverse).z > -0.1) q.set(-q.x * 1e3, -q.y * 1e3, 1);
    return { x: (q.x * 0.5 + 0.5) * window.innerWidth, y: (-q.y * 0.5 + 0.5) * window.innerHeight };
  }

  private floater(x: number, y: number, z: number, text: string, color: string, big = false): void {
    const s = this.toScreen(tmpV.set(x, y, z));
    this.hud.floater(s.x, s.y, text, color, big);
  }

  // ---------------------------------------------------------------- player

  private moveCircle(x: number, z: number, dx: number, dz: number, r: number): [number, number] {
    const c = this.crypt;
    let nx = x + dx;
    if (!c.circleOpen(nx, z, r)) nx = x;
    let nz = z + dz;
    if (!c.circleOpen(nx, nz, r)) nz = z;
    for (const s of this.level.solids) {
      const ddx = nx - s.x;
      const ddz = nz - s.z;
      const d = Math.hypot(ddx, ddz);
      const min = s.r + r;
      if (d < min && d > 1e-4) {
        const px = s.x + (ddx / d) * min;
        const pz = s.z + (ddz / d) * min;
        if (c.circleOpen(px, pz, r)) {
          nx = px;
          nz = pz;
        }
      }
    }
    for (const b of this.level.breakables) {
      if (!b.alive) continue;
      const ddx = nx - b.x;
      const ddz = nz - b.z;
      const d = Math.hypot(ddx, ddz);
      const min = b.r + r;
      if (d < min && d > 1e-4) {
        const px = b.x + (ddx / d) * min;
        const pz = b.z + (ddz / d) * min;
        if (c.circleOpen(px, pz, r)) {
          nx = px;
          nz = pz;
        }
      }
    }
    return [nx, nz];
  }

  private idleHero(dt: number): void {
    const h = this.hero;
    h.root.position.set(this.p.x, 0, this.p.z);
    h.root.rotation.y = this.p.face;
    animateWalk(h, this.time * 2, 0, this.time);
    this.poseTorch(dt);
  }

  private poseTorch(_dt: number): void {
    const h = this.hero;
    h.armL.rotation.x = -0.75 + Math.sin(this.time * 2) * 0.04;
    h.armL.rotation.z = 0.25;
    h.foreL.rotation.x = -0.9;
  }

  private isLit(x: number, z: number): boolean {
    // Once the Devil wakes, his fire lights the whole hall.
    if (this.boss && this.boss.state !== 'dormant' && this.inHall({ x, z })) return true;
    for (const l of this.level.lights) {
      if (!l.lit || l.intensity <= 0) continue;
      const d = Math.hypot(l.pos.x - x, l.pos.z - z);
      if (d < l.distance * 0.45) return true;
    }
    return false;
  }

  private updatePlayer(dt: number): void {
    const p = this.p;
    const inp = this.input;
    const h = this.hero;
    if (this.testAim) this.aim.set(this.testAim.x, 0, this.testAim.z);
    else this.stage.groundAt(inp.mouseX, inp.mouseY, this.aim);
    p.iframes = Math.max(0, p.iframes - dt);
    p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    p.atkCd = Math.max(0, p.atkCd - dt);
    p.comboT = Math.max(0, p.comboT - dt);
    if (p.comboT <= 0) p.combo = 0;
    p.swingT += dt;
    p.lit = this.isLit(p.x, p.z);
    p.snare = Math.max(0, p.snare - dt);
    if (p.snare > 0 && Math.random() < dt * 25) this.fx.burst(p.x, 0.2, p.z, 0x70f0d8, 1, 1, 1.2, 2.5, 2);

    let mx = 0;
    let mz = 0;
    if (inp.isDown('w') || inp.isDown('arrowup')) mz -= 1;
    if (inp.isDown('s') || inp.isDown('arrowdown')) mz += 1;
    if (inp.isDown('a') || inp.isDown('arrowleft')) mx -= 1;
    if (inp.isDown('d') || inp.isDown('arrowright')) mx += 1;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) {
      mx /= ml;
      mz /= ml;
    }
    const aimA = Math.atan2(this.aim.x - p.x, this.aim.z - p.z);

    let rootY = 0;
    h.body.rotation.x = 0;
    if (p.leap) {
      const L = p.leap;
      L.t += dt;
      const k = Math.min(1, L.t / L.dur);
      p.x = L.sx + (L.tx - L.sx) * k;
      p.z = L.sz + (L.tz - L.sz) * k;
      rootY = Math.sin(k * Math.PI) * 2.8;
      h.legL.rotation.x = -1.2;
      h.legR.rotation.x = -0.6;
      h.armR.rotation.x = -2.6 + k * 2.4;
      if (k >= 1) {
        p.leap = null;
        this.strengthLand();
      }
    } else if (p.dash) {
      const D = p.dash;
      D.t += dt;
      const sp = 38;
      const [nx, nz] = this.moveCircle(p.x, p.z, D.dx * sp * dt, D.dz * sp * dt, HERO_R);
      p.x = nx;
      p.z = nz;
      D.ghost -= dt;
      if (D.ghost <= 0) {
        D.ghost = 0.03;
        this.fx.ghost(h.root, 0xb080ff);
      }
      for (const e of this.enemies) {
        if (e.state === 'dead' || D.hit.has(e)) continue;
        if (Math.hypot(e.x - p.x, e.z - p.z) < e.r + 1.2) {
          D.hit.add(e);
          if (e.hp < e.max * 0.3) {
            this.damageEnemy(e, e.hp + 1, D.dx, D.dz, 0xb080ff, 'REAPED');
          } else this.damageEnemy(e, 30, D.dx, D.dz, 0xb080ff);
        }
      }
      const b = this.boss;
      if (b && this.bossTargetable() && !D.hit.has(b) && Math.hypot(b.x - p.x, b.z - p.z) < 2.6) {
        D.hit.add(b);
        this.damageBoss(30, 0xb080ff);
      }
      if (D.t >= D.dur) p.dash = null;
    } else if (p.dodgeT > 0) {
      p.dodgeT -= dt;
      const [nx, nz] = this.moveCircle(p.x, p.z, p.dx * 13 * dt, p.dz * 13 * dt, HERO_R);
      p.x = nx;
      p.z = nz;
      const k = 1 - p.dodgeT / 0.3;
      h.body.rotation.x = k * Math.PI * 2;
      rootY = -Math.sin(k * Math.PI) * 0.35;
      h.root.rotation.y = Math.atan2(p.dx, p.dz);
      if (Math.random() < 0.5) this.fx.burst(p.x, 0.1, p.z, 0x8a7a6a, 1, 1, 0.5, 0.6);
    } else {
      // Walk.
      const attacking = p.swingT < 0.22;
      const snareK = p.snare > 0 ? CURSE.snareSpeed : 1;
      const sp = SPEED * (attacking ? 0.45 : 1) * snareK;
      const [nx, nz] = this.moveCircle(p.x, p.z, mx * sp * dt, mz * sp * dt, HERO_R);
      p.moveAmt += ((ml > 0 ? 1 : 0) - p.moveAmt) * Math.min(1, dt * 12);
      p.walkPhase += dt * 11 * p.moveAmt * snareK;
      p.x = nx;
      p.z = nz;
      p.face = aimA;
      // Dodge.
      if ((inp.wasPressed(' ') || inp.wasPressed('shift')) && p.dodgeCd <= 0) {
        p.dx = ml > 0 ? mx : Math.sin(aimA);
        p.dz = ml > 0 ? mz : Math.cos(aimA);
        p.dodgeT = 0.3;
        p.dodgeCd = 0.75;
        p.swingT = 1;
      }
      // Sword.
      if ((inp.mouseDown || inp.wasClicked()) && p.atkCd <= 0) this.swing(aimA);
    }

    h.root.position.set(p.x, rootY, p.z);
    if (p.dodgeT <= 0) h.root.rotation.y = p.face;
    if (p.dodgeT <= 0 && !p.leap) {
      animateWalk(h, p.walkPhase, p.moveAmt, this.time);
      // Swing pose over the walk.
      const s = p.swingT;
      if (s < 0.3) {
        const k = Math.min(1, s / 0.12);
        const heavy = !!h.root.userData.heavy;
        if (heavy) {
          h.armR.rotation.x = -2.9 + k * 2.6;
          h.foreR.rotation.x = -0.2;
          h.torso.rotation.x = k * 0.3;
          h.torso.rotation.y = 0;
        } else {
          const dir = p.swingMirror ? -1 : 1;
          h.armR.rotation.x = -1.3;
          h.foreR.rotation.x = -0.5;
          h.armR.rotation.z = 0;
          h.torso.rotation.y = dir * (0.9 - k * 1.8);
          h.torso.rotation.x = 0.1;
        }
      } else {
        h.torso.rotation.y *= 0.8;
        h.torso.rotation.x *= 0.8;
        h.foreR.rotation.x = -0.3;
      }
      this.poseTorch(dt);
    }
    // Brazier lighting by torch.
    for (const b of this.level.braziers) {
      if (!b.lit && Math.hypot(b.x - p.x, b.z - p.z) < 2.0) {
        this.level.lightBrazier(b);
        this.fx.burst(b.x, 1.4, b.z, 0xff8a3a, 30, 3, 4, 3);
        this.fx.light(b.x, 2, b.z, 0xff8a3a, 40, 0.6, 14);
        this.hud.message('Brazier lit · you are safer in its light', 1.6);
      }
    }
    // Pickups.
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      if (Math.hypot(d.x - p.x, d.z - p.z) < 1.1 && p.hp < MAX_HP) {
        p.hp = Math.min(MAX_HP, p.hp + 2);
        this.fx.burst(d.x, 0.8, d.z, 0xff4a4a, 20, 2, 3, 3);
        this.floater(d.x, 1.5, d.z, '+1 ♥', '#ff7a7a');
        d.g.removeFromParent();
        this.drops.splice(i, 1);
      }
    }
    // Chests open when you reach them.
    for (const c of this.chests) if (!c.open && Math.hypot(c.x - p.x, c.z - p.z) < 1.5) this.openChest(c);
    // Boss body pushes the hero out.
    const b = this.boss;
    if (b && (b.state !== 'dormant' && b.state !== 'dying')) {
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < 2.0 && d > 1e-3) {
        const [nx, nz] = this.moveCircle(p.x, p.z, ((p.x - b.x) / d) * (2.0 - d), ((p.z - b.z) / d) * (2.0 - d), HERO_R);
        p.x = nx;
        p.z = nz;
      }
    }
    if (b && b.state === 'dormant' && Math.hypot(p.x - this.crypt.hall.x, p.z - this.crypt.hall.z) < HALL_WAKE) this.wakeBoss();
  }

  private swing(aimA: number): void {
    const p = this.p;
    const h = this.hero;
    const heavy = p.combo === 2;
    const range = heavy ? 2.8 : 2.3;
    const arc = heavy ? 2.9 : 2.2;
    const dmg = heavy ? 20 : 12;
    p.atkCd = heavy ? 0.45 : 0.28;
    p.swingT = 0;
    p.swingMirror = p.combo === 1;
    h.root.userData.heavy = heavy;
    p.combo = (p.combo + 1) % 3;
    p.comboT = 0.9;
    // Small lunge.
    const [nx, nz] = this.moveCircle(p.x, p.z, Math.sin(aimA) * 0.25, Math.cos(aimA) * 0.25, HERO_R);
    p.x = nx;
    p.z = nz;
    this.fx.slash(p.x, 1.0, p.z, aimA, range, arc / 2, heavy ? 0xffd090 : 0xdde6ff, p.swingMirror, heavy ? 1.1 : 0.8);
    let hit = false;
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d > range + e.r) continue;
      const a = Math.atan2(e.x - p.x, e.z - p.z);
      if (Math.abs(angleDiff(a, aimA)) > arc / 2 && d > e.r + 0.5) continue;
      this.damageEnemy(e, dmg, Math.sin(aimA), Math.cos(aimA), heavy ? 0xffd090 : 0xffffff, undefined, heavy);
      hit = true;
    }
    const b = this.boss;
    if (b && this.bossTargetable()) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      const a = Math.atan2(b.x - p.x, b.z - p.z);
      if (d < range + 1.7 && Math.abs(angleDiff(a, aimA)) < arc / 2 + 0.3) {
        this.damageBoss(dmg, 0xffffff);
        hit = true;
      }
    }
    for (const br of this.level.breakables) {
      if (!br.alive) continue;
      const d = Math.hypot(br.x - p.x, br.z - p.z);
      const a = Math.atan2(br.x - p.x, br.z - p.z);
      if (d < range + br.r && Math.abs(angleDiff(a, aimA)) < arc / 2) this.breakProp(br);
    }
    if (hit) {
      this.hitStop = heavy ? 0.07 : 0.045;
      this.stage.addShake(heavy ? 0.35 : 0.18);
    }
  }

  private breakProp(br: Level['breakables'][number]): void {
    br.alive = false;
    br.obj.removeFromParent();
    this.fx.burst(br.x, 0.5, br.z, 0x8a5a30, 26, 4, 3, 0.8);
    this.fx.burst(br.x, 0.5, br.z, 0xffc080, 6, 3, 3, 1.5);
    if (Math.random() < 0.3) this.dropHeart(br.x, br.z);
  }

  private dropHeart(x: number, z: number): void {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshBasicMaterial({ color: hdr(0xff2a2a, 3) }));
    m.position.y = 0.6;
    g.add(m, glowSprite(0xff2a2a, 1.2, 1.4));
    (g.children[1] as THREE.Sprite).position.y = 0.6;
    const fl = new THREE.Mesh(floorPlane, additive(hdr(0xff2a2a, 0.8), TEX.glow, 0.7));
    fl.scale.set(1.6, 1, 1.6);
    fl.position.y = 0.03;
    g.add(fl);
    g.position.set(x, 0, z);
    this.stage.scene.add(g);
    this.drops.push({ x, z, g, t: Math.random() * 6 });
  }

  private updateDrops(dt: number): void {
    for (const d of this.drops) {
      d.t += dt;
      d.g.children[0].position.y = 0.6 + Math.sin(d.t * 3) * 0.12;
      d.g.children[0].rotation.y += dt * 2;
      d.g.children[1].position.y = d.g.children[0].position.y;
    }
  }

  /** `hazard` marks damage from the floor itself (spikes, fire, storm), which never snares. */
  hurtPlayer(n: number, fx: number, fz: number, hazard = false): void {
    const p = this.p;
    if (this.state !== 'play' || this.safe) return;
    if (p.iframes > 0 || p.dodgeT > 0 || p.leap || p.dash) return;
    const dark = !p.lit;
    const dmg = dark ? n * 2 : n;
    p.hp -= dmg;
    p.iframes = 0.9;
    this.stage.addShake(0.5);
    this.stage.post.grade.uniforms.flash.value = 0.03;
    const d = Math.hypot(p.x - fx, p.z - fz) || 1;
    const [nx, nz] = this.moveCircle(p.x, p.z, ((p.x - fx) / d) * 0.6, ((p.z - fz) / d) * 0.6, HERO_R);
    p.x = nx;
    p.z = nz;
    setFlash(this.hero, 1, 0xff2020);
    setTimeout(() => setFlash(this.hero, 0), 90);
    this.fx.burst(p.x, 1.1, p.z, 0xff2a2a, 16, 3, 2, 2);
    this.floater(p.x, 2.2, p.z, dark ? `-${dmg / 2} ♥ darkness` : `-${dmg / 2} ♥`, '#ff5a5a', dark);
    if (!hazard && this.cursed('hanged')) {
      p.snare = CURSE.snareTime;
      this.floater(p.x, 2.8, p.z, 'snared', '#70f0d8');
    }
    if (p.hp <= 0) this.die();
  }

  // ---------------------------------------------------------------- cards

  private updateCards(dt: number): void {
    for (const id of this.bag) this.cds[id] = Math.max(0, (this.cds[id] ?? 0) - dt);
    for (let i = 0; i < SLOTS; i++) {
      if (!this.input.wasPressed(SLOT_KEYS[i].toLowerCase())) continue;
      const id = this.active[i];
      if (!id) this.hud.message('No card in that slot', 1.4);
      else if (!this.cds[id] && !this.p.leap && !this.p.dash) {
        this.cast(id);
        this.cds[id] = CARDS[id].cd;
      }
    }
  }

  private cast(id: CardId): void {
    const p = this.p;
    const aimA = Math.atan2(this.aim.x - p.x, this.aim.z - p.z);
    const ax = Math.sin(aimA);
    const az = Math.cos(aimA);
    const clampTarget = (max: number): [number, number] => {
      let tx = this.aim.x;
      let tz = this.aim.z;
      const d = Math.hypot(tx - p.x, tz - p.z);
      if (d > max) {
        tx = p.x + ((tx - p.x) / d) * max;
        tz = p.z + ((tz - p.z) / d) * max;
      }
      if (!this.crypt.isOpen(tx, tz)) {
        // Walk back toward the hero until on floor.
        for (let k = 1; k <= 20; k++) {
          const t = 1 - k / 20;
          const x = p.x + (tx - p.x) * t;
          const z = p.z + (tz - p.z) * t;
          if (this.crypt.circleOpen(x, z, HERO_R)) return [x, z];
        }
        return [p.x, p.z];
      }
      return [tx, tz];
    };
    const col = CARDS[id].hex;
    this.fx.burst(p.x, 1.5, p.z, col, 14, 2, 2, 2.5);
    switch (id) {
      case 'tower': {
        const [tx, tz] = clampTarget(12);
        this.strikes.push({ x: tx, z: tz, r: 3.2, delay: 0.45, ring: this.fx.ring(tx, tz, 3.2, 0x9fc0ff), kind: 'tower', orb: null });
        break;
      }
      case 'star': {
        const targets = this.enemies.filter((e) => e.state !== 'dead').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
        for (let k = 0; k < 5; k++) {
          const a = aimA + (k - 2) * 0.45;
          const orb = new Orb(this.stage.scene, 0xffe08a, 0.1, 1.3, TEX.star);
          const t = targets.length ? targets[k % targets.length] : null;
          this.shots.push({ orb, x: p.x, z: p.z, vx: Math.sin(a) * 8, vz: Math.cos(a) * 8, life: 2.6, dmg: 16, hostile: false, r: 0.5, target: t, speed: 13 });
        }
        break;
      }
      case 'death': {
        p.dash = { dx: ax, dz: az, t: 0, dur: 0.24, hit: new Set(), ghost: 0 };
        p.iframes = Math.max(p.iframes, 0.3);
        this.fx.slash(p.x, 1, p.z, aimA, 2.5, 1.2, 0xb080ff, false, 1.2);
        break;
      }
      case 'sun': {
        this.fx.shock(p.x, p.z, 6, 0xffb040, 0.5);
        this.fx.shock(p.x, p.z, 4, 0xffe0a0, 0.35);
        this.fx.light(p.x, 2.5, p.z, 0xffc060, 120, 0.7, 20);
        this.fx.burst(p.x, 1, p.z, 0xffc060, 80, 8, 3, 3);
        this.stage.post.grade.uniforms.flash.value = 0.25;
        this.stage.addShake(0.4);
        for (const e of this.enemies) {
          if (e.state === 'dead') continue;
          const d = Math.hypot(e.x - p.x, e.z - p.z);
          if (d < 5.8 + e.r) {
            e.burn = 4;
            this.damageEnemy(e, 28, (e.x - p.x) / (d || 1), (e.z - p.z) / (d || 1), 0xffb040, undefined, true, 7);
          }
        }
        const b = this.boss;
        if (b && this.bossTargetable() && Math.hypot(b.x - p.x, b.z - p.z) < 7.5) this.damageBoss(28, 0xffb040);
        for (const br of this.level.braziers) if (!br.lit && Math.hypot(br.x - p.x, br.z - p.z) < 8) this.level.lightBrazier(br);
        for (const br of this.level.breakables) if (br.alive && Math.hypot(br.x - p.x, br.z - p.z) < 5.8) this.breakProp(br);
        break;
      }
      case 'moon': {
        const mat = additive(hdr(0x9ad0ff, 2.4), TEX.glow);
        const mesh = new THREE.Mesh(arcGeometry(1.0, 2.2, 1.15), mat);
        mesh.position.set(p.x, 0.9, p.z);
        mesh.rotation.y = aimA;
        const hitSet = new Set<Enemy | Boss>();
        let x = p.x;
        let z = p.z;
        this.fx.add(mesh, 1.0, (k, dt) => {
          x += ax * 15 * dt;
          z += az * 15 * dt;
          mesh.position.set(x, 0.9, z);
          mat.opacity = Math.min(1, k * 3);
          if (Math.random() < 0.7) this.fx.burst(x + ax * 1.5, 0.6, z + az * 1.5, 0x9ad0ff, 1, 1, 1, 2.5, 0);
          for (const e of this.enemies) {
            if (e.state === 'dead' || hitSet.has(e)) continue;
            if (Math.hypot(e.x - (x + ax * 1.6), e.z - (z + az * 1.6)) < 2.0 + e.r) {
              hitSet.add(e);
              e.slow = 3;
              this.damageEnemy(e, 24, ax, az, 0x9ad0ff);
            }
          }
          const b = this.boss;
          if (b && this.bossTargetable() && !hitSet.has(b) && Math.hypot(b.x - x, b.z - z) < 3) {
            hitSet.add(b);
            this.damageBoss(24, 0x9ad0ff);
          }
        });
        this.fx.light(p.x, 1.5, p.z, 0x9ad0ff, 30, 0.4, 10);
        break;
      }
      case 'strength': {
        const [tx, tz] = clampTarget(8.5);
        p.leap = { sx: p.x, sz: p.z, tx, tz, t: 0, dur: 0.5 };
        const r = this.fx.ring(tx, tz, 3.6, 0xff9a60, 0.5);
        setTimeout(() => this.fx.endRing(r), 500);
        break;
      }
      case 'hanged': {
        this.fx.shock(p.x, p.z, 7, 0x70f0d8, 0.5);
        this.fx.light(p.x, 2, p.z, 0x70f0d8, 50, 0.6, 14);
        for (const e of this.enemies) {
          if (e.state === 'dead') continue;
          if (Math.hypot(e.x - p.x, e.z - p.z) < 7) {
            e.suspend = 3;
            if (e.ring) {
              this.fx.endRing(e.ring);
              e.ring = null;
            }
            e.state = 'recover';
            e.t = 0;
            if (!e.rope) {
              e.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 6, 4), additive(hdr(0x70f0d8, 2), null, 0.8));
              e.rope.position.y = e.rig.height + 3;
              e.rig.root.add(e.rope);
            }
            this.fx.burst(e.x, 1, e.z, 0x70f0d8, 12, 1.5, 2, 2.5, 0);
          }
        }
        const b = this.boss;
        if (b && this.bossTargetable() && Math.hypot(b.x - p.x, b.z - p.z) < 9) {
          b.exposed = 3;
          this.floater(b.x, 5.5, b.z, 'EXPOSED', '#70f0d8', true);
        }
        break;
      }
      case 'wheel': {
        p.wheel = 5;
        this.fx.shock(p.x, p.z, 2.6, 0xf2b134, 0.4);
        break;
      }
    }
  }

  private makeWheel(): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: hdr(0xf2b134, 2.5) });
    for (let k = 0; k < 3; k++) {
      const arm = new THREE.Group();
      arm.rotation.y = (k / 3) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), mat);
      blade.scale.set(0.12, 0.05, 0.6);
      blade.position.set(2.4, 0, 0);
      blade.rotation.y = 0.5;
      arm.add(blade);
      const gs = glowSprite(0xf2b134, 0.8, 1.6);
      gs.position.copy(blade.position);
      arm.add(gs);
      g.add(arm);
    }
    g.visible = false;
    return g;
  }

  private updateWheel(dt: number): void {
    const p = this.p;
    const g = this.wheelBlades;
    g.visible = p.wheel > 0;
    if (p.wheel <= 0) return;
    p.wheel -= dt;
    p.wheelAngle += dt * 7;
    g.position.set(p.x, 1.0, p.z);
    g.rotation.y = p.wheelAngle;
    g.children.forEach((arm) => ((arm.children[0] as THREE.Mesh).rotation.x += dt * 20));
    for (let k = 0; k < 3; k++) {
      const a = p.wheelAngle + (k / 3) * Math.PI * 2;
      // Arm rotation about y maps local +x to (cos a, -sin a).
      const bx = p.x + Math.cos(a) * 2.4;
      const bz = p.z - Math.sin(a) * 2.4;
      if (Math.random() < 0.4) this.fx.burst(bx, 1, bz, 0xf2b134, 1, 0.5, 0.5, 2, 0);
      for (const e of this.enemies) {
        if (e.state === 'dead' || this.time < e.wheelHit) continue;
        if (Math.hypot(e.x - bx, e.z - bz) < e.r + 0.7) {
          e.wheelHit = this.time + 0.3;
          this.damageEnemy(e, 9, Math.cos(a + Math.PI / 2), -Math.sin(a + Math.PI / 2), 0xf2b134);
        }
      }
      const b = this.boss;
      if (b && this.bossTargetable() && this.time >= b.wheelHit && Math.hypot(b.x - bx, b.z - bz) < 2.2) {
        b.wheelHit = this.time + 0.3;
        this.damageBoss(9, 0xf2b134);
      }
    }
  }

  private strengthLand(): void {
    const p = this.p;
    this.fx.shock(p.x, p.z, 4, 0xff9a60, 0.45);
    this.fx.shock(p.x, p.z, 2.5, 0xffd0a0, 0.3);
    this.fx.scorch(p.x, p.z, 2.4);
    this.fx.burst(p.x, 0.2, p.z, 0xc0a080, 60, 7, 3, 0.9);
    this.fx.burst(p.x, 0.2, p.z, 0xff9a60, 30, 6, 4, 2.5);
    this.fx.light(p.x, 1.5, p.z, 0xff9a60, 50, 0.4, 12);
    this.stage.addShake(0.8);
    this.hitStop = 0.08;
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < 3.8 + e.r) {
        e.stun = 1.3;
        this.damageEnemy(e, 38, (e.x - p.x) / (d || 1), (e.z - p.z) / (d || 1), 0xff9a60, undefined, true, 9);
      }
    }
    const b = this.boss;
    if (b && this.bossTargetable() && Math.hypot(b.x - p.x, b.z - p.z) < 5.5) this.damageBoss(38, 0xff9a60);
    for (const br of this.level.breakables) if (br.alive && Math.hypot(br.x - p.x, br.z - p.z) < 3.8) this.breakProp(br);
  }

  // ---------------------------------------------------------------- enemies

  private damageEnemy(e: Enemy, dmg: number, kx: number, kz: number, color: number, label?: string, heavy = false, knock = 4): void {
    if (e.state === 'dead') return;
    if (e.suspend > 0) dmg = Math.round(dmg * 1.5);
    e.hp -= dmg;
    e.flash = 0.12;
    e.aggro = true;
    this.alertRoom(e);
    const poise = e.elite ? 0.05 : e.kind === 'brute' ? 0.2 : 1;
    e.vx += kx * knock * poise;
    e.vz += kz * knock * poise;
    if (heavy && e.kind !== 'brute' && e.state === 'windup') {
      e.state = 'recover';
      e.t = 0;
      if (e.ring) {
        this.fx.endRing(e.ring);
        e.ring = null;
      }
    }
    const c = '#' + new THREE.Color(color).getHexString();
    this.floater(e.x, e.rig.height + 0.4, e.z, label ?? String(Math.round(dmg)), label ? c : color === 0xffffff ? '#f3ead8' : c, heavy || !!label);
    this.fx.burst(e.x, 1.0, e.z, e.kind === 'skeleton' || e.kind === 'brute' ? 0xd8ccb0 : 0x8a1a10, 8, 3, 2, e.kind === 'skeleton' || e.kind === 'brute' ? 0.9 : 1.2);
    this.fx.burst(e.x, 1.0, e.z, color, 5, 3, 2, 2.5);
    if (e.hp <= 0) this.killEnemy(e);
  }

  private killEnemy(e: Enemy, forGood = false): void {
    e.state = 'dead';
    e.dead = 0;
    e.body.hpBar.visible = false;
    const willRise = !forGood && !e.revived && this.cursed('death');
    e.reviveT = willRise ? CURSE.reviveDelay : 0;
    if (!willRise) this.kills++;
    if (e.ring) {
      this.fx.endRing(e.ring);
      e.ring = null;
    }
    if (e.rope) {
      e.rope.removeFromParent();
      e.rope = null;
    }
    const bony = e.kind === 'skeleton' || e.kind === 'brute';
    this.fx.burst(e.x, 0.8, e.z, bony ? 0xd8ccb0 : 0x6a1a10, 30, 4, 3, 0.9);
    this.fx.burst(e.x, 1.2, e.z, bony ? 0x9ac0ff : 0xff6a2a, 10, 2, 3, 2.5, 2);
    if (willRise) {
      e.ring = this.fx.ring(e.x, e.z, e.r + 0.7, 0xb080ff);
      return;
    }
    if (e.elite && e.carries) this.eliteFalls(e, e.carries);
    else if (!e.hunter && Math.random() < 0.12) this.dropHeart(e.x, e.z);
  }

  /** The dungeon loses the card at once. Yours when you pick it up. */
  private eliteFalls(e: Enemy, id: CardId): void {
    if (e.marker) this.freeCardProp(e.marker);
    e.marker = null;
    e.carries = null;
    this.dungeon = this.dungeon.filter((c) => c !== id);
    this.fx.shock(e.x, e.z, 4, CARDS[id].hex, 0.6);
    this.dropCard(id, e.x, e.z);
    this.dropHeart(e.x + 0.6, e.z);
    this.dungeonChanged();
    this.hud.announce(`The dungeon loses ${CARDS[id].name}`, 'Take it, and get it out');
  }

  /** Death (dungeon): a fallen enemy stands up once, at 30% health. */
  private reviveEnemy(e: Enemy): void {
    e.revived = true;
    e.reviveT = 0;
    this.setBig(e, this.cursed('strength'));
    e.hp = Math.max(1, Math.round(e.max * CURSE.reviveHp));
    e.state = 'chase';
    e.t = 0;
    e.cd = 0.8;
    e.burn = e.slow = e.stun = e.suspend = 0;
    e.vx = e.vz = 0;
    e.rig.root.rotation.x = 0;
    e.rig.shadow.visible = true;
    if (e.ring) this.fx.endRing(e.ring);
    e.ring = null;
    this.fx.shock(e.x, e.z, 1.6, 0xb080ff);
    this.fx.burst(e.x, 0.6, e.z, 0xb080ff, 24, 2, 4, 2.5, 2);
    this.floater(e.x, e.rig.height + 0.5, e.z, 'RISES', '#c9a0ff');
  }

  /** Wheel of Fortune (dungeon): speed multiplier, 1 outside a burst. */
  private hasteK(h: Haste, x: number, z: number, dt: number): number {
    if (!this.cursed('wheel')) return 1;
    if (h.t > 0) {
      h.t -= dt;
      if (Math.random() < dt * 30) this.fx.burst(x, 0.5, z, 0xf2b134, 1, 0.6, 1, 3, 1);
      return CURSE.burstSpeed;
    }
    h.next -= dt;
    if (h.next <= 0) {
      h.t = CURSE.burstTime;
      h.next = rand(CURSE.burstEvery);
      this.fx.shock(x, z, 1.3, 0xf2b134, 0.35);
    }
    return 1;
  }

  /** The Sun (dungeon): drop a fire patch each time the walker has covered enough ground. */
  private leaveTrail(t: Trail, x: number, z: number, r: number): void {
    if (!this.cursed('sun') || this.fires.length >= CURSE.maxFires || Math.hypot(x - t.x, z - t.z) < CURSE.trailGap) return;
    t.x = x;
    t.z = z;
    const g = new THREE.Group();
    const glow = additive(hdr(0xff5a1a, 1.3), TEX.glow, 0.9);
    const disc = new THREE.Mesh(floorPlane, glow);
    disc.scale.set(r * 3, 1, r * 3);
    disc.position.y = 0.035;
    const flame = glowSprite(0xff8a3a, 1.6, r * 1.6, TEX.flame);
    flame.center.set(0.5, 0.1);
    g.add(disc, flame);
    g.position.set(x, 0, z);
    this.stage.scene.add(g);
    this.fires.push({ x, z, r, age: 0, g, glow, flame });
  }

  private removeFire(f: Fire): void {
    f.g.removeFromParent();
    f.glow.dispose();
    f.flame.material.dispose();
  }

  private updateFires(dt: number): void {
    const p = this.p;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.age += dt;
      const k = Math.min(1, f.age / CURSE.trailArm, (CURSE.trailLife - f.age) / 0.5);
      if (k <= 0) {
        this.removeFire(f);
        this.fires.splice(i, 1);
        continue;
      }
      f.glow.opacity = 0.9 * k;
      const h = f.r * 1.6 * k;
      f.flame.scale.set(h * 0.7, h * (1 + Math.sin(this.time * 15 + f.x * 7) * 0.15), 1);
      if (f.age > CURSE.trailArm && k > 0.5 && Math.hypot(p.x - f.x, p.z - f.z) < f.r + HERO_R * 0.5) this.hurtPlayer(1, f.x, f.z, true);
    }
  }

  /** The Tower (dungeon): ringed lightning on and around the hero. Waits while the Devil rises. */
  private updateStorm(dt: number): void {
    if (!this.cursed('tower') || this.safe) return;
    if (this.boss?.state === 'rising') return;
    this.stormT -= dt;
    if (this.stormT > 0) return;
    this.stormT = rand(CURSE.stormEvery);
    const p = this.p;
    for (let k = 0; k < 2; k++) {
      // The first bolt aims at the hero, the second lands somewhere near.
      const a = Math.random() * Math.PI * 2;
      const d = k === 0 ? Math.random() * 0.8 : 3 + Math.random() * 4;
      const x = p.x + Math.cos(a) * d;
      const z = p.z + Math.sin(a) * d;
      if (!this.crypt.isOpen(x, z)) continue;
      this.strikes.push({ x, z, r: CURSE.stormR, delay: CURSE.stormDelay + k * 0.25, ring: this.fx.ring(x, z, CURSE.stormR, 0xc060ff), kind: 'storm', orb: null });
    }
  }

  private wake(e: Enemy): void {
    e.aggro = true;
    if (e.state === 'idle') e.state = 'chase';
  }

  private alertRoom(src: Enemy): void {
    for (const e of this.enemies) {
      if (e.aggro || e.state === 'dead') continue;
      if ((src.room >= 0 && e.room === src.room) || Math.hypot(e.x - src.x, e.z - src.z) < 7) {
        this.wake(e);
      }
    }
  }

  private updateFlow(): void {
    const c = this.crypt;
    const cell = c.cellIndex(this.p.x, this.p.z);
    if (cell === this.flowCell || !c.walk[cell]) return;
    this.flowCell = cell;
    c.bfs(cell, this.flow);
  }

  /** Direction toward the hero: straight if in sight, else down the flow field. */
  private pathDir(e: Enemy): [number, number] {
    const p = this.p;
    const c = this.crypt;
    const d = Math.hypot(p.x - e.x, p.z - e.z);
    if (d < 9 && c.lineOfSight(e.x, e.z, p.x, p.z)) return [(p.x - e.x) / (d || 1), (p.z - e.z) / (d || 1)];
    const i = c.cellIndex(e.x, e.z);
    let best = this.flow[i] < 0 ? 1e9 : this.flow[i];
    let bi = -1;
    const cx = i % c.cols;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const j = i + dy * c.cols + dx;
      if (cx + dx < 0 || cx + dx >= c.cols) continue;
      if (!c.walk[j] || this.flow[j] < 0) continue;
      if (dx && dy && (!c.walk[i + dx] || !c.walk[i + dy * c.cols])) continue;
      if (this.flow[j] < best) {
        best = this.flow[j];
        bi = j;
      }
    }
    if (bi < 0) return [(p.x - e.x) / (d || 1), (p.z - e.z) / (d || 1)];
    const t = c.cellCenter(bi);
    const dd = Math.hypot(t.x - e.x, t.z - e.z) || 1;
    return [(t.x - e.x) / dd, (t.z - e.z) / dd];
  }

  private updateEnemies(dt: number): void {
    if (dt <= 0) {
      for (const e of this.enemies) this.poseEnemy(e, 0);
      return;
    }
    this.updateFlow();
    const p = this.p;
    const c = this.crypt;
    for (const e of this.enemies) {
      e.flash = Math.max(0, e.flash - dt);
      setFlash(e.rig, e.flash > 0 ? e.flash / 0.12 : e.burn > 0 && Math.sin(this.time * 20) > 0.6 ? 0.3 : 0, e.flash > 0 ? 0xffffff : 0xff6a10);
      if (e.state === 'dead') {
        e.dead += dt;
        if (e.reviveT > 0) {
          e.reviveT -= dt;
          if (e.reviveT <= 0) this.reviveEnemy(e);
        }
        this.poseEnemy(e, dt);
        continue;
      }
      // Status.
      if (e.burn > 0) {
        e.burn -= dt;
        if (Math.random() < dt * 10) this.fx.burst(e.x, 1, e.z, 0xff7a20, 1, 0.5, 2, 2.5, -1);
        e.hp -= 5 * dt;
        if (e.hp <= 0) {
          this.killEnemy(e);
          continue;
        }
      }
      if (this.cursed('star') && e.hp < e.max) {
        e.hp = Math.min(e.max, e.hp + e.max * CURSE.healPerSec * dt);
        if (Math.random() < dt * 5) this.fx.burst(e.x, e.rig.height * 0.7, e.z, 0xffe08a, 1, 0.6, 1.5, 3, -1);
      }
      e.slow = Math.max(0, e.slow - dt);
      e.stun = Math.max(0, e.stun - dt);
      if (e.suspend > 0) {
        e.suspend -= dt;
        if (e.suspend <= 0 && e.rope) {
          e.rope.removeFromParent();
          e.rope = null;
        }
      }
      // Knockback.
      if (Math.abs(e.vx) + Math.abs(e.vz) > 0.01) {
        const [nx, nz] = this.moveCircle(e.x, e.z, e.vx * dt, e.vz * dt, e.r);
        e.x = nx;
        e.z = nz;
        const k = Math.exp(-dt * 9);
        e.vx *= k;
        e.vz *= k;
      }
      const dist = Math.hypot(p.x - e.x, p.z - e.z);
      const toP = Math.atan2(p.x - e.x, p.z - e.z);
      if (!e.aggro && (dist < 4 || (dist < 11 && c.lineOfSight(e.x, e.z, p.x, p.z)))) {
        e.aggro = true;
        e.state = 'chase';
        this.alertRoom(e);
      }
      const frozen = e.stun > 0 || e.suspend > 0;
      if (!frozen) this.think(e, dt, dist, toP);
      // Separation.
      for (const o of this.enemies) {
        if (o === e || o.state === 'dead') continue;
        const dx = e.x - o.x;
        const dz = e.z - o.z;
        const d = Math.hypot(dx, dz);
        const min = e.r + o.r;
        if (d < min && d > 1e-3) {
          const push = (min - d) * 0.5;
          const [nx, nz] = this.moveCircle(e.x, e.z, (dx / d) * push, (dz / d) * push, e.r);
          e.x = nx;
          e.z = nz;
        }
      }
      if (dist < e.r + HERO_R && dist > 1e-3) {
        const push = e.r + HERO_R - dist;
        const [nx, nz] = this.moveCircle(e.x, e.z, (-(p.x - e.x) / dist) * push, (-(p.z - e.z) / dist) * push, e.r);
        e.x = nx;
        e.z = nz;
      }
      if (e.aggro) this.leaveTrail(e.trail, e.x, e.z, 0.6);
      this.poseEnemy(e, dt);
    }
    // Clear out long-dead bodies.
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state === 'dead' && e.reviveT <= 0 && e.dead > 3) {
        this.removeEnemy(e);
        this.enemies.splice(i, 1);
      }
    }
  }

  private think(e: Enemy, dt: number, dist: number, toP: number): void {
    const slowK = e.slow > 0 ? 0.45 : 1;
    e.t += dt * slowK;
    e.cd -= dt * slowK;
    const turn = (target: number, rate: number) => {
      e.face += angleDiff(target, e.face) * Math.min(1, dt * rate);
    };
    const haste = e.aggro ? this.hasteK(e.haste, e.x, e.z, dt) : 1;
    const walk = (dx: number, dz: number, base: number) => {
      const sp = base * haste;
      const [nx, nz] = this.moveCircle(e.x, e.z, dx * sp * dt * slowK, dz * sp * dt * slowK, e.r);
      e.x = nx;
      e.z = nz;
      e.phase += dt * sp * 2.6 * slowK;
    };
    if (!e.aggro) {
      turn(e.face + Math.sin(this.time * 0.5 + e.phase) * 0.2, 1);
      return;
    }
    const p = this.p;
    switch (e.kind) {
      case 'skeleton':
      case 'brute': {
        const brute = e.kind === 'brute';
        const reach = brute ? 2.6 : 1.8;
        if (e.state === 'chase' || e.state === 'idle') {
          const [dx, dz] = this.pathDir(e);
          turn(Math.atan2(dx, dz), 8);
          if (dist > reach - 0.3) walk(dx, dz, e.speed);
          if (dist < reach && e.cd <= 0) {
            e.state = 'windup';
            e.t = 0;
            if (brute) {
              e.tx = e.x + Math.sin(e.face) * 1.6;
              e.tz = e.z + Math.cos(e.face) * 1.6;
              e.ring = this.fx.ring(e.tx, e.tz, 2.6, 0xff3a1a);
            }
          }
        } else if (e.state === 'windup') {
          if (!brute) turn(toP, 4);
          const wind = brute ? 1.0 : 0.5;
          if (e.ring) e.ring.mat.opacity = 0.3 + (e.t / wind) * 0.7;
          if (e.t >= wind) {
            e.state = 'attack';
            e.t = 0;
            if (brute) {
              if (e.ring) this.fx.endRing(e.ring);
              e.ring = null;
              this.fx.shock(e.tx, e.tz, 2.8, 0xff5a2a);
              this.fx.burst(e.tx, 0.2, e.tz, 0xa09080, 40, 6, 3, 0.8);
              this.fx.scorch(e.tx, e.tz, 1.6);
              this.stage.addShake(0.5);
              if (Math.hypot(p.x - e.tx, p.z - e.tz) < 2.8) this.hurtPlayer(2, e.tx, e.tz);
            } else {
              this.fx.slash(e.x, 1.0, e.z, e.face, 1.9, 0.9, 0xff6a4a, false, 0.6);
              if (dist < 2.1 && Math.abs(angleDiff(toP, e.face)) < 1.0) this.hurtPlayer(1, e.x, e.z);
            }
          }
        } else if (e.state === 'attack') {
          if (e.t > 0.15) {
            e.state = 'recover';
            e.t = 0;
          }
        } else if (e.state === 'recover') {
          if (e.t > (brute ? 1.1 : 0.6)) {
            e.state = 'chase';
            e.cd = brute ? 1.4 : 0.6 + Math.random() * 0.5;
          }
        }
        break;
      }
      case 'ghoul':
      case 'imp': {
        if (e.state === 'chase' || e.state === 'idle') {
          const [dx, dz] = this.pathDir(e);
          turn(Math.atan2(dx, dz), 10);
          walk(dx, dz, e.speed);
          if (dist < 5 && e.cd <= 0 && this.crypt.lineOfSight(e.x, e.z, p.x, p.z)) {
            e.state = 'windup';
            e.t = 0;
          }
        } else if (e.state === 'windup') {
          turn(toP, 10);
          if (e.t >= 0.4) {
            e.state = 'attack';
            e.t = 0;
            e.tx = Math.sin(e.face);
            e.tz = Math.cos(e.face);
          }
        } else if (e.state === 'attack') {
          const [nx, nz] = this.moveCircle(e.x, e.z, e.tx * 13 * dt, e.tz * 13 * dt, e.r);
          e.x = nx;
          e.z = nz;
          if (Math.hypot(p.x - e.x, p.z - e.z) < e.r + HERO_R + 0.3) {
            this.hurtPlayer(1, e.x, e.z);
            e.state = 'recover';
            e.t = 0;
          }
          if (e.t > 0.32) {
            e.state = 'recover';
            e.t = 0;
          }
        } else if (e.state === 'recover') {
          if (e.t > 0.8) {
            e.state = 'chase';
            e.cd = 1.2 + Math.random() * 0.8;
          }
        }
        break;
      }
      case 'cultist': {
        const sees = this.crypt.lineOfSight(e.x, e.z, p.x, p.z);
        if (e.state === 'chase' || e.state === 'idle') {
          turn(toP, 6);
          if (dist > 9 || !sees) {
            const [dx, dz] = this.pathDir(e);
            walk(dx, dz, e.speed);
          } else if (dist < 5.5) {
            walk(-Math.sin(toP), -Math.cos(toP), e.speed * 0.9);
          } else {
            const side = Math.sin(this.time * 0.7 + e.phase) > 0 ? 1 : -1;
            walk(Math.cos(toP) * side, -Math.sin(toP) * side, e.speed * 0.4);
          }
          if (sees && dist < 12 && e.cd <= 0) {
            e.state = 'windup';
            e.t = 0;
          }
        } else if (e.state === 'windup') {
          turn(toP, 6);
          if (e.t >= 0.75) {
            e.state = 'recover';
            e.t = 0;
            e.cd = 2.6 + Math.random();
            for (let k = -1; k <= 1; k++) {
              const a = e.face + k * 0.28;
              const orb = new Orb(this.stage.scene, 0xff6a1a, 0.15, 1.2);
              this.shots.push({ orb, x: e.x + Math.sin(a) * 0.6, z: e.z + Math.cos(a) * 0.6, vx: Math.sin(a) * 7.5, vz: Math.cos(a) * 7.5, life: 2.5, dmg: 1, hostile: true, r: 0.35, target: null, speed: 7.5 });
            }
            this.fx.light(e.x, 1.5, e.z, 0xff6a1a, 20, 0.3, 8);
          }
        } else if (e.state === 'recover') {
          if (e.t > 0.6) e.state = 'chase';
        }
        break;
      }
    }
  }

  private poseEnemy(e: Enemy, dt: number): void {
    const r = e.rig;
    r.root.position.set(e.x, 0, e.z);
    r.root.rotation.y = e.face;
    if (e.state === 'dead') {
      // Falls back; if the dungeon holds Death, gets up again at the end of the wait.
      const k = Math.min(1, e.dead / 0.35, e.reviveT > 0 ? e.reviveT / 0.35 : 1);
      r.root.rotation.x = -k * Math.PI * 0.5;
      r.root.position.y = Math.max(-1.2, -Math.max(0, e.dead - 1.6) * 0.8) + k * 0.15;
      r.shadow.visible = false;
      return;
    }
    const t = this.time;
    const moving = e.state === 'chase' && e.aggro ? 1 : 0;
    animateWalk(r, e.phase, moving, t + e.phase);
    r.torso.rotation.x = r.torso.userData.baseRX ?? 0;
    r.armR.rotation.z = 0;
    const w = e.state === 'windup' ? e.t : 0;
    switch (e.kind) {
      case 'skeleton':
        if (e.state === 'windup') {
          r.armR.rotation.x = -Math.min(1, w / 0.5) * 2.6;
          r.foreR.rotation.x = -0.4;
        } else if (e.state === 'attack') {
          r.armR.rotation.x = -0.2;
          r.foreR.rotation.x = -0.6;
        } else r.foreR.rotation.x = -0.5;
        break;
      case 'brute':
        if (e.state === 'windup') {
          const k = Math.min(1, w / 1.0);
          r.armR.rotation.x = -k * 3.0;
          r.armL.rotation.x = -k * 2.6;
          r.torso.rotation.x = -k * 0.25;
        } else if (e.state === 'attack' || (e.state === 'recover' && e.t < 0.4)) {
          r.armR.rotation.x = -0.5;
          r.armL.rotation.x = -0.4;
          r.torso.rotation.x = 0.35;
        }
        r.foreR.rotation.x = -0.3;
        break;
      case 'ghoul':
      case 'imp':
        if (e.state === 'windup') {
          r.body.position.y = r.body.userData.baseY - 0.2;
          r.armL.rotation.x = r.armR.rotation.x = 0.8;
        } else if (e.state === 'attack') {
          r.armL.rotation.x = r.armR.rotation.x = -1.8;
          r.body.position.y = r.body.userData.baseY + 0.2;
        } else {
          r.armL.rotation.x = -0.4 + Math.sin(e.phase) * 0.5;
          r.armR.rotation.x = -0.4 - Math.sin(e.phase) * 0.5;
        }
        break;
      case 'cultist': {
        r.body.position.y = r.body.userData.baseY + 0.12 + Math.sin(t * 2 + e.phase) * 0.08;
        r.legL.rotation.x = r.legR.rotation.x = 0;
        const k = e.state === 'windup' ? Math.min(1, w / 0.75) : 0;
        r.armL.rotation.x = r.armR.rotation.x = -0.9 - k * 1.5;
        r.armL.rotation.z = 0.3;
        r.armR.rotation.z = -0.3;
        r.foreL.rotation.x = r.foreR.rotation.x = -0.6;
        r.extra.orb.scale.setScalar(0.09 * (1 + k * 1.8) * (1 + Math.sin(t * 18) * 0.06));
        break;
      }
    }
    if (e.stun > 0) r.head.rotation.z = Math.sin(t * 12) * 0.3;
    else r.head.rotation.z = 0;
    if (e.suspend > 0) {
      r.root.position.y = 0.7 + Math.sin(t * 2 + e.phase) * 0.1;
      r.root.rotation.z = Math.sin(t * 1.3 + e.phase) * 0.15;
      r.shadow.position.y = -0.69;
    } else {
      r.root.rotation.z = 0;
      r.shadow.position.y = 0.015;
    }
    // Health bar.
    e.body.hpBar.visible = e.hp < e.max;
    e.body.hpBar.position.set(e.x, e.rig.height * (e.kind === 'imp' ? 0.8 : 1) + 0.45 + r.root.position.y, e.z);
    e.body.hpFill.scale.x = 0.96 * Math.max(0, e.hp / e.max);
    void dt;
    if (e.marker) {
      e.marker.position.set(e.x, 0, e.z);
      e.marker.children[1].position.y = e.rig.height + 1.25 + Math.sin(t * 2.5) * 0.12;
    }
  }

  // ---------------------------------------------------------------- projectiles, strikes, traps

  private updateShots(dt: number): void {
    const p = this.p;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      if (!s.hostile) {
        if (!s.target || s.target.state === 'dead') {
          s.target = this.enemies.filter((e) => e.state !== 'dead').sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0] ?? null;
        }
        const b = this.boss;
        let tx: number | null = null;
        let tz = 0;
        if (s.target) {
          tx = s.target.x;
          tz = s.target.z;
        } else if (b && this.bossTargetable()) {
          tx = b.x;
          tz = b.z;
        }
        if (tx !== null) {
          const d = Math.hypot(tx - s.x, tz - s.z) || 1;
          s.vx += ((tx - s.x) / d) * 40 * dt;
          s.vz += ((tz - s.z) / d) * 40 * dt;
          const v = Math.hypot(s.vx, s.vz);
          if (v > s.speed) {
            s.vx *= s.speed / v;
            s.vz *= s.speed / v;
          }
        }
      }
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.orb.set(s.x, s.z, this.time * 6);
      if (Math.random() < 0.6) this.fx.burst(s.x, s.orb.height, s.z, s.hostile ? 0xff6a1a : 0xffe08a, 1, 0.4, 0.3, 2, 0);
      let gone = s.life <= 0 || !this.crypt.isOpen(s.x, s.z);
      if (!gone && s.hostile) {
        if (Math.hypot(p.x - s.x, p.z - s.z) < s.r + HERO_R) {
          this.hurtPlayer(s.dmg, s.x - s.vx * 0.05, s.z - s.vz * 0.05);
          gone = true;
        }
      } else if (!gone) {
        for (const e of this.enemies) {
          if (e.state === 'dead') continue;
          if (Math.hypot(e.x - s.x, e.z - s.z) < s.r + e.r) {
            this.damageEnemy(e, s.dmg, s.vx / s.speed, s.vz / s.speed, 0xffe08a);
            gone = true;
            break;
          }
        }
        const b = this.boss;
        if (!gone && b && this.bossTargetable() && Math.hypot(b.x - s.x, b.z - s.z) < 1.8) {
          this.damageBoss(s.dmg, 0xffe08a);
          gone = true;
        }
      }
      if (gone) {
        this.fx.burst(s.x, s.orb.height, s.z, s.hostile ? 0xff6a1a : 0xffe08a, 12, 3, 2, 2.5);
        s.orb.destroy();
        this.shots.splice(i, 1);
      }
    }
  }

  private updateStrikes(dt: number): void {
    const p = this.p;
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      s.delay -= dt;
      s.ring.mat.opacity = 0.5 + Math.sin(this.time * 20) * 0.2;
      if (s.orb) {
        const h = Math.max(0, s.delay * 12);
        s.orb.group.position.y = h;
      }
      if (s.delay > 0) continue;
      this.fx.endRing(s.ring);
      s.orb?.destroy();
      if (s.kind === 'tower') {
        this.fx.lightning(s.x, s.z);
        this.fx.shock(s.x, s.z, s.r, 0x9fc0ff);
        this.fx.scorch(s.x, s.z, s.r * 0.7);
        this.stage.addShake(0.5);
        this.stage.post.grade.uniforms.flash.value = 0.12;
        for (const e of this.enemies) {
          if (e.state === 'dead') continue;
          const d = Math.hypot(e.x - s.x, e.z - s.z);
          if (d < s.r + e.r) {
            e.stun = Math.max(e.stun, 0.7);
            this.damageEnemy(e, 45, (e.x - s.x) / (d || 1), (e.z - s.z) / (d || 1), 0x9fc0ff, undefined, true, 5);
          }
        }
        const b = this.boss;
        if (b && this.bossTargetable() && Math.hypot(b.x - s.x, b.z - s.z) < s.r + 1.6) this.damageBoss(45, 0x9fc0ff);
        for (const br of this.level.braziers) if (!br.lit && Math.hypot(br.x - s.x, br.z - s.z) < s.r + 0.5) this.level.lightBrazier(br);
        for (const br of this.level.breakables) if (br.alive && Math.hypot(br.x - s.x, br.z - s.z) < s.r) this.breakProp(br);
      } else if (s.kind === 'storm') {
        this.fx.lightning(s.x, s.z, 0xd8a0ff);
        this.fx.shock(s.x, s.z, s.r, 0xc060ff);
        this.fx.scorch(s.x, s.z, s.r * 0.7);
        this.stage.addShake(0.3);
        if (Math.hypot(p.x - s.x, p.z - s.z) < s.r + HERO_R * 0.5) this.hurtPlayer(1, s.x, s.z, true);
      } else {
        this.fx.shock(s.x, s.z, s.r, 0xff5a1a);
        this.fx.burst(s.x, 0.3, s.z, 0xff6a1a, 30, 5, 4, 3);
        this.fx.scorch(s.x, s.z, s.r * 0.8);
        this.fx.light(s.x, 1.5, s.z, 0xff5a1a, 40, 0.4, 10);
        this.stage.addShake(0.25);
        if (Math.hypot(p.x - s.x, p.z - s.z) < s.r + HERO_R * 0.5) this.hurtPlayer(1, s.x, s.z);
      }
      this.strikes.splice(i, 1);
    }
  }

  private updateWaves(dt: number): void {
    const p = this.p;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += 8 * dt;
      w.mesh.scale.set(w.r * 2.1, 1, w.r * 2.1);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, (w.max - w.r) / 3);
      const d = Math.hypot(p.x - w.x, p.z - w.z);
      if (!w.hit && Math.abs(d - w.r) < 0.55 && this.inHall(p)) {
        if (p.dodgeT <= 0 && !p.leap && !p.dash && p.iframes <= 0) {
          w.hit = true;
          this.hurtPlayer(1, w.x, w.z);
        }
      }
      if (w.r >= w.max) {
        w.mesh.removeFromParent();
        (w.mesh.material as THREE.Material).dispose();
        this.waves.splice(i, 1);
      }
    }
  }

  private updateSpikes(dt: number): void {
    const p = this.p;
    for (const s of this.level.spikes) {
      s.t += dt;
      const period = 3.2;
      const cyc = Math.floor(s.t / period);
      const k = s.t % period;
      let y = -0.6;
      let glow = 0;
      if (k > 2.0 && k < 2.6) {
        y = -0.5;
        glow = (k - 2.0) / 0.6;
      } else if (k >= 2.6) {
        y = k < 2.7 ? -0.5 + ((k - 2.6) / 0.1) * 0.5 : 0;
        glow = 0.3;
        if (k >= 2.65) {
          const inside = (x: number, z: number) => Math.abs(x - s.x) < 1.0 && Math.abs(z - s.z) < 1.0;
          if (inside(p.x, p.z) && p.spikeCycle !== cyc + s.x * 1000) {
            p.spikeCycle = cyc + s.x * 1000;
            this.hurtPlayer(1, s.x, s.z, true);
          }
          for (const e of this.enemies) {
            if (e.state === 'dead' || !inside(e.x, e.z) || e.spikeCycle === cyc + s.x * 1000) continue;
            e.spikeCycle = cyc + s.x * 1000;
            this.damageEnemy(e, 15, 0, 0, 0xff5a3a);
          }
        }
      }
      s.spikes.position.y = y;
      (s.glow.material as THREE.MeshBasicMaterial).opacity = glow;
    }
  }

  // ---------------------------------------------------------------- boss

  private bossTargetable(): boolean {
    const b = this.boss;
    return !!b && b.state !== 'dormant' && b.state !== 'rising' && b.state !== 'dying';
  }

  private inHall(q: { x: number; z: number }): boolean {
    return Math.hypot(q.x - this.crypt.hall.x, q.z - this.crypt.hall.z) < HALL_IN;
  }

  private wakeBoss(): void {
    const b = this.boss!;
    b.state = 'rising';
    b.t = 0;
    b.away = 0;
    this.hud.announce('XV · The Devil', this.guarded.length ? 'Beat him for his cards, or walk away' : 'He has no cards today');
    this.stage.addShake(0.6);
    const level = this.level;
    level.braziers.filter((br) => this.inHall(br)).forEach((br, i) => {
      setTimeout(() => {
        if (this.level !== level || br.lit) return;
        level.lightBrazier(br);
        this.fx.burst(br.x, 1.4, br.z, 0xff5a2a, 30, 3, 4, 3);
      }, 250 * i);
    });
  }

  private damageBoss(dmg: number, color: number): void {
    const b = this.boss!;
    if (b.exposed > 0) dmg = Math.round(dmg * 1.5);
    b.hp -= dmg;
    b.flash = 0.1;
    const c = '#' + new THREE.Color(color).getHexString();
    this.floater(b.x + (Math.random() - 0.5) * 1.5, 5, b.z, String(dmg), color === 0xffffff ? '#f3ead8' : c, dmg >= 30);
    this.fx.burst(b.x, 2.5, b.z, 0x8a1a10, 8, 3, 2, 1.2);
    if (!b.phase2 && b.hp <= b.max / 2) {
      b.phase2 = true;
      this.bossSummonNow(b);
      this.hud.announce('The Devil unfurls', 'His crown catches fire');
    }
    if (b.hp <= 0 && !b.revived && this.cursed('death')) {
      b.revived = true;
      b.hp = Math.round(b.max * CURSE.reviveHp);
      this.bossSummonNow(b);
      this.fx.shock(b.x, b.z, 8, 0xb080ff, 0.7);
      this.fx.burst(b.x, 2, b.z, 0xb080ff, 80, 5, 6, 3);
      this.stage.addShake(0.8);
      this.hud.announce('Death sends him back', 'The Devil rises once more');
    }
    if (b.hp <= 0) {
      b.hp = 0;
      b.state = 'dying';
      b.t = 0;
      this.dropBossMarks(b);
      for (const e of this.enemies) if (e.kind === 'imp' && !this.gone(e)) this.killEnemy(e, true);
      for (const s of this.shots) if (s.hostile) s.life = 0;
    }
  }

  /** Drop whatever he was doing and call imps. */
  private bossSummonNow(b: Boss): void {
    b.state = 'windup';
    b.pattern = 'summon';
    b.t = 0;
    this.dropBossMarks(b);
  }

  /** You left his hall for long enough: he sinks back, whole again. */
  private bossSleeps(b: Boss): void {
    this.dropBossMarks(b);
    b.state = 'dormant';
    b.t = 0;
    b.hp = b.max;
    b.phase2 = b.revived = false;
    b.order = b.exposed = 0;
    b.x = this.crypt.hall.x;
    b.z = this.crypt.hall.z - 2;
    this.hud.message('The Devil goes back to sleep', 2.5);
  }

  /** His two cards are free to take, and the dungeon no longer holds them. */
  private bossFalls(): void {
    for (const l of this.loose) {
      if (!l.locked) continue;
      l.locked = false;
      const m = (l.g.children[1] as THREE.Sprite).material;
      m.rotation = 0;
      m.depthTest = true;
      this.fx.burst(l.x, 1, l.z, CARDS[l.id].hex, 40, 4, 5, 3);
    }
    this.dungeon = this.dungeon.filter((c) => !this.guarded.includes(c));
    this.guarded = [];
    this.dungeonChanged();
    this.dropHeart(this.crypt.hall.x, this.crypt.hall.z);
  }

  private nextPattern(b: Boss): void {
    const p1: Boss['pattern'][] = ['fan', 'stomp', 'lane', 'fan', 'lane', 'stomp', 'rain'];
    const p2: Boss['pattern'][] = ['rain', 'fan', 'stomp', 'lane', 'rain', 'lane', 'fan', 'stomp'];
    const list = b.phase2 ? p2 : p1;
    b.pattern = list[b.order % list.length];
    b.order++;
    if (b.phase2 && b.summonCd <= 0) {
      b.pattern = 'summon';
    }
    b.state = 'windup';
    b.t = 0;
    b.count = 0;
    const p = this.p;
    b.angle = Math.atan2(p.x - b.x, p.z - b.z);
    if (b.pattern === 'stomp') b.ring = this.fx.ring(b.x, b.z, 4.6, 0xff3a1a);
    if (b.pattern === 'lane') {
      const mat = additive(hdr(0xff2a1a, 1.2), TEX.beam, 0.4);
      const m = new THREE.Mesh(floorPlane, mat);
      const len = 20;
      m.scale.set(2.8, 1, len);
      m.position.set(b.x + Math.sin(b.angle) * (len / 2 + 1), 0.05, b.z + Math.cos(b.angle) * (len / 2 + 1));
      m.rotation.y = b.angle;
      m.renderOrder = 2;
      this.stage.scene.add(m);
      b.lane = m;
    }
  }

  private updateBoss(dt: number): void {
    const b = this.boss;
    if (!b) return;
    const p = this.p;
    const m = b.model;
    b.t += dt;
    b.flash = Math.max(0, b.flash - dt);
    b.exposed = Math.max(0, b.exposed - dt);
    b.summonCd -= dt;
    if (this.bossTargetable() && this.state === 'play') {
      b.away = this.inHall(p) ? 0 : b.away + dt;
      if (b.away > 4) this.bossSleeps(b);
      if (this.cursed('star') && b.hp < b.max) {
        b.hp = Math.min(b.max, b.hp + b.max * CURSE.bossHealPerSec * dt);
        if (Math.random() < dt * 8) this.fx.burst(b.x, 3, b.z, 0xffe08a, 1, 2, 2, 3, -1);
      }
      this.leaveTrail(b.trail, b.x, b.z, 1.1);
    }
    m.setFlash(b.flash > 0 ? 1.5 : b.exposed > 0 ? 0.15 + Math.sin(this.time * 10) * 0.1 : 0);
    let pose = 0;
    let w = 0;
    let walk = 0;
    const toP = Math.atan2(p.x - b.x, p.z - b.z);
    const dist = Math.hypot(p.x - b.x, p.z - b.z);
    const faceTo = (a: number, rate: number) => (b.face += angleDiff(a, b.face) * Math.min(1, dt * rate));
    const speedK = b.phase2 ? 1.3 : 1;
    switch (b.state) {
      case 'dormant':
        m.root.position.y = -7;
        break;
      case 'rising': {
        const k = Math.min(1, b.t / 2.6);
        m.root.position.y = -7 + (1 - Math.pow(1 - k, 3)) * 7;
        if (Math.random() < 0.6) this.fx.burst(b.x + (Math.random() - 0.5) * 4, 0.2, b.z + (Math.random() - 0.5) * 4, 0xff5a1a, 3, 2, 5, 3);
        this.stage.addShake(0.02);
        pose = 4;
        w = k;
        if (k >= 1) {
          b.state = 'recover';
          b.t = 0;
          this.stage.addShake(0.8);
          this.fx.shock(b.x, b.z, 8, 0xff3a1a, 0.7);
        }
        break;
      }
      case 'idle':
      case 'recover': {
        faceTo(toP, 3);
        const hall = this.crypt.hall;
        const haste = this.hasteK(b.haste, b.x, b.z, dt);
        if (dist > 6.5) {
          const nx = b.x + Math.sin(b.face) * 1.8 * speedK * haste * dt;
          const nz = b.z + Math.cos(b.face) * 1.8 * speedK * haste * dt;
          if (Math.hypot(nx - hall.x, nz - hall.z) < HALL_WALK) {
            b.x = nx;
            b.z = nz;
            walk = 1;
          }
        }
        if (b.t > (b.phase2 ? 0.7 : 1.2) && this.inHall(p)) this.nextPattern(b);
        break;
      }
      case 'windup': {
        const wind = { fan: 0.8, stomp: 1.0, lane: 0.9, rain: 0.7, summon: 1.2 }[b.pattern] / speedK;
        w = Math.min(1, b.t / wind);
        pose = { fan: 1, stomp: 2, lane: 3, rain: 4, summon: 4 }[b.pattern];
        if (b.pattern === 'fan') faceTo(toP, 4);
        else faceTo(b.pattern === 'lane' ? b.angle : toP, 6);
        if (b.ring) b.ring.mat.opacity = 0.3 + w * 0.7;
        if (b.lane) (b.lane.material as THREE.MeshBasicMaterial).opacity = 0.25 + w * 0.6 + Math.sin(this.time * 25) * 0.1;
        if (b.t >= wind) {
          b.state = 'act';
          b.t = 0;
          b.count = 0;
          this.bossAct(b, true);
        }
        break;
      }
      case 'act': {
        pose = { fan: 1, stomp: 2, lane: 3, rain: 4, summon: 4 }[b.pattern];
        w = 1;
        if (b.pattern === 'fan') {
          faceTo(toP, 2);
          if (b.t > 0.35 * (b.count + 1) / speedK && b.count < 3) {
            b.count++;
            this.bossAct(b, false);
          }
          if (b.count >= 3 && b.t > 1.2 / speedK) {
            b.state = 'recover';
            b.t = 0;
          }
        } else if (b.t > 0.6) {
          b.state = 'recover';
          b.t = 0;
        }
        if (b.pattern === 'stomp') w = Math.max(0, 1 - b.t * 4);
        break;
      }
      case 'dying': {
        const k = Math.min(1, b.t / 3);
        pose = 4;
        w = 1 - k;
        m.root.position.y = -k * k * 7;
        m.root.rotation.z = Math.sin(b.t * 30) * 0.03 * (1 - k);
        if (Math.random() < 0.8) this.fx.burst(b.x + (Math.random() - 0.5) * 3, 1 + Math.random() * 4, b.z + (Math.random() - 0.5) * 3, 0xff6a1a, 4, 3, 3, 3);
        this.stage.addShake(0.03);
        if (b.t > 0.2 && b.t - dt <= 0.2) {
          this.stage.post.grade.uniforms.flash.value = 0.4;
          this.fx.light(b.x, 3, b.z, 0xff7a3a, 150, 1.5, 25);
          this.hud.announce('The Devil falls', this.guarded.length ? 'His cards are free to take' : '');
          this.bossFalls();
        }
        if (b.t > 3.2) {
          m.root.removeFromParent();
          this.boss = null;
          return;
        }
        break;
      }
    }
    m.root.position.x = b.x;
    m.root.position.z = b.z;
    m.root.rotation.y = b.face;
    m.update(dt, pose, w, walk, b.phase2);
  }

  private bossAct(b: Boss, first: boolean): void {
    const p = this.p;
    switch (b.pattern) {
      case 'fan': {
        if (first) {
          b.count = 0;
          return;
        }
        const n = b.phase2 ? 11 : 7;
        const spread = b.phase2 ? 1.5 : 1.1;
        const hand = new THREE.Vector3();
        b.model.hand.getWorldPosition(hand);
        const base = Math.atan2(p.x - b.x, p.z - b.z) + (b.count % 2 ? 0.06 : -0.06);
        for (let k = 0; k < n; k++) {
          const a = base - spread / 2 + (spread * k) / (n - 1);
          const orb = new Orb(this.stage.scene, 0xff5a1a, 0.22, 1.3);
          const sx = b.x + Math.sin(a) * 1.8;
          const sz = b.z + Math.cos(a) * 1.8;
          this.shots.push({ orb, x: sx, z: sz, vx: Math.sin(a) * 8.5, vz: Math.cos(a) * 8.5, life: 3.2, dmg: 1, hostile: true, r: 0.42, target: null, speed: 8.5 });
        }
        this.fx.light(hand.x, hand.y, hand.z, 0xff5a1a, 60, 0.3, 14);
        this.fx.burst(hand.x, hand.y, hand.z, 0xff6a1a, 20, 4, 2, 3);
        break;
      }
      case 'stomp': {
        if (b.ring) this.fx.endRing(b.ring);
        b.ring = null;
        this.stage.addShake(0.9);
        this.fx.shock(b.x, b.z, 4.8, 0xff5a2a, 0.5);
        this.fx.burst(b.x, 0.3, b.z, 0xa08070, 60, 8, 3, 0.8);
        this.fx.scorch(b.x, b.z, 3.5);
        if (dist2(p, b) < 4.8 * 4.8 && this.inHall(p)) this.hurtPlayer(2, b.x, b.z);
        const mat = additive(hdr(0xff4a1a, 2.2), TEX.ring, 1);
        const mesh = new THREE.Mesh(floorPlane, mat);
        mesh.position.set(b.x, 0.06, b.z);
        mesh.renderOrder = 2;
        this.stage.scene.add(mesh);
        this.waves.push({ x: b.x, z: b.z, r: 2, max: b.phase2 ? 20 : 16, mesh, hit: false });
        break;
      }
      case 'lane': {
        const a = b.angle;
        b.lane?.removeFromParent();
        b.lane = null;
        this.stage.addShake(0.7);
        for (let d = 2; d < 21; d += 1.5) {
          const x = b.x + Math.sin(a) * d;
          const z = b.z + Math.cos(a) * d;
          this.fx.burst(x, 0.3, z, 0xff5a1a, 6, 2, 4, 3);
        }
        this.fx.light(b.x + Math.sin(a) * 6, 1.5, b.z + Math.cos(a) * 6, 0xff5a1a, 80, 0.5, 18);
        // Is the hero inside the lane rectangle?
        const rx = p.x - b.x;
        const rz = p.z - b.z;
        const along = rx * Math.sin(a) + rz * Math.cos(a);
        const across = Math.abs(rx * Math.cos(a) - rz * Math.sin(a));
        if (along > 0 && along < 21 && across < 1.4 + HERO_R && this.inHall(p)) this.hurtPlayer(2, b.x, b.z);
        break;
      }
      case 'rain': {
        const n = b.phase2 ? 9 : 6;
        for (let k = 0; k < n; k++) {
          let x = p.x;
          let z = p.z;
          if (k > 0) {
            const a = Math.random() * Math.PI * 2;
            const d = 1.5 + Math.random() * 6;
            x += Math.cos(a) * d;
            z += Math.sin(a) * d;
          }
          if (!this.crypt.isOpen(x, z)) continue;
          const delay = 0.8 + k * 0.12 + Math.random() * 0.3;
          const orb = new Orb(this.stage.scene, 0xff5a1a, 0.3, 0);
          orb.set(x, z);
          this.strikes.push({ x, z, r: 1.8, delay, ring: this.fx.ring(x, z, 1.8, 0xff3a1a), kind: 'meteor', orb });
        }
        this.fx.shock(b.x, b.z, 6, 0xff3a1a, 0.6);
        break;
      }
      case 'summon': {
        b.summonCd = 18;
        this.stage.addShake(0.6);
        const hall = this.crypt.hall;
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + Math.random();
          const x = hall.x + Math.cos(a) * 7;
          const z = hall.z + Math.sin(a) * 7;
          const spot = this.crypt.nearestFloor(x, z);
          this.fx.burst(spot.x, 0.5, spot.z, 0xff3a1a, 30, 3, 5, 3);
          this.fx.shock(spot.x, spot.z, 1.5, 0xff3a1a);
          this.addEnemy('imp', spot.x, spot.z, true);
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- debug hooks

  /** Puts a card nobody holds in your bag. */
  giveCard(id: CardId): void {
    if (this.free().includes(id) && this.bag.length < CARRY) this.gain(id);
  }

  /** Gives the dungeon a card nobody holds, on an elite somewhere in the crypt. */
  giveDungeon(id: CardId): void {
    if (!this.free().includes(id)) return;
    this.dungeon.push(id);
    this.spawnElite(id, this.roomSpot());
    this.dungeonChanged();
  }

  /** Kills everything but The Devil, for good. */
  killAll(): void {
    for (const e of this.enemies) if (!this.gone(e)) this.killEnemy(e, true);
  }

  /** Jumps the clock to just before the next draw. */
  nextDraw(): void {
    this.runTime = RUN.drawEvery * (this.threat + 1) - 1;
  }

  /** Moves the hero. 'exit2' is the exit without The Devil nearby. */
  goto(place: 'start' | 'exit1' | 'exit2' | 'devil' | 'chest' | 'elite'): void {
    const c = this.crypt;
    const chest = this.chests.find((q) => !q.open);
    const to = {
      start: c.start, exit1: c.exits[0], exit2: c.exits[1], devil: c.hall,
      chest: chest && this.openSpotNear(chest.x, chest.z, 2.2), elite: this.enemies.find((e) => e.elite && !this.gone(e)),
    }[place];
    if (!to) return;
    const off = place === 'start' || place === 'chest' ? 0 : place === 'devil' ? 13 : 4;
    // Arrive a few steps away, on open floor.
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const q = { x: to.x + Math.cos(a) * off, z: to.z + Math.sin(a) * off };
      if (!this.clearAt(q.x, q.z, HERO_R)) continue;
      this.p.x = q.x;
      this.p.z = q.z;
      break;
    }
    this.stage.snap(this.p.x, this.p.z);
  }

  /** What is on the field, for performance checks. */
  stats(): Record<string, number> {
    const info = this.stage.renderer.info;
    return { alive: this.enemies.filter((e) => !this.gone(e)).length, bodies: this.enemies.length, fires: this.fires.length, shots: this.shots.length, geometries: info.memory.geometries, textures: info.memory.textures };
  }
}

function dist2(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}
