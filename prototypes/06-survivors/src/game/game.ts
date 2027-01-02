// Arcana Crypt, survivors: one open arena. The sword and the card powers fire on their own at
// nearby enemies, who come from all sides in growing numbers and drop XP. Each level-up deals up
// to three cards: keep one. Every second time, the dungeon takes one you refused. Every minute an
// elite brings a dungeon card you can win back. At five minutes the Devil comes.
import * as THREE from 'three';
import { Input } from '../input';
import { CLEAR_R, Crypt, generateArena } from '../gen/crypt';
import { hashSeed, randomSeed } from '../gen/rng';
import { CRYPT_LOOK, Stage } from '../render/stage';
import { Effects, Orb, Ring, additive, arcGeometry, floorPlane, glowSprite, hdr } from '../render/fx';
import { Rig, animateWalk, buildHero, initRig, setFlash } from '../render/models';
import { Body, BodyKey, Crowd } from '../render/crowd';
import { GemField } from '../render/gems';
import { DevilModel } from '../render/devil';
import { Level } from '../render/level';
import { TEX } from '../render/textures';
import { Hud, Offer, clock } from '../ui/hud';
import { ALL_CARDS, CARDS, CardId, MAX_RANK, cardCanvas } from './cards';

type State = 'title' | 'play' | 'choice' | 'dead' | 'ending';
type Kind = 'skeleton' | 'ghoul' | 'cultist' | 'brute' | 'imp';

const MAX_HP = 10;
const SPEED = 6;
const HERO_R = 0.4;

/** Tuning for the run. Times in seconds. */
const RUN = {
  /** Living enemies allowed: from the first number at 0:00 to the second at 5:00. Never more. */
  crowd: [10, 55],
  /** The same limit while the Devil is up. */
  crowdBoss: 22,
  /** New enemies per second, from 0:00 to 5:00. */
  spawnRate: [1.3, 6],
  spawnDist: [17.5, 20],
  spawnDistBoss: [23, 27],
  /** An ordinary enemy this far behind comes back in from a new side. */
  lostDist: 25,
  lostDistBoss: 32,
  /** While you run, this share of enemies comes in ahead of you. */
  aheadShare: 0.4,
  maxCultists: 6,
  maxBrutes: 5,
  /** Enemy health grows by this share every minute. */
  hpPerMinute: 0.2,
  eliteEvery: 60,
  eliteHp: [420, 170], // at 1:00, and more per minute after
  bossAt: 300,
  bossHp: 3800,
  xp: { skeleton: 1, ghoul: 1, imp: 1, cultist: 2, brute: 5 } as Record<Kind, number>,
  eliteXp: 15,
  /** XP for the next level: base + step * levels gained. */
  xpNeed: [5, 5.5],
  magnet: 3,
  heartChance: 0.03,
  maxHearts: 6,
  maxFloaters: 40,
};

/** Tuning for the card powers, by rank. Cooldowns are in cards.ts. */
const POWER = {
  reach: 11,
  tower: { dmg: [45, 55, 68], bolts: [1, 2, 3], r: 3.2 },
  star: { dmg: [14, 17, 20], n: [5, 7, 9] },
  death: { dmg: [30, 45, 62], len: 9, execute: 0.3 },
  sun: { dmg: [28, 38, 50], r: [5, 5.8, 6.6] },
  moon: { dmg: [24, 31, 38], waves: [1, 2, 3] },
  strength: { dmg: [38, 52, 70], r: [3.6, 4.2, 4.8] },
  hanged: { time: [2.5, 3, 3.5], r: [5.5, 6.25, 7] },
  wheel: { dmg: [9, 12, 15], blades: [3, 4, 5], time: 5 },
};

/** Tuning for the cards the dungeon holds. */
const CURSE = {
  stormEvery: [2.4, 4.0], stormDelay: 1.15, stormR: 2.3,
  healPerSec: 0.03, bossHealPerSec: 0.0025,
  reviveHp: 0.3, reviveDelay: 1.5,
  trailGap: 1.1, trailLife: 2.6, trailArm: 0.45,
  /** With a crowd, only this share of enemies burns the floor, up to a number of fires. */
  trailShare: 0.2, maxFires: 60,
  torchRange: 0.5,
  bigScale: 1.3, bigHp: 1.4, bossScale: 1.15, bossHp: 1.2,
  snareTime: 1.8, snareSpeed: 0.55,
  burstEvery: [2.5, 6], burstTime: 1.2, burstSpeed: 1.9,
};

/** A card the player holds. */
interface Held {
  id: CardId;
  rank: number;
  cd: number;
}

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
  state: 'chase' | 'windup' | 'attack' | 'recover' | 'dead';
  t: number;
  cd: number;
  phase: number;
  flash: number;
  burn: number;
  slow: number;
  suspend: number;
  stun: number;
  tx: number;
  tz: number;
  rope: THREE.Mesh | null;
  ring: Ring | null;
  dead: number;
  wheelHit: number;
  /** Death (dungeon): has already come back once; seconds until it stands up again. */
  revived: boolean;
  reviveT: number;
  haste: Haste;
  trail: Trail;
  /** The Sun (dungeon): one of those that burn the floor. */
  burns: boolean;
  elite: boolean;
  /** Elites: the dungeon card it brings. */
  carries: CardId | null;
  marker: THREE.Group | null;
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
  dmg: number;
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
  state: 'rising' | 'idle' | 'windup' | 'act' | 'recover' | 'dying';
  t: number;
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

function rand(range: number[]): number {
  return range[0] + Math.random() * (range[1] - range[0]);
}

function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const heartGeo = new THREE.IcosahedronGeometry(0.16, 1);
const heartMat = new THREE.MeshBasicMaterial({ color: hdr(0xff2a2a, 3) });
const ropeGeo = new THREE.CylinderGeometry(0.02, 0.02, 6, 4);
const ropeMat = additive(hdr(0x70f0d8, 2), null, 0.8);

export class Game {
  readonly stage: Stage;
  readonly fx: Effects;
  readonly hud: Hud;
  readonly input: Input;
  private hero: Rig;
  private crowd: Crowd;
  private gems: GemField;
  state: State = 'title';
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
  private stormT = 3;
  private boss: Boss | null = null;
  private flow: Int32Array = new Int32Array(1);
  private flowCell = -1;
  private aim = new THREE.Vector3();
  private time = 0;
  private hitStop = 0;
  private fade = 0;
  private last = performance.now();

  // The run.
  /** Seconds played, without menus. */
  runTime = 0;
  kills = 0;
  levelNow = 1;
  private xp = 0;
  /** Level-ups waiting for their deal. */
  private pending = 0;
  /** Deals so far: the dungeon takes a card on every second one. */
  private deals = 0;
  private spawnDebt = 0;
  private spawnAngle = 0;
  private elites = 0;
  /** The Devil is down: nothing can hurt you any more. */
  private won = false;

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
    swingA: 0,
    swingMirror: false,
    walkPhase: 0,
    moveAmt: 0,
    /** Last walking direction. */
    mx: 0,
    mz: 0,
    wheel: 0,
    wheelRank: 1,
    wheelAngle: 0,
    lit: false,
    snare: 0,
  };
  cards: Held[] = [];
  /** Cards the dungeon took, oldest first. */
  dungeon: CardId[] = [];
  /** Test hook: aim at a world point instead of the mouse. */
  testAim: { x: number; z: number } | null = null;
  /** Test hook: force a camera zoom (close-ups). */
  camZoom: number | null = null;
  private wheelBlades: THREE.Group;
  private heroLight = new THREE.Vector3();
  private torchFlames: THREE.Sprite[] = [];

  constructor(container: HTMLElement, hudRoot: HTMLElement) {
    this.stage = new Stage(container);
    this.fx = new Effects(this.stage.scene);
    this.hud = new Hud(hudRoot);
    this.input = new Input(container);
    this.crowd = new Crowd(this.stage.scene);
    this.gems = new GemField(this.stage.scene);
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
    this.reset();
    this.showTitle();
    requestAnimationFrame(() => this.frame());
  }

  // ---------------------------------------------------------------- flow

  private showTitle(): void {
    this.state = 'title';
    this.hud.showOverlay(
      `<h1>Arcana Crypt</h1><h2>Prototype 06 · survivors</h2>
       <p>Your sword and your cards attack on their own. Stay alive, pick up XP, and <b>keep one card at each level-up</b>. Every second time, the dungeon takes one you refused.</p>
       <p>Every minute an elite appears. Kill it to take back the dungeon card it carries. At 5:00, The Devil.</p>
       <p>Light the braziers as you pass. <b>In darkness, every hit hurts double.</b></p>
       <div class="hud-keys"><b>WASD</b><span>move</span><b>Mouse</b><span>aim: enemies in front are hit first</span><b>Space</b><span>roll (untouchable)</span><b>1 2 3</b><span>keep a card</span></div>`,
      'Begin',
      () => this.begin(),
    );
  }

  private begin(): void {
    this.hud.hideOverlay();
    this.state = 'play';
    this.hud.announce('Survive', 'The Devil comes at 5:00');
  }

  private newRun(): void {
    this.runSeed = randomSeed();
    this.reset();
    this.begin();
  }

  /** A fresh arena and an empty hand. */
  private reset(): void {
    for (const e of this.enemies) this.removeEnemy(e);
    this.enemies = [];
    for (const s of this.shots) s.orb.destroy();
    this.shots = [];
    for (const s of this.strikes) {
      this.fx.endRing(s.ring);
      s.orb?.destroy();
    }
    this.strikes = [];
    for (const f of this.fires) this.removeFire(f);
    this.fires = [];
    for (const d of this.drops) d.g.removeFromParent();
    this.drops = [];
    for (const w of this.waves) w.mesh.removeFromParent();
    this.waves = [];
    this.gems.clear();
    if (this.boss) {
      this.boss.model.root.removeFromParent();
      if (this.boss.ring) this.fx.endRing(this.boss.ring);
      this.boss.lane?.removeFromParent();
      this.boss = null;
    }
    this.fx.clear();
    this.hud.clearFloaters();
    this.hud.setBoss(null);
    this.hud.setArrow(null);

    this.runTime = 0;
    this.kills = 0;
    this.levelNow = 1;
    this.xp = 0;
    this.pending = 0;
    this.deals = 0;
    this.spawnDebt = 3;
    this.spawnAngle = Math.random() * Math.PI * 2;
    this.elites = 0;
    this.won = false;
    this.stormT = 3;
    this.hitStop = 0;
    this.cards = [];
    this.dungeon = [];
    this.hud.setCards(this.cards);
    this.hud.setDungeon([], []);

    const seed = hashSeed(this.runSeed, 'arena');
    this.crypt = generateArena(seed);
    this.level = this.stage.build(this.crypt, seed, CRYPT_LOOK);
    const s = this.crypt.start;
    Object.assign(this.p, {
      x: s.x, z: s.z, face: 0, hp: MAX_HP, iframes: 0, dodgeT: 0, dodgeCd: 0, atkCd: 0, combo: 0, comboT: 0,
      swingT: 1, moveAmt: 0, wheel: 0, snare: 0,
    });
    this.hero.root.rotation.set(0, 0, 0);
    this.stage.zoom = 1;
    this.stage.snap(s.x, s.z);
    this.flow = new Int32Array(this.crypt.cols * this.crypt.rows);
    this.flowCell = -1;
    // The inner braziers are already burning.
    for (const b of this.level.braziers) if (Math.hypot(b.x - s.x, b.z - s.z) < 9) this.level.lightBrazier(b);
    this.fade = 1;
  }

  private cursed(id: CardId): boolean {
    return this.dungeon.includes(id);
  }

  private rankOf(id: CardId): number {
    return this.cards.find((c) => c.id === id)?.rank ?? 0;
  }

  /** Dead for good, not about to rise again. */
  private gone(e: Enemy): boolean {
    return e.state === 'dead' && e.reviveT <= 0;
  }

  // ---------------------------------------------------------------- levels and cards

  private xpNeed(): number {
    return Math.round(RUN.xpNeed[0] + RUN.xpNeed[1] * (this.levelNow - 1));
  }

  gainXp(n: number): void {
    this.xp += n;
    while (this.xp >= this.xpNeed()) {
      this.xp -= this.xpNeed();
      this.levelNow++;
      this.pending++;
    }
  }

  /** Cards nobody holds. */
  private unowned(): CardId[] {
    return ALL_CARDS.filter((c) => !this.rankOf(c) && !this.cursed(c));
  }

  /**
   * Up to three cards, never the dungeon's and never one at the top rank. When the dungeon is due
   * a card: two new ones and an upgrade, so it has one to take. Otherwise two upgrades and a new
   * one, so the deck lasts. Whatever runs short is filled from the other pile.
   */
  private makeOffer(dungeonTakes: boolean): CardId[] {
    const fresh = shuffle(this.unowned());
    const upgrades = shuffle(this.cards.filter((c) => c.rank < MAX_RANK).map((c) => c.id));
    const first = dungeonTakes ? 2 : 1;
    const offer = [...fresh.splice(0, first), ...upgrades.splice(0, 3 - first)];
    return shuffle([...offer, ...fresh, ...upgrades].slice(0, 3));
  }

  private levelUp(): void {
    this.pending--;
    this.deals++;
    const dungeonTakes = this.deals % 2 === 0;
    const ids = this.makeOffer(dungeonTakes);
    this.fx.shock(this.p.x, this.p.z, 3, 0x58c8ff, 0.5);
    if (!ids.length) {
      this.heal(2);
      this.hud.message('Every card is at rank 3 · +1 heart', 2.5);
      return;
    }
    this.state = 'choice';
    const offers: Offer[] = ids.map((id) => ({ id, rank: this.rankOf(id) + 1 }));
    const canTake = dungeonTakes && ids.some((id) => !this.rankOf(id));
    this.hud.showChoice(
      offers,
      `Level ${this.levelNow - this.pending}: keep one card`,
      canTake ? 'The dungeon takes one new card you refuse, at random.' : 'The others go back to the deck.',
      canTake,
      (id) => {
        if (this.state !== 'choice') return;
        const refused = ids.filter((c) => c !== id && !this.rankOf(c));
        const taken = canTake && refused.length ? refused[Math.floor(Math.random() * refused.length)] : null;
        if (taken) this.hud.showResult(id, taken, () => this.endDeal(id, taken));
        else this.endDeal(id, null);
      },
    );
  }

  private endDeal(id: CardId, taken: CardId | null): void {
    if (this.state !== 'choice') return;
    this.hud.hideChoice();
    this.state = 'play';
    this.gain(id);
    if (taken) this.dungeonTakes(taken);
    // A breath to find your feet after the pause.
    this.p.iframes = Math.max(this.p.iframes, 0.6);
    const rank = this.rankOf(id);
    this.hud.message(`${CARDS[id].skill}${rank > 1 ? ` · rank ${rank}` : ''}${taken ? ` · the dungeon takes ${CARDS[taken].name}` : ''}`, 2.5);
  }

  /** A new card, or one rank more on a card you hold. */
  private gain(id: CardId): void {
    const have = this.cards.find((c) => c.id === id);
    if (have) have.rank = Math.min(MAX_RANK, have.rank + 1);
    else this.cards.push({ id, rank: 1, cd: 0.5 });
    this.hud.setCards(this.cards, id);
  }

  private dungeonTakes(id: CardId): void {
    this.dungeon.push(id);
    this.dungeonChanged();
  }

  private dungeonChanged(): void {
    this.hud.setDungeon(this.dungeon, this.enemies.filter((e) => e.carries && !this.gone(e)).map((e) => e.carries!));
    // Strength: living enemies grow or shrink at once.
    for (const e of this.enemies) if (e.state !== 'dead') this.setBig(e, this.cursed('strength'));
    if (this.boss) this.setBossBig(this.boss, this.cursed('strength'));
  }

  private heal(n: number): void {
    this.p.hp = Math.min(MAX_HP, this.p.hp + n);
  }

  private die(): void {
    this.state = 'dead';
    this.hero.root.rotation.x = -Math.PI / 2;
    this.hero.root.position.y = 0.3;
    this.showEnd('Your torch gutters out', this.boss ? 'The Devil still stands' : `${clock(Math.max(0, RUN.bossAt - this.runTime))} short of the Devil`, 'Try again');
  }

  private ending(): void {
    this.state = 'ending';
    this.showEnd('The Devil falls', 'You survived', 'Play again');
  }

  private showEnd(title: string, sub: string, button: string): void {
    const figs = this.cards
      .map((c, i) => `<figure data-i="${i}"><div class="slot"></div><figcaption>${CARDS[c.id].name}</figcaption><p>Rank ${c.rank}</p></figure>`)
      .join('');
    const held = this.dungeon.map((c) => `${CARDS[c].name} (${CARDS[c].curse})`).join(', ');
    this.hud.showOverlay(
      `<h1>${title}</h1><h2>${sub}</h2>
       <div class="hud-stats"><div><b>${clock(this.runTime)}</b>Time</div><div><b>${this.kills}</b>Kills</div><div><b>${this.levelNow}</b>Level</div></div>
       ${figs ? `<div class="hud-reading">${figs}</div>` : '<p>You held no cards.</p>'}
       ${held ? `<p>The dungeon held: ${held}.</p>` : ''}`,
      button,
      () => this.newRun(),
    );
    document.querySelectorAll<HTMLElement>('.hud-reading figure').forEach((f) => {
      f.querySelector('.slot')!.appendChild(cardCanvas(this.cards[Number(f.dataset.i)].id, 84, 139));
    });
  }

  // ---------------------------------------------------------------- spawning

  /** 0 at the start, 1 when the Devil comes. */
  private progress(): number {
    return Math.min(1, this.runTime / RUN.bossAt);
  }

  private updateSpawns(dt: number): void {
    if (this.won) return;
    const t = this.runTime;
    const k = this.progress();
    const lerp = (r: number[]) => r[0] + (r[1] - r[0]) * k;
    if (!this.boss && t >= RUN.bossAt) this.spawnBoss();
    // From 1:00, one elite a minute. 5:00 belongs to the Devil.
    if (t >= RUN.eliteEvery * (this.elites + 1)) {
      this.elites++;
      if (this.elites * RUN.eliteEvery !== RUN.bossAt) this.spawnElite();
    }
    const cap = this.boss ? RUN.crowdBoss : Math.floor(lerp(RUN.crowd));
    this.spawnDebt = Math.min(6, this.spawnDebt + lerp(RUN.spawnRate) * dt);
    let alive = 0;
    const count: Partial<Record<Kind, number>> = {};
    for (const e of this.enemies) {
      if (this.gone(e)) continue;
      alive++;
      count[e.kind] = (count[e.kind] ?? 0) + 1;
    }
    while (this.spawnDebt >= 1) {
      this.spawnDebt--;
      if (alive >= cap) continue;
      const spot = this.spawnSpot();
      if (!spot) continue;
      const kind = this.pickKind(count);
      this.addEnemy(kind, spot.x, spot.z);
      alive++;
      count[kind] = (count[kind] ?? 0) + 1;
    }
    // Ordinary enemies left far behind come back in from a new side.
    const lost = this.boss ? RUN.lostDistBoss : RUN.lostDist;
    for (const e of this.enemies) {
      if (e.elite || e.state === 'dead' || Math.hypot(e.x - this.p.x, e.z - this.p.z) < lost) continue;
      const spot = this.spawnSpot();
      if (!spot) continue;
      e.x = e.trail.x = spot.x;
      e.z = e.trail.z = spot.z;
    }
  }

  private pickKind(count: Partial<Record<Kind, number>>): Kind {
    const m = this.runTime / 60;
    const w: [Kind, number][] = [
      ['skeleton', 10],
      ['ghoul', m < 0.4 ? 1 : 3 + m],
      ['cultist', m < 1 || (count.cultist ?? 0) >= RUN.maxCultists ? 0 : 2],
      ['brute', m < 1.5 || (count.brute ?? 0) >= RUN.maxBrutes ? 0 : 1],
    ];
    let r = Math.random() * w.reduce((s, [, n]) => s + n, 0);
    for (const [kind, n] of w) if ((r -= n) < 0) return kind;
    return 'skeleton';
  }

  /** A floor point just out of view. Each call turns by the golden angle, so they come from all sides. */
  private spawnSpot(): { x: number; z: number } | null {
    const range = this.boss ? RUN.spawnDistBoss : RUN.spawnDist;
    for (let k = 0; k < 14; k++) {
      this.spawnAngle += 2.39996;
      const ahead = this.p.moveAmt > 0.5 && Math.random() < RUN.aheadShare;
      const a = ahead ? Math.atan2(this.p.mz, this.p.mx) + (Math.random() - 0.5) * 1.6 : this.spawnAngle;
      const d = rand(range);
      const x = this.p.x + Math.cos(a) * d;
      const z = this.p.z + Math.sin(a) * d;
      if (this.crypt.circleOpen(x, z, 0.8)) return { x, z };
    }
    return null;
  }

  private addEnemy(kind: Kind, x: number, z: number, elite = false): Enemy {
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
    const minutes = this.runTime / 60;
    const hp = Math.round(elite ? RUN.eliteHp[0] + RUN.eliteHp[1] * (minutes - 1) : hp0 * (1 + RUN.hpPerMinute * minutes));
    const e: Enemy = {
      kind, body, rig, x, z, vx: 0, vz: 0, face: Math.atan2(this.p.x - x, this.p.z - z), hp, max: hp, r0: r, r, big: false,
      speed: elite ? 3.1 : speed * (0.9 + Math.random() * 0.2), state: 'chase', t: 0, cd: 0.5 + Math.random(), phase: Math.random() * 6,
      flash: 0, burn: 0, slow: 0, suspend: 0, stun: 0, tx: 0, tz: 0, rope: null, ring: null, dead: 0, wheelHit: 0,
      revived: false, reviveT: 0, haste: newHaste(), trail: { x, z }, burns: elite || Math.random() < CURSE.trailShare,
      elite, carries: null, marker: null,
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
    // Keep the radius under the 0.8 m spawn check, and never grow into a wall.
    const r = on ? Math.min(0.78, e.r0 * CURSE.bigScale) : e.r0;
    if (this.crypt.circleOpen(e.x, e.z, r)) e.r = r;
  }

  private spawnElite(): void {
    const spot = this.spawnSpot() ?? this.crypt.nearestFloor(this.crypt.start.x, this.crypt.start.z);
    const e = this.addEnemy('brute', spot.x, spot.z, true);
    const taken = this.enemies.filter((o) => o.carries && !this.gone(o)).map((o) => o.carries);
    const free = this.dungeon.filter((c) => !taken.includes(c));
    e.carries = free.length ? free[Math.floor(Math.random() * free.length)] : null;
    e.marker = new THREE.Group();
    const halo = new THREE.Mesh(floorPlane, additive(hdr(e.carries ? CARDS[e.carries].hex : 0xf2b134, 1.4), TEX.ring, 0.8));
    halo.position.y = 0.04;
    halo.scale.set(3.4, 1, 3.4);
    e.marker.add(halo);
    if (e.carries) {
      // The card it brings, upside down like the ones in the dungeon's hand.
      const tex = new THREE.CanvasTexture(cardCanvas(e.carries, 100, 165));
      tex.colorSpace = THREE.SRGBColorSpace;
      const card = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, rotation: Math.PI, fog: false, depthTest: false }));
      card.scale.set(0.8, 1.32, 1);
      card.renderOrder = 9;
      e.marker.add(card);
      this.hud.announce('An elite approaches', `Kill it to take ${CARDS[e.carries].name}`);
      this.dungeonChanged();
    } else this.hud.announce('An elite approaches', 'The dungeon has no card to give it');
    this.stage.scene.add(e.marker);
  }

  private removeEnemy(e: Enemy): void {
    if (e.ring) this.fx.endRing(e.ring);
    e.rope?.removeFromParent();
    this.removeMarker(e);
    this.crowd.give(e.body);
  }

  private removeMarker(e: Enemy): void {
    if (!e.marker) return;
    e.marker.removeFromParent();
    for (const o of e.marker.children) {
      const m = (o as THREE.Mesh | THREE.Sprite).material as THREE.MeshBasicMaterial | THREE.SpriteMaterial;
      if (o instanceof THREE.Sprite) m.map?.dispose();
      m.dispose();
    }
    e.marker = null;
  }

  /** The Devil climbs out of the floor near the hero, toward the middle of the arena. */
  private spawnBoss(): void {
    const c = this.crypt.start;
    const p = this.p;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    const a = d > 1 ? Math.atan2(c.x - p.x, c.z - p.z) : p.face;
    const x = p.x + Math.sin(a) * 8;
    const z = p.z + Math.cos(a) * 8;
    const model = new DevilModel();
    model.root.position.set(x, -7, z);
    this.stage.scene.add(model.root);
    const b: Boss = {
      model, x, z, face: Math.atan2(p.x - x, p.z - z), hp: RUN.bossHp, max: RUN.bossHp, big: false, phase2: false, state: 'rising', t: 0,
      pattern: 'fan', count: 0, angle: 0, ring: null, lane: null, order: 0, summonCd: 0, exposed: 0, flash: 0, wheelHit: 0,
      revived: false, haste: newHaste(), trail: { x, z },
    };
    this.boss = b;
    if (this.cursed('strength')) this.setBossBig(b, true);
    this.hud.announce('XV · The Devil', 'Beat him to end the run');
    this.stage.addShake(0.6);
    const level = this.level;
    level.braziers.forEach((br, i) => {
      setTimeout(() => {
        if (this.level !== level || br.lit) return;
        level.lightBrazier(br);
        this.fx.burst(br.x, 1.4, br.z, 0xff5a2a, 30, 3, 4, 3);
      }, 120 * i);
    });
  }

  private setBossBig(b: Boss, on: boolean): void {
    if (b.big === on) return;
    b.big = on;
    b.model.root.scale.setScalar(on ? CURSE.bossScale : 1);
    const k = on ? CURSE.bossHp : 1 / CURSE.bossHp;
    b.max = Math.round(b.max * k);
    b.hp *= k;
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

    if (this.state === 'choice') {
      for (let k = 0; k < 3; k++) if (inp.wasPressed(String(k + 1))) {
        document.querySelectorAll<HTMLElement>('.hud-choice-card')[k]?.click();
        break;
      }
    }

    let simDt = dt;
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      simDt = dt * 0.08;
    }
    // A deal stops the world: enemies, shots, cooldowns and the clock all wait.
    if (this.state === 'play') {
      this.runTime += this.won ? 0 : dt;
      this.updatePlayer(simDt);
      this.updateCards(simDt);
      this.updateSpawns(simDt);
      this.updateStorm(simDt);
    } else if (this.state === 'title') this.idleHero();
    if (this.state === 'play' || this.state === 'dead') {
      this.updateEnemies(simDt);
      this.updateShots(simDt);
      this.updateStrikes(simDt);
      this.updateWaves(simDt);
      this.updateBoss(simDt);
      this.updateFires(simDt);
      this.updateDrops(dt);
      this.updateWheel(simDt);
    }
    if (this.state !== 'choice') this.fx.update(simDt);
    if (this.state === 'play') {
      const got = this.gems.update(simDt, this.p.x, this.p.z, RUN.magnet);
      if (got && !this.won) this.gainXp(got);
      if (this.pending > 0 && !this.won) this.levelUp();
    }

    // Camera and lights.
    const p = this.p;
    let fxp = p.x + Math.max(-2.5, Math.min(2.5, (this.aim.x - p.x) * 0.18));
    let fzp = p.z + Math.max(-2, Math.min(2, (this.aim.z - p.z) * 0.18));
    const b = this.boss;
    this.stage.zoom = 1;
    if (b) {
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
    this.stage.post.grade.uniforms.hurt.value = this.state === 'choice' ? 0 : Math.max(0, p.iframes - 0.4) * 0.8 + (p.hp <= 2 ? 0.2 + Math.sin(this.time * 5) * 0.08 : 0);
    this.stage.post.grade.uniforms.flash.value *= Math.exp(-dt * 10);

    // HUD.
    this.hud.setHearts(Math.max(0, p.hp), MAX_HP);
    this.hud.setLit(p.lit);
    this.cards.forEach((c, i) => this.hud.setCooldown(i, c.cd / CARDS[c.id].cd[c.rank - 1]));
    this.hud.setDodge(p.dodgeCd <= 0);
    this.hud.setRun(this.runTime, this.nextEvent(), this.levelNow, this.kills, this.xp / this.xpNeed());
    // Points to an elite out of view, or to the Devil.
    const goal = this.enemies.find((e) => e.elite && !this.gone(e)) ?? (this.won ? null : b);
    if (this.state === 'play' && goal) {
      const s = this.toScreen(tmpV.set(goal.x, 1, goal.z));
      this.hud.setArrow(s.x, s.y);
    } else this.hud.setArrow(null);
    if (b) this.hud.setBoss('XV · The Devil', b.hp / b.max, b.phase2);
    this.hud.update(this.state === 'choice' ? 0 : dt);
    inp.endFrame();
  }

  private nextEvent(): string {
    if (this.won) return '';
    if (this.boss) return 'Defeat the Devil';
    const next = RUN.eliteEvery * (this.elites + 1);
    return next >= RUN.bossAt ? `The Devil in ${clock(Math.ceil(RUN.bossAt - this.runTime))}` : `Elite in ${clock(Math.ceil(next - this.runTime))}`;
  }

  private toScreen(v: THREE.Vector3): { x: number; y: number } {
    const q = v.clone().project(this.stage.camera);
    return { x: (q.x * 0.5 + 0.5) * window.innerWidth, y: (-q.y * 0.5 + 0.5) * window.innerHeight };
  }

  /** Small numbers are dropped first when the screen is full of them. */
  private floater(x: number, y: number, z: number, text: string, color: string, big = false): void {
    if (this.hud.floaterCount >= RUN.maxFloaters * (big ? 1.5 : 1)) return;
    const s = this.toScreen(tmpV.set(x, y, z));
    if (s.x < 0 || s.y < 0 || s.x > window.innerWidth || s.y > window.innerHeight) return;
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

  private idleHero(): void {
    const h = this.hero;
    h.root.position.set(this.p.x, 0, this.p.z);
    h.root.rotation.y = this.p.face;
    animateWalk(h, this.time * 2, 0, this.time);
    this.poseTorch();
  }

  private poseTorch(): void {
    const h = this.hero;
    h.armL.rotation.x = -0.75 + Math.sin(this.time * 2) * 0.04;
    h.armL.rotation.z = 0.25;
    h.foreL.rotation.x = -0.9;
  }

  private isLit(x: number, z: number): boolean {
    // Once the Devil comes, his fire lights the whole arena.
    if (this.boss) return true;
    for (const l of this.level.lights) {
      if (!l.lit || l.intensity <= 0) continue;
      const d = Math.hypot(l.pos.x - x, l.pos.z - z);
      if (d < l.distance * 0.55) return true;
    }
    return false;
  }

  /** Something in reach to attack. Closest first, but the mouse decides between near ones. */
  private target(reach: number): { x: number; z: number; enemy: Enemy | null } | null {
    const p = this.p;
    const aimA = Math.atan2(this.aim.x - p.x, this.aim.z - p.z);
    let best = Infinity;
    let out: { x: number; z: number; enemy: Enemy | null } | null = null;
    const consider = (x: number, z: number, r: number, enemy: Enemy | null) => {
      const d = Math.hypot(x - p.x, z - p.z) - r;
      if (d > reach) return;
      const score = d + Math.abs(angleDiff(Math.atan2(x - p.x, z - p.z), aimA)) * 1.5;
      if (score >= best) return;
      best = score;
      out = { x, z, enemy };
    };
    for (const e of this.enemies) if (e.state !== 'dead') consider(e.x, e.z, e.r, e);
    if (this.boss && this.bossTargetable()) consider(this.boss.x, this.boss.z, 1.7, null);
    return out;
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
      p.mx = mx;
      p.mz = mz;
    }
    const aimA = Math.atan2(this.aim.x - p.x, this.aim.z - p.z);

    let rootY = 0;
    h.body.rotation.x = 0;
    if (p.dodgeT > 0) {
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
      // Walk. The sword swings on its own, so swinging does not slow you down.
      const snareK = p.snare > 0 ? CURSE.snareSpeed : 1;
      const sp = SPEED * snareK;
      const [nx, nz] = this.moveCircle(p.x, p.z, mx * sp * dt, mz * sp * dt, HERO_R);
      p.moveAmt += ((ml > 0 ? 1 : 0) - p.moveAmt) * Math.min(1, dt * 12);
      p.walkPhase += dt * 11 * p.moveAmt * snareK;
      p.x = nx;
      p.z = nz;
      // Dodge.
      if ((inp.wasPressed(' ') || inp.wasPressed('shift')) && p.dodgeCd <= 0) {
        p.dx = ml > 0 ? mx : Math.sin(aimA);
        p.dz = ml > 0 ? mz : Math.cos(aimA);
        p.dodgeT = 0.3;
        p.dodgeCd = 0.75;
        p.swingT = 1;
      } else if (p.atkCd <= 0) {
        const t = this.target(p.combo === 2 ? 2.6 : 2.1);
        if (t) this.swing(Math.atan2(t.x - p.x, t.z - p.z));
      }
      // Face the mouse, or the enemy being struck.
      p.face = p.swingT < 0.22 ? p.swingA : aimA;
    }

    h.root.position.set(p.x, rootY, p.z);
    if (p.dodgeT <= 0) {
      h.root.rotation.y = p.face;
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
      this.poseTorch();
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
        this.heal(2);
        this.fx.burst(d.x, 0.8, d.z, 0xff4a4a, 20, 2, 3, 3);
        this.floater(d.x, 1.5, d.z, '+1 ♥', '#ff7a7a', true);
        d.g.removeFromParent();
        this.drops.splice(i, 1);
      }
    }
    // Boss body pushes the hero out.
    const b = this.boss;
    if (b && b.state !== 'dying') {
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < 2.0 && d > 1e-3) {
        const [nx, nz] = this.moveCircle(p.x, p.z, ((p.x - b.x) / d) * (2.0 - d), ((p.z - b.z) / d) * (2.0 - d), HERO_R);
        p.x = nx;
        p.z = nz;
      }
    }
  }

  private swing(angle: number): void {
    const p = this.p;
    const h = this.hero;
    const heavy = p.combo === 2;
    const range = heavy ? 2.8 : 2.3;
    const arc = heavy ? 2.9 : 2.2;
    const dmg = heavy ? 20 : 12;
    p.atkCd = heavy ? 0.45 : 0.28;
    p.swingT = 0;
    p.swingA = angle;
    p.swingMirror = p.combo === 1;
    h.root.userData.heavy = heavy;
    p.combo = (p.combo + 1) % 3;
    p.comboT = 0.9;
    this.fx.slash(p.x, 1.0, p.z, angle, range, arc / 2, heavy ? 0xffd090 : 0xdde6ff, p.swingMirror, heavy ? 1.1 : 0.8);
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d > range + e.r) continue;
      const a = Math.atan2(e.x - p.x, e.z - p.z);
      if (Math.abs(angleDiff(a, angle)) > arc / 2 && d > e.r + 0.5) continue;
      this.damageEnemy(e, dmg, Math.sin(a), Math.cos(a), heavy ? 0xffd090 : 0xffffff, undefined, heavy);
    }
    const b = this.boss;
    if (b && this.bossTargetable()) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      const a = Math.atan2(b.x - p.x, b.z - p.z);
      if (d < range + 1.7 && Math.abs(angleDiff(a, angle)) < arc / 2 + 0.3) this.damageBoss(dmg, 0xffffff);
    }
    for (const br of this.level.breakables) {
      if (!br.alive) continue;
      const d = Math.hypot(br.x - p.x, br.z - p.z);
      const a = Math.atan2(br.x - p.x, br.z - p.z);
      if (d < range + br.r && Math.abs(angleDiff(a, angle)) < arc / 2) this.breakProp(br);
    }
    // No hit-stop: with a sword that never rests, it would slow the whole game down.
    if (heavy) this.stage.addShake(0.12);
  }

  private breakPropsNear(x: number, z: number, r: number): void {
    for (const br of this.level.breakables) if (br.alive && Math.hypot(br.x - x, br.z - z) < r) this.breakProp(br);
  }

  private breakProp(br: Level['breakables'][number]): void {
    br.alive = false;
    br.obj.removeFromParent();
    this.fx.burst(br.x, 0.5, br.z, 0x8a5a30, 26, 4, 3, 0.8);
    this.fx.burst(br.x, 0.5, br.z, 0xffc080, 6, 3, 3, 1.5);
    if (Math.random() < 0.3) this.dropHeart(br.x, br.z);
  }

  private dropHeart(x: number, z: number): void {
    if (this.drops.length >= RUN.maxHearts) return;
    const g = new THREE.Group();
    const m = new THREE.Mesh(heartGeo, heartMat);
    m.position.y = 0.6;
    g.add(m, glowSprite(0xff2a2a, 1.2, 1.4));
    g.children[1].position.y = 0.6;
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

  /** `hazard` marks damage from the floor itself (fire, storm), which never snares. */
  hurtPlayer(n: number, fx: number, fz: number, hazard = false): void {
    const p = this.p;
    if (this.state !== 'play' || this.won) return;
    if (p.iframes > 0 || p.dodgeT > 0) return;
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
    this.floater(p.x, 2.2, p.z, dark ? `-${dmg / 2} ♥ darkness` : `-${dmg / 2} ♥`, '#ff5a5a', true);
    if (!hazard && this.cursed('hanged')) {
      p.snare = CURSE.snareTime;
      this.floater(p.x, 2.8, p.z, 'snared', '#70f0d8', true);
    }
    if (p.hp <= 0) this.die();
  }

  // ---------------------------------------------------------------- cards

  /** Each card fires by itself when it is ready and something is in reach. */
  private updateCards(dt: number): void {
    for (const c of this.cards) {
      c.cd = Math.max(0, c.cd - dt);
      if (c.cd <= 0 && this.cast(c)) c.cd = CARDS[c.id].cd[c.rank - 1];
    }
  }

  private cast(c: Held): boolean {
    const p = this.p;
    const k = c.rank - 1;
    const reach = { tower: POWER.reach, star: POWER.reach, death: 7, sun: POWER.sun.r[k] - 0.5, moon: 9, strength: 8.5, hanged: POWER.hanged.r[k] - 1, wheel: 4 }[c.id];
    const t = this.target(reach);
    if (!t) return false;
    const angle = Math.atan2(t.x - p.x, t.z - p.z);
    this.fx.burst(p.x, 1.5, p.z, CARDS[c.id].hex, 14, 2, 2, 2.5);
    switch (c.id) {
      case 'tower': {
        const near = shuffle(this.enemies.filter((e) => e.state !== 'dead' && e !== t.enemy && Math.hypot(e.x - p.x, e.z - p.z) < reach));
        const spots = [t, ...near].slice(0, POWER.tower.bolts[k]);
        spots.forEach((s, i) => {
          this.strikes.push({ x: s.x, z: s.z, r: POWER.tower.r, dmg: POWER.tower.dmg[k], delay: 0.45 + i * 0.15, ring: this.fx.ring(s.x, s.z, POWER.tower.r, 0x9fc0ff), kind: 'tower', orb: null });
        });
        break;
      }
      case 'star': {
        const targets = this.enemies.filter((e) => e.state !== 'dead').sort((a, b) => dist2(a, p) - dist2(b, p));
        const n = POWER.star.n[k];
        for (let i = 0; i < n; i++) {
          const a = angle + (i - (n - 1) / 2) * 0.4;
          const orb = new Orb(this.stage.scene, 0xffe08a, 0.1, 1.3, TEX.star);
          this.shots.push({ orb, x: p.x, z: p.z, vx: Math.sin(a) * 8, vz: Math.cos(a) * 8, life: 2.6, dmg: POWER.star.dmg[k], hostile: false, r: 0.5, target: targets.length ? targets[i % targets.length] : null, speed: 13 });
        }
        break;
      }
      case 'death':
        this.reap(angle, POWER.death.dmg[k]);
        break;
      case 'sun':
        this.flare(POWER.sun.r[k], POWER.sun.dmg[k]);
        break;
      case 'moon': {
        const n = POWER.moon.waves[k];
        for (let i = 0; i < n; i++) this.crescent(angle + (i / n) * Math.PI * 2, POWER.moon.dmg[k]);
        this.fx.light(p.x, 1.5, p.z, 0x9ad0ff, 30, 0.4, 10);
        break;
      }
      case 'strength':
        this.leap(t.x, t.z, POWER.strength.r[k], POWER.strength.dmg[k]);
        break;
      case 'hanged':
        this.suspend(POWER.hanged.r[k], POWER.hanged.time[k]);
        break;
      case 'wheel':
        p.wheel = POWER.wheel.time;
        p.wheelRank = c.rank;
        this.fx.shock(p.x, p.z, 2.6, 0xf2b134, 0.4);
        break;
    }
    return true;
  }

  /** Death: the hero's shade dashes through the crowd. The hero stays put. */
  private reap(angle: number, dmg: number): void {
    const p = this.p;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const hit = new Set<Enemy | Boss>();
    const sx = p.x;
    const sz = p.z;
    let d = 0;
    let ghost = 0;
    this.fx.slash(sx, 1, sz, angle, 2.5, 1.2, 0xb080ff, false, 1.2);
    this.fx.add(new THREE.Object3D(), 0.24, (_k, dt) => {
      d += (POWER.death.len / 0.24) * dt;
      const x = sx + dx * d;
      const z = sz + dz * d;
      if (d >= ghost) {
        ghost += 1.8;
        this.fx.ghost(this.hero.root, 0xb080ff, x, 0, z, angle);
      }
      for (const e of this.enemies) {
        if (e.state === 'dead' || hit.has(e) || Math.hypot(e.x - x, e.z - z) > e.r + 1.3) continue;
        hit.add(e);
        if (e.hp < e.max * POWER.death.execute) this.damageEnemy(e, Math.ceil(e.hp) + 1, dx, dz, 0xb080ff, 'REAPED');
        else this.damageEnemy(e, dmg, dx, dz, 0xb080ff);
      }
      const b = this.boss;
      if (b && this.bossTargetable() && !hit.has(b) && Math.hypot(b.x - x, b.z - z) < 2.6) {
        hit.add(b);
        this.damageBoss(dmg, 0xb080ff);
      }
    });
  }

  private flare(r: number, dmg: number): void {
    const p = this.p;
    this.fx.shock(p.x, p.z, r + 0.2, 0xffb040, 0.5);
    this.fx.shock(p.x, p.z, r * 0.7, 0xffe0a0, 0.35);
    this.fx.light(p.x, 2.5, p.z, 0xffc060, 90, 0.7, 20);
    this.fx.burst(p.x, 1, p.z, 0xffc060, 60, 8, 3, 3);
    this.stage.post.grade.uniforms.flash.value = 0.08;
    this.stage.addShake(0.3);
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d > r + e.r) continue;
      e.burn = 4;
      this.damageEnemy(e, dmg, (e.x - p.x) / (d || 1), (e.z - p.z) / (d || 1), 0xffb040, undefined, true, 7);
    }
    const b = this.boss;
    if (b && this.bossTargetable() && Math.hypot(b.x - p.x, b.z - p.z) < r + 1.7) this.damageBoss(dmg, 0xffb040);
    for (const br of this.level.braziers) if (!br.lit && Math.hypot(br.x - p.x, br.z - p.z) < 8) this.level.lightBrazier(br);
    this.breakPropsNear(p.x, p.z, r);
  }

  private crescent(angle: number, dmg: number): void {
    const ax = Math.sin(angle);
    const az = Math.cos(angle);
    const mat = additive(hdr(0x9ad0ff, 1.5), TEX.glow);
    const mesh = new THREE.Mesh(arcGeometry(1.0, 2.2, 1.15), mat);
    let x = this.p.x;
    let z = this.p.z;
    mesh.position.set(x, 0.9, z);
    mesh.rotation.y = angle;
    const hit = new Set<Enemy | Boss>();
    this.fx.add(mesh, 1.0, (k, dt) => {
      x += ax * 15 * dt;
      z += az * 15 * dt;
      mesh.position.set(x, 0.9, z);
      mat.opacity = Math.min(1, k * 3);
      if (Math.random() < 0.7) this.fx.burst(x + ax * 1.5, 0.6, z + az * 1.5, 0x9ad0ff, 1, 1, 1, 2.5, 0);
      for (const e of this.enemies) {
        if (e.state === 'dead' || hit.has(e)) continue;
        if (Math.hypot(e.x - (x + ax * 1.6), e.z - (z + az * 1.6)) < 2.0 + e.r) {
          hit.add(e);
          e.slow = 3;
          this.damageEnemy(e, dmg, ax, az, 0x9ad0ff);
        }
      }
      const b = this.boss;
      if (b && this.bossTargetable() && !hit.has(b) && Math.hypot(b.x - x, b.z - z) < 3) {
        hit.add(b);
        this.damageBoss(dmg, 0x9ad0ff);
      }
    });
  }

  /** Strength: the hero's shade leaps and crashes down. The hero stays put. */
  private leap(tx: number, tz: number, r: number, dmg: number): void {
    const sx = this.p.x;
    const sz = this.p.z;
    const face = Math.atan2(tx - sx, tz - sz);
    const ring = this.fx.ring(tx, tz, r, 0xff9a60, 0.5);
    // The ring rides along, so clearing the effects also clears it.
    const ride = new THREE.Group();
    ride.add(ring.mesh);
    let ghost = 1;
    this.fx.add(ride, 0.45, (k) => {
      if (k <= ghost) {
        ghost = k - 0.17;
        const t = 1 - k;
        this.fx.ghost(this.hero.root, 0xff9a60, sx + (tx - sx) * t, Math.sin(t * Math.PI) * 2.8, sz + (tz - sz) * t, face);
      }
      if (k > 0) return;
      this.fx.endRing(ring);
      this.slam(tx, tz, r, dmg);
    });
  }

  private slam(x: number, z: number, r: number, dmg: number): void {
    this.fx.shock(x, z, r + 0.2, 0xff9a60, 0.45);
    this.fx.shock(x, z, r * 0.65, 0xffd0a0, 0.3);
    this.fx.scorch(x, z, r * 0.6);
    this.fx.burst(x, 0.2, z, 0xc0a080, 40, 7, 3, 0.9);
    this.fx.burst(x, 0.2, z, 0xff9a60, 24, 6, 4, 2.5);
    this.fx.light(x, 1.5, z, 0xff9a60, 50, 0.4, 12);
    this.stage.addShake(0.4);
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d > r + e.r) continue;
      e.stun = 1.3;
      this.damageEnemy(e, dmg, (e.x - x) / (d || 1), (e.z - z) / (d || 1), 0xff9a60, undefined, true, 9);
    }
    const b = this.boss;
    if (b && this.bossTargetable() && Math.hypot(b.x - x, b.z - z) < r + 1.7) this.damageBoss(dmg, 0xff9a60);
    this.breakPropsNear(x, z, r);
  }

  private suspend(r: number, time: number): void {
    const p = this.p;
    this.fx.shock(p.x, p.z, r, 0x70f0d8, 0.5);
    this.fx.light(p.x, 2, p.z, 0x70f0d8, 50, 0.6, 14);
    for (const e of this.enemies) {
      if (e.state === 'dead' || Math.hypot(e.x - p.x, e.z - p.z) > r + e.r) continue;
      e.suspend = time;
      if (e.ring) {
        this.fx.endRing(e.ring);
        e.ring = null;
      }
      e.state = 'recover';
      e.t = 0;
      if (!e.rope) {
        e.rope = new THREE.Mesh(ropeGeo, ropeMat);
        e.rope.position.y = e.rig.height + 3;
        e.rig.root.add(e.rope);
      }
      this.fx.burst(e.x, 1, e.z, 0x70f0d8, 8, 1.5, 2, 2.5, 0);
    }
    const b = this.boss;
    if (b && this.bossTargetable() && Math.hypot(b.x - p.x, b.z - p.z) < r + 2) {
      b.exposed = time;
      this.floater(b.x, 5.5, b.z, 'EXPOSED', '#70f0d8', true);
    }
  }

  private makeWheel(): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: hdr(0xf2b134, 2.5) });
    for (let k = 0; k < POWER.wheel.blades[MAX_RANK - 1]; k++) {
      const arm = new THREE.Group();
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
    const n = POWER.wheel.blades[p.wheelRank - 1];
    const dmg = POWER.wheel.dmg[p.wheelRank - 1];
    g.position.set(p.x, 1.0, p.z);
    g.rotation.y = p.wheelAngle;
    g.children.forEach((arm, k) => {
      arm.visible = k < n;
      arm.rotation.y = (k / n) * Math.PI * 2;
      arm.children[0].rotation.x += dt * 20;
    });
    for (let k = 0; k < n; k++) {
      const a = p.wheelAngle + (k / n) * Math.PI * 2;
      // Arm rotation about y maps local +x to (cos a, -sin a).
      const bx = p.x + Math.cos(a) * 2.4;
      const bz = p.z - Math.sin(a) * 2.4;
      if (Math.random() < 0.4) this.fx.burst(bx, 1, bz, 0xf2b134, 1, 0.5, 0.5, 2, 0);
      for (const e of this.enemies) {
        if (e.state === 'dead' || this.time < e.wheelHit) continue;
        if (Math.hypot(e.x - bx, e.z - bz) < e.r + 0.7) {
          e.wheelHit = this.time + 0.3;
          this.damageEnemy(e, dmg, Math.cos(a + Math.PI / 2), -Math.sin(a + Math.PI / 2), 0xf2b134);
        }
      }
      const b = this.boss;
      if (b && this.bossTargetable() && this.time >= b.wheelHit && Math.hypot(b.x - bx, b.z - bz) < 2.2) {
        b.wheelHit = this.time + 0.3;
        this.damageBoss(dmg, 0xf2b134);
      }
    }
  }

  // ---------------------------------------------------------------- enemies

  private damageEnemy(e: Enemy, dmg: number, kx: number, kz: number, color: number, label?: string, heavy = false, knock = 4): void {
    if (e.state === 'dead') return;
    if (e.suspend > 0) dmg = Math.round(dmg * 1.5);
    e.hp -= dmg;
    e.flash = 0.12;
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
    this.fx.burst(e.x, 1.0, e.z, e.kind === 'skeleton' || e.kind === 'brute' ? 0xd8ccb0 : 0x8a1a10, 5, 3, 2, e.kind === 'skeleton' || e.kind === 'brute' ? 0.9 : 1.2);
    this.fx.burst(e.x, 1.0, e.z, color, 3, 3, 2, 2.5);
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
    this.fx.burst(e.x, 0.8, e.z, bony ? 0xd8ccb0 : 0x6a1a10, 16, 4, 3, 0.9);
    this.fx.burst(e.x, 1.2, e.z, bony ? 0x9ac0ff : 0xff6a2a, 10, 2, 3, 2.5, 2);
    if (willRise) {
      e.ring = this.fx.ring(e.x, e.z, e.r + 0.7, 0xb080ff);
      return;
    }
    if (this.won) return;
    if (e.elite) this.eliteFalls(e);
    else {
      this.gems.drop(e.x, e.z, RUN.xp[e.kind]);
      if (Math.random() < RUN.heartChance) this.dropHeart(e.x, e.z);
    }
  }

  /** The dungeon loses the card the elite carried, and you hold it at rank 1. */
  private eliteFalls(e: Enemy): void {
    const id = e.carries;
    this.removeMarker(e);
    this.fx.shock(e.x, e.z, 4, id ? CARDS[id].hex : 0xf2b134, 0.6);
    this.fx.burst(e.x, 1.2, e.z, id ? CARDS[id].hex : 0xf2b134, 50, 5, 6, 3);
    this.gems.drop(e.x, e.z, RUN.eliteXp);
    this.dropHeart(e.x + 1, e.z);
    if (!id) {
      this.hud.announce('The elite falls', '');
      return;
    }
    e.carries = null;
    this.dungeon = this.dungeon.filter((c) => c !== id);
    this.gain(id);
    this.dungeonChanged();
    this.hud.announce(`${CARDS[id].name} is yours`, `${CARDS[id].skill} · the dungeon loses it`);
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
    if (!this.cursed('tower') || this.won) return;
    if (this.boss && !this.bossTargetable()) return;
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
      this.strikes.push({ x, z, r: CURSE.stormR, dmg: 1, delay: CURSE.stormDelay + k * 0.25, ring: this.fx.ring(x, z, CURSE.stormR, 0xc060ff), kind: 'storm', orb: null });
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
    if (c.lineOfSight(e.x, e.z, p.x, p.z)) return [(p.x - e.x) / (d || 1), (p.z - e.z) / (d || 1)];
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
    this.updateFlow();
    const p = this.p;
    for (const e of this.enemies) {
      e.flash = Math.max(0, e.flash - dt);
      setFlash(e.rig, e.flash > 0 ? e.flash / 0.12 : e.burn > 0 && Math.sin(this.time * 20) > 0.6 ? 0.3 : 0, e.flash > 0 ? 0xffffff : 0xff6a10);
      if (e.state === 'dead') {
        e.dead += dt;
        if (e.reviveT > 0) {
          e.reviveT -= dt;
          if (e.reviveT <= 0) this.reviveEnemy(e);
        }
        this.poseEnemy(e);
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
      if (e.burns) this.leaveTrail(e.trail, e.x, e.z, 0.6);
      this.poseEnemy(e);
    }
    // Clear out long-dead bodies.
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state === 'dead' && e.reviveT <= 0 && e.dead > 2.4) {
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
    const haste = this.hasteK(e.haste, e.x, e.z, dt);
    const walk = (dx: number, dz: number, base: number) => {
      const sp = base * haste;
      const [nx, nz] = this.moveCircle(e.x, e.z, dx * sp * dt * slowK, dz * sp * dt * slowK, e.r);
      e.x = nx;
      e.z = nz;
      e.phase += dt * sp * 2.6 * slowK;
    };
    const p = this.p;
    switch (e.kind) {
      case 'skeleton':
      case 'brute': {
        const brute = e.kind === 'brute';
        const reach = brute ? 2.6 : 1.8;
        if (e.state === 'chase') {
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
        if (e.state === 'chase') {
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
        if (e.state === 'chase') {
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

  private poseEnemy(e: Enemy): void {
    const r = e.rig;
    r.root.position.set(e.x, 0, e.z);
    r.root.rotation.y = e.face;
    if (e.state === 'dead') {
      // Falls back; if the dungeon holds Death, gets up again at the end of the wait.
      const k = Math.min(1, e.dead / 0.35, e.reviveT > 0 ? e.reviveT / 0.35 : 1);
      r.root.rotation.x = -k * Math.PI * 0.5;
      r.root.position.y = Math.max(-1.2, -Math.max(0, e.dead - 1.1) * 1.1) + k * 0.15;
      r.shadow.visible = false;
      return;
    }
    const t = this.time;
    const moving = e.state === 'chase' ? 1 : 0;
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
    if (e.marker) {
      e.marker.position.set(e.x, 0, e.z);
      if (e.marker.children[1]) e.marker.children[1].position.y = e.rig.height + 1.25 + Math.sin(t * 2.5) * 0.12;
    }
  }

  // ---------------------------------------------------------------- projectiles and strikes

  private updateShots(dt: number): void {
    const p = this.p;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      if (!s.hostile) {
        if (!s.target || s.target.state === 'dead') {
          s.target = null;
          for (const e of this.enemies) if (e.state !== 'dead' && (!s.target || dist2(e, s) < dist2(s.target, s))) s.target = e;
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
        this.stage.addShake(0.3);
        this.stage.post.grade.uniforms.flash.value = 0.05;
        for (const e of this.enemies) {
          if (e.state === 'dead') continue;
          const d = Math.hypot(e.x - s.x, e.z - s.z);
          if (d < s.r + e.r) {
            e.stun = Math.max(e.stun, 0.7);
            this.damageEnemy(e, s.dmg, (e.x - s.x) / (d || 1), (e.z - s.z) / (d || 1), 0x9fc0ff, undefined, true, 5);
          }
        }
        const b = this.boss;
        if (b && this.bossTargetable() && Math.hypot(b.x - s.x, b.z - s.z) < s.r + 1.6) this.damageBoss(s.dmg, 0x9fc0ff);
        for (const br of this.level.braziers) if (!br.lit && Math.hypot(br.x - s.x, br.z - s.z) < s.r + 0.5) this.level.lightBrazier(br);
        this.breakPropsNear(s.x, s.z, s.r);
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
      if (!w.hit && Math.abs(d - w.r) < 0.55) {
        if (p.dodgeT <= 0 && p.iframes <= 0) {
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

  // ---------------------------------------------------------------- boss

  private bossTargetable(): boolean {
    const b = this.boss;
    return !!b && b.state !== 'rising' && b.state !== 'dying';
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
      this.won = true;
      this.gems.clear();
      b.hp = 0;
      b.state = 'dying';
      b.t = 0;
      if (b.ring) this.fx.endRing(b.ring);
      b.ring = null;
      b.lane?.removeFromParent();
      b.lane = null;
      for (const e of this.enemies) if (!this.gone(e)) this.killEnemy(e, true);
      for (const s of this.shots) if (s.hostile) s.life = 0;
    }
  }

  /** Drop whatever he was doing and call imps. */
  private bossSummonNow(b: Boss): void {
    b.state = 'windup';
    b.pattern = 'summon';
    b.t = 0;
    if (b.ring) this.fx.endRing(b.ring);
    b.ring = null;
    b.lane?.removeFromParent();
    b.lane = null;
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
        const mid = this.crypt.start;
        const haste = this.hasteK(b.haste, b.x, b.z, dt);
        if (dist > 6.5) {
          const nx = b.x + Math.sin(b.face) * 1.8 * speedK * haste * dt;
          const nz = b.z + Math.cos(b.face) * 1.8 * speedK * haste * dt;
          if (Math.hypot(nx - mid.x, nz - mid.z) < CLEAR_R) {
            b.x = nx;
            b.z = nz;
            walk = 1;
          }
        }
        if (b.t > (b.phase2 ? 0.7 : 1.2)) this.nextPattern(b);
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
          this.hud.announce('The Devil falls', 'The chains go slack');
        }
        if (b.t > 3.2 && this.state === 'play') {
          m.root.visible = false;
          this.ending();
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
        if (dist2(p, b) < 4.8 * 4.8) this.hurtPlayer(2, b.x, b.z);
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
        if (along > 0 && along < 21 && across < 1.4 + HERO_R) this.hurtPlayer(2, b.x, b.z);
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
          this.strikes.push({ x, z, r: 1.8, dmg: 1, delay, ring: this.fx.ring(x, z, 1.8, 0xff3a1a), kind: 'meteor', orb });
        }
        this.fx.shock(b.x, b.z, 6, 0xff3a1a, 0.6);
        break;
      }
      case 'summon': {
        b.summonCd = 18;
        this.stage.addShake(0.6);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + Math.random();
          const x = b.x + Math.cos(a) * 7;
          const z = b.z + Math.sin(a) * 7;
          const spot = this.crypt.nearestFloor(x, z);
          this.fx.burst(spot.x, 0.5, spot.z, 0xff3a1a, 30, 3, 5, 3);
          this.fx.shock(spot.x, spot.z, 1.5, 0xff3a1a);
          this.addEnemy('imp', spot.x, spot.z);
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- debug hooks

  /** Gives you a card, or a rank if you hold it. Ignored if the dungeon holds it. */
  giveCard(id: CardId): void {
    if (!this.cursed(id)) this.gain(id);
  }

  /** Gives the dungeon a card nobody holds. */
  giveDungeon(id: CardId): void {
    if (this.unowned().includes(id)) this.dungeonTakes(id);
  }

  /** Kills everything but the Devil, for good. */
  killAll(): void {
    for (const e of this.enemies) if (!this.gone(e)) this.killEnemy(e, true);
  }

  /** Jumps the clock: skipped elites do not come. gotoTime(299) is just before the Devil. */
  gotoTime(seconds: number): void {
    this.runTime = seconds;
    this.elites = Math.floor(seconds / RUN.eliteEvery);
  }

  /** What is on the field, for performance checks. */
  stats(): Record<string, number> {
    return {
      alive: this.enemies.filter((e) => !this.gone(e)).length, bodies: this.enemies.length, gems: this.gems.list.length,
      fires: this.fires.length, shots: this.shots.length, calls: this.stage.renderer.info.render.calls,
      geometries: this.stage.renderer.info.memory.geometries, textures: this.stage.renderer.info.memory.textures,
    };
  }
}

function dist2(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}
