// Game state and loop for the HD-2D prototype: one domain, The Falling Keep.
// Logic runs in dungeon pixel units (16 px = 1 tile = 1 world unit); rendering is in world units.
import * as THREE from 'three';
import { frame, sheetNormal, sheetTex, uvRect } from '../assets';
import { DEFAULT_GEN, Dungeon, generateDungeon, poisson } from '../gen/dungeon';
import { RNG } from '../gen/rng';
import { Input } from '../input';
import { Effects, hdr, Orb, Ring } from '../render/effects';
import { FX } from '../render/pixel';
import { Sprite3D } from '../render/sprite';
import { KEEP_LOOK, Stage, WORLD_LOOK } from '../render/stage';
import { WorldBoss } from '../render/worldBoss';
import { cardCanvas, CardView, Hud } from '../ui/hud';

const PX = 1 / 16;
const W = (v: number) => v * PX;

type Kind = 'husk' | 'caster' | 'stalker' | 'boss';

/** Floors of the keep before The World. */
export const BOSS_FLOOR = 4;
const STATS: Record<Kind, { hp: number; speed: number; r: number; base: string; blob: number }> = {
  husk: { hp: 34, speed: 34, r: 5, base: 'skelet', blob: 0.8 },
  caster: { hp: 24, speed: 28, r: 5, base: 'orc_shaman', blob: 0.8 },
  stalker: { hp: 26, speed: 60, r: 5, base: 'imp', blob: 0.7 },
  boss: { hp: 1000, speed: 26, r: 20, base: 'skelet', blob: 0.01 },
};

interface Enemy {
  kind: Kind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  sprite: Sprite3D;
  state: 'idle' | 'chase' | 'windup' | 'falling' | 'dead';
  t: number;
  cd: number;
  kx: number;
  ky: number;
  flash: number;
  aggro: boolean;
  strafe: number;
  faceX: number;
  moving: boolean;
  bar: THREE.Group;
  barFill: THREE.Mesh;
  fallY: number;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  life: number;
  owner: 'player' | 'enemy';
  orb: Orb;
  homing?: Enemy | null;
  spin: number;
  hit?: Set<Enemy>;
}

type BossMode = 'rest' | 'orbit' | 'continents' | 'axis' | 'turn';
interface BossState {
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
  dirX: number;
  dirY: number;
  windTotal: number;
}
const PATTERN_NAMES: Record<BossMode, string> = { rest: '', turn: 'The World turns', orbit: 'Orbit', continents: 'Continents', axis: 'Axis' };
const READINGS: [string, string, string][] = [
  ['Your past was struck down in a single night, and you never built on those ruins.', 'Now, everything you lean on is cracking.', 'What falls next will set you free.'],
  ['Long ago, you followed a light no one else could see.', 'Today you are healing, slowly, under an open sky.', 'Hope will find you, and it will not ask permission.'],
  ['Something in you ended a long time ago.', 'You are shedding a life you have outgrown.', 'An ending waits, and behind it, a door.'],
];

interface Pending {
  t: number;
  fn: () => void;
}

const CARDS: (CardView & { cd: number })[] = [
  { key: 'Q', name: 'The Tower', skill: 'Lightning', numeral: 'XVI', color: '#e4472c', glyph: 'bolt', cd: 5 },
  { key: 'E', name: 'The Star', skill: 'Homing Stars', numeral: 'XVII', color: '#6b8ff2', glyph: 'star', cd: 4 },
  { key: 'R', name: 'Death', skill: 'Reaping Dash', numeral: 'XIII', color: '#8a8f8c', glyph: 'skull', cd: 5 },
];

export class Game {
  stage: Stage;
  input: Input;
  fx: Effects;
  hud: Hud;
  d!: Dungeon;
  seed = 1;
  depth = 1;
  rng = new RNG(1);

  // Player
  px = 0;
  py = 0;
  hp = 10;
  maxHp = 10;
  inv = 0;
  dodgeT = 0;
  dodgeCd = 0;
  dashX = 0;
  dashY = 0;
  atkCd = 0;
  swingT = 0;
  swingDir = 1;
  reapT = 0;
  reapHit = new Set<Enemy>();
  falling = 0;
  god = false;
  player!: Sprite3D;
  sword!: Sprite3D;
  cds = [0, 0, 0];
  aim = new THREE.Vector3();

  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  pending: Pending[] = [];
  rings: Ring[] = [];
  hitStop = 0;
  time = 0;
  state: 'title' | 'play' | 'dead' | 'clear' | 'ending' | 'won' = 'title';
  isBoss = false;
  boss: Enemy | null = null;
  private bossVis: WorldBoss | null = null;
  private bs: BossState | null = null;
  private lane: THREE.Mesh | null = null;
  private runTime = 0;
  private endingTimers: Pending[] = [];
  private kills = 0;
  paused = false;
  private flow: Int32Array = new Int32Array(0);
  private flowT = 0;
  private last = performance.now();

  // Tower trial
  private collapseDist: Int32Array = new Int32Array(0);
  private collapsed = new Uint8Array(0);
  private front = -99;
  private trialT = 0;
  private fallingTiles: { mesh: THREE.Mesh; vy: number; spin: THREE.Vector3; life: number }[] = [];
  private cliffs = new Map<number, THREE.Mesh[]>();
  private warnTiles = new Map<number, THREE.Mesh>();
  private tileGeo!: THREE.BufferGeometry;
  private cliffGeo!: THREE.BufferGeometry;
  private tileMat!: THREE.MeshStandardMaterial;
  private cliffMat!: THREE.MeshStandardMaterial;
  private warnMat!: THREE.MeshBasicMaterial;
  private exitGroup = new THREE.Group();
  private exitLight!: THREE.PointLight;

  constructor(host: HTMLElement, hudRoot: HTMLElement) {
    this.stage = new Stage(host);
    this.input = new Input(this.stage.renderer.domElement);
    this.fx = new Effects(this.stage.scene);
    this.hud = new Hud(hudRoot);
    this.hud.setCards(CARDS);
    this.buildSharedGeo();
    this.newLevel(Math.floor(Math.random() * 1e9));
    this.showTitle();
    hudRoot.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).classList.contains('go')) this.onOverlayGo();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this.state !== 'play') this.onOverlayGo();
    });
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused) this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private buildSharedGeo(): void {
    // A floor tile as a thin slab, for the tiles that fall away.
    const [u0, v0, u1, v1] = uvRect(frame('floor_1'));
    const box = new THREE.BoxGeometry(1, 0.4, 1);
    const uv = box.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
    this.tileGeo = box;
    this.tileMat = new THREE.MeshStandardMaterial({ map: sheetTex, normalMap: sheetNormal, roughness: 0.85, color: 0xe8d8d0 });
    // Cliff face: brick texture, 1 wide and 3 deep.
    const wm = uvRect(frame('wall_mid'));
    const cliff = new THREE.PlaneGeometry(1, 3);
    cliff.translate(0, -1.5, 0);
    const cuv = cliff.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) ? wm[2] : wm[0], cuv.getY(i) ? wm[3] : wm[3] - (wm[3] - wm[1]) * 3);
    this.cliffGeo = cliff;
    this.cliffMat = new THREE.MeshStandardMaterial({ map: sheetTex, normalMap: sheetNormal, roughness: 0.9, color: 0x9a8a90 });
    this.warnMat = new THREE.MeshBasicMaterial({ color: hdr(0xff5a20, 1.2), transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending });
  }

  // ---------------------------------------------------------------- flow

  private showTitle(): void {
    this.state = 'title';
    this.hud.showOverlay(`
      <div>
        <h1>The Spread</h1>
        <h2>HD-2D prototype · The Falling Keep</h2>
        <p>The Tower is drawn. The keep is coming down behind you.<br/>Reach the stairs before the floor gives way. Three floors down, The World is waiting.</p>
        <p style="opacity:.7">WASD move · click attack · SPACE dodge · Q Lightning · E Homing Stars · R Reaping Dash</p>
        <div class="go">Enter the keep</div>
      </div>`);
  }

  private onOverlayGo(): void {
    if (this.state === 'title') {
      this.state = 'play';
      this.hud.hideOverlay();
      this.hud.announce('The Falling Keep', 'XVI · The Tower');
    } else if (this.state === 'dead' || this.state === 'won') {
      const won = this.state === 'won';
      this.hp = this.maxHp;
      this.depth = 1;
      this.runTime = 0;
      this.kills = 0;
      if (won) {
        this.newLevel(Math.floor(Math.random() * 1e9));
        this.state = 'play';
        this.hud.hideOverlay();
        this.hud.announce('The Falling Keep', 'A new reading begins');
        return;
      }
      this.newLevel(Math.floor(Math.random() * 1e9));
      this.state = 'play';
      this.hud.hideOverlay();
      this.hud.announce('The Falling Keep', 'The Fool walks again');
    } else if (this.state === 'clear') {
      this.depth++;
      this.hp = Math.min(this.maxHp, this.hp + 4);
      this.newLevel(Math.floor(Math.random() * 1e9));
      this.state = 'play';
      this.hud.hideOverlay();
      if (this.isBoss) this.hud.announce('The World', 'XXI · reversed. The last card.');
      else this.hud.announce(`The Falling Keep`, `Floor ${this.depth}`);
    }
  }

  newLevel(seed: number): void {
    this.seed = seed;
    this.rng = new RNG(seed);
    this.isBoss = this.depth >= BOSS_FLOOR;
    this.d = this.isBoss
      ? generateDungeon(seed, { ...DEFAULT_GEN, mode: 'arena', cols: 56, rows: 50, arenaRadius: 17 })
      : generateDungeon(seed, { ...DEFAULT_GEN, cols: 70, rows: 54 });
    this.stage.build(this.d, seed, this.isBoss ? WORLD_LOOK : KEEP_LOOK);
    this.px = this.d.start.x;
    this.py = this.d.start.y;
    this.inv = 0;
    this.dodgeT = 0;
    this.reapT = 0;
    this.falling = 0;
    this.cds = [0, 0, 0];
    this.time = 0;
    if (this.player) this.player.destroy();
    if (this.sword) this.sword.destroy();
    this.player = new Sprite3D(this.stage.scene, 'elf_m_idle_anim_f0', { emissive: 0.12 });
    this.sword = new Sprite3D(this.stage.scene, 'weapon_regular_sword', { blob: 0.01, emissive: 0.2 });
    for (const e of this.enemies) this.removeEnemy(e);
    this.enemies = [];
    for (const b of this.bullets) b.orb.destroy();
    this.bullets = [];
    this.pending = [];
    this.endingTimers = [];
    for (const r of this.rings) if (!r.done) this.fx.endRing(r);
    this.rings = [];
    this.stage.snap(W(this.px), W(this.py));
    this.flow = new Int32Array(this.d.cols * this.d.rows);
    this.bossVis?.destroy();
    this.bossVis = null;
    this.boss = null;
    this.bs = null;
    this.lane?.removeFromParent();
    this.lane = null;
    this.setupTrial();
    if (this.isBoss) {
      this.exitGroup.removeFromParent();
      this.spawnBoss();
      this.hud.setDomain('The World, reversed', 'XXI · the last card');
      this.hud.setObjective('Right the World');
    } else {
      this.spawnEnemies();
      this.buildExit();
      this.hud.setDomain('The Falling Keep', `XVI · The Tower · floor ${this.depth}`);
      this.hud.setBoss(null);
    }
    this.hud.clearFloaters();
    this.hud.setHp(this.hp, this.maxHp);
  }

  private spawnEnemies(): void {
    const d = this.d;
    const pts = poisson(this.rng, d.width, d.height, 46);
    const startCell = d.cellIndex(d.start.x, d.start.y);
    const dist = d.bfs(startCell);
    let n = 0;
    const max = 20 + this.depth * 4;
    for (const p of pts) {
      if (n >= max) break;
      if (!d.circleOpen(p.x, p.y, 6)) continue;
      const di = dist[d.cellIndex(p.x, p.y)];
      if (di < 12) continue;
      const roll = this.rng.next();
      const kind: Kind = roll < 0.5 ? 'husk' : roll < 0.78 ? 'caster' : 'stalker';
      this.spawnEnemy(kind, p.x, p.y);
      n++;
    }
  }

  spawnEnemy(kind: Kind, x: number, y: number): Enemy {
    const st = STATS[kind];
    const hpMul = kind === 'boss' ? 1 : 1 + (this.depth - 1) * 0.15;
    const sprite = new Sprite3D(this.stage.scene, `${st.base}_idle_anim_f0`, { blob: st.blob, emissive: 0.06 });
    sprite.play(`${st.base}_idle_anim`, 6);
    const bar = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.09), new THREE.MeshBasicMaterial({ color: 0x120a10, depthWrite: false, transparent: true, opacity: 0.8 }));
    const fillGeo = new THREE.PlaneGeometry(0.76, 0.055);
    fillGeo.translate(0.38, 0, 0);
    const barFill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: hdr(0xe03a3a, 1.2), depthWrite: false, transparent: true }));
    barFill.position.set(-0.38, 0, 0.001);
    bar.add(bg, barFill);
    bar.visible = false;
    bar.renderOrder = 5;
    this.stage.scene.add(bar);
    const e: Enemy = {
      kind,
      x,
      y,
      r: st.r,
      hp: st.hp * hpMul,
      maxHp: st.hp * hpMul,
      speed: st.speed,
      sprite,
      state: 'idle',
      t: 0,
      cd: 0.5 + Math.random(),
      kx: 0,
      ky: 0,
      flash: 0,
      aggro: false,
      strafe: Math.random() < 0.5 ? -1 : 1,
      faceX: 1,
      moving: false,
      bar,
      barFill,
      fallY: 0,
    };
    this.enemies.push(e);
    return e;
  }

  private removeEnemy(e: Enemy): void {
    e.sprite.destroy();
    e.bar.removeFromParent();
  }

  private buildExit(): void {
    this.exitGroup.removeFromParent();
    this.exitGroup = new THREE.Group();
    const ex = W(this.d.exit.x);
    const ez = W(this.d.exit.y);
    // Stairs going down, a column of light, and a real light.
    const stairs = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: sheetTex.clone(), roughness: 0.8 }),
    );
    const st = frame('floor_stairs');
    const tex = (stairs.material as THREE.MeshStandardMaterial).map!;
    tex.repeat.set(st.w / 512, st.h / 512);
    tex.offset.set(st.x / 512, 1 - (st.y + st.h) / 512);
    tex.needsUpdate = true;
    stairs.position.set(ex, 0.01, ez);
    stairs.scale.set(1.6, 1, 1.6);
    const beamMat = new THREE.MeshBasicMaterial({ map: FX.shaft, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7, fog: false });
    beamMat.color.copy(hdr(0xffd890, 1.6));
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 7), beamMat);
    beam.position.set(ex, 3.3, ez);
    beam.rotation.x = Math.PI;
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: FX.ring, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: hdr(0xffc860, 2) }),
    );
    ring.position.set(ex, 0.03, ez);
    ring.scale.set(2.4, 1, 2.4);
    ring.userData.spin = true;
    this.exitLight = new THREE.PointLight(0xffc870, 14, 9, 1.5);
    this.exitLight.position.set(ex, 1.6, ez + 0.4);
    this.exitGroup.add(stairs, beam, ring, this.exitLight);
    this.stage.scene.add(this.exitGroup);
  }

  // ---------------------------------------------------------------- trial: the keep collapses

  private setupTrial(): void {
    for (const t of this.fallingTiles) t.mesh.removeFromParent();
    this.fallingTiles = [];
    for (const list of this.cliffs.values()) for (const m of list) m.removeFromParent();
    this.cliffs.clear();
    for (const m of this.warnTiles.values()) m.removeFromParent();
    this.warnTiles.clear();
    const d = this.d;
    this.collapseDist = d.bfs(d.cellIndex(d.start.x, d.start.y));
    this.collapsed = new Uint8Array(d.cols * d.rows);
    this.front = -99;
    this.trialT = 0;
  }

  private collapseRate(): number {
    return 2.2 + (this.depth - 1) * 0.35;
  }

  private updateTrial(dt: number): void {
    if (this.isBoss) return;
    const d = this.d;
    this.trialT += dt;
    const delay = 5;
    const rate = this.collapseRate();
    this.front = (this.trialT - delay) * rate;
    const warnAhead = rate * 1.1;
    const exitDist = this.collapseDist[d.cellIndex(d.exit.x, d.exit.y)];
    if (this.trialT < delay) this.hud.setObjective(`The keep will fall in ${Math.ceil(delay - this.trialT)}…`);
    else this.hud.setObjective('Reach the stairs before the floor gives way');
    if (this.trialT >= delay && this.trialT - dt < delay) {
      this.hud.message('The keep is falling!');
      this.stage.addShake(0.5);
    }
    if (this.front < -1) return;
    const cols = d.cols;
    // Rumble.
    if (Math.random() < dt * 3) this.stage.addShake(0.08);
    for (let i = 0; i < this.collapseDist.length; i++) {
      const di = this.collapseDist[i];
      if (di < 0 || this.collapsed[i]) continue;
      if (di >= exitDist - 1) continue; // the stairs never fall
      if (di <= this.front) {
        this.dropCell(i % cols, (i / cols) | 0);
      } else if (di <= this.front + warnAhead && !this.warnTiles.has(i)) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.warnMat.clone());
        m.position.set((i % cols) + 0.5, 0.025, ((i / cols) | 0) + 0.5);
        m.renderOrder = 2;
        this.stage.scene.add(m);
        this.warnTiles.set(i, m);
      }
    }
    for (const [i, m] of this.warnTiles) {
      const di = this.collapseDist[i];
      const k = 1 - Math.max(0, Math.min(1, (di - this.front) / warnAhead));
      (m.material as THREE.MeshBasicMaterial).opacity = k * (0.25 + 0.2 * Math.sin(this.time * 18 + i));
      m.position.y = 0.025 + Math.sin(this.time * 40 + i) * 0.01 * k;
    }
  }

  private dropCell(cx: number, cy: number): void {
    const d = this.d;
    const cols = d.cols;
    const i = cy * cols + cx;
    this.collapsed[i] = 1;
    this.stage.level.dropFloor(cx, cy);
    const w = this.warnTiles.get(i);
    if (w) {
      w.removeFromParent();
      (w.material as THREE.Material).dispose();
      this.warnTiles.delete(i);
    }
    // The slab falls.
    const slab = new THREE.Mesh(this.tileGeo, this.tileMat);
    slab.position.set(cx + 0.5, -0.2, cy + 0.5);
    slab.castShadow = true;
    this.stage.scene.add(slab);
    this.fallingTiles.push({ mesh: slab, vy: -0.5 - Math.random(), spin: new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3), life: 2.2 });
    if (Math.random() < 0.3) this.fx.burst(cx + 0.5, 0.1, cy + 0.5, 0x8a7a70, 4, 1.2, 1.2, 0.5);
    // Remove cliff faces that belonged to this cell, add faces on the neighbours that still stand.
    const own = this.cliffs.get(i);
    if (own) {
      for (const m of own) m.removeFromParent();
      this.cliffs.delete(i);
    }
    const addCliff = (ni: number, x: number, z: number, rotY: number) => {
      if (this.collapsed[ni] || !d.isFloorCell(ni % cols, (ni / cols) | 0)) return;
      const m = new THREE.Mesh(this.cliffGeo, this.cliffMat);
      m.position.set(x, 0, z);
      m.rotation.y = rotY;
      this.stage.scene.add(m);
      const list = this.cliffs.get(ni) ?? [];
      list.push(m);
      this.cliffs.set(ni, list);
    };
    // North neighbour's face looks south, into the hole, toward the camera.
    addCliff(i - cols, cx + 0.5, cy, 0);
    addCliff(i - 1, cx, cy + 0.5, Math.PI / 2);
    addCliff(i + 1, cx + 1, cy + 0.5, -Math.PI / 2);
  }

  private isPit(x: number, y: number): boolean {
    const d = this.d;
    const cx = Math.floor(x / 16);
    const cy = Math.floor(y / 16);
    if (cx < 0 || cy < 0 || cx >= d.cols || cy >= d.rows) return false;
    return this.collapsed[cy * d.cols + cx] === 1;
  }

  // ---------------------------------------------------------------- main loop

  frame(dt: number): void {
    if (this.state === 'play') this.step(dt);
    else if (this.state === 'ending') this.tickEnding(dt);
    this.render(dt);
  }

  private tickEnding(dt: number): void {
    this.time += dt;
    for (const e of this.enemies) if (e.state === 'dead' && e.kind !== 'boss') e.t -= dt;
    const list = this.endingTimers;
    this.endingTimers = [];
    for (const p of list) {
      p.t -= dt;
      if (p.t <= 0) p.fn();
      else this.endingTimers.push(p);
    }
  }

  /** Fixed-step simulation for tests: n frames at 60 fps, then one render. */
  sim(n: number): void {
    for (let i = 0; i < n; i++) {
      if (this.state === 'play') this.step(1 / 60);
      else if (this.state === 'ending') this.tickEnding(1 / 60);
    }
    this.render(1 / 60);
  }

  private step(rawDt: number): void {
    if (this.hitStop > 0) {
      this.hitStop -= rawDt;
      this.input.endFrame();
      return;
    }
    const dt = rawDt;
    this.time += dt;
    this.updateTrial(dt);
    this.updatePlayer(dt);
    this.updateFlow(dt);
    for (const e of this.enemies) this.updateEnemy(e, dt);
    this.separateEnemies();
    this.updateBullets(dt);
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      p.t -= dt;
      if (p.t <= 0) {
        this.pending.splice(i, 1);
        p.fn();
      }
    }
    this.enemies = this.enemies.filter((e) => {
      if (e.state === 'dead' && e.t <= 0) {
        this.removeEnemy(e);
        return false;
      }
      return true;
    });
    for (let i = 0; i < 3; i++) this.cds[i] = Math.max(0, this.cds[i] - dt);
    // Reached the stairs?
    this.runTime += dt;
    if (!this.isBoss && Math.hypot(this.px - this.d.exit.x, this.py - this.d.exit.y) < 12 && this.falling <= 0) this.levelClear();
    this.input.endFrame();
  }

  private render(dt: number): void {
    // Falling slabs.
    for (let i = this.fallingTiles.length - 1; i >= 0; i--) {
      const t = this.fallingTiles[i];
      t.vy -= 14 * dt;
      t.mesh.position.y += t.vy * dt;
      t.mesh.rotation.x += t.spin.x * dt;
      t.mesh.rotation.z += t.spin.z * dt;
      t.life -= dt;
      if (t.life <= 0) {
        t.mesh.removeFromParent();
        this.fallingTiles.splice(i, 1);
      }
    }
    for (const c of this.exitGroup.children) if (c.userData.spin) c.rotation.y += dt * 0.8;
    if (this.exitLight) this.exitLight.intensity = 12 + Math.sin(this.time * 3) * 3;

    // Sprites.
    const p = this.player;
    p.setPos(this.px, this.py);
    p.lift = this.falling > 0 ? -this.falling * 3 : 0;
    p.visible = !(this.inv > 0 && this.dodgeT <= 0 && this.reapT <= 0 && Math.floor(this.time * 20) % 2 === 0);
    p.update(dt);
    this.updateSword(dt);
    for (const e of this.enemies) this.renderEnemy(e, dt);
    for (const b of this.bullets) {
      b.spin += dt * 8;
      b.orb.set(W(b.x), W(b.y), b.spin);
    }
    this.fx.update(dt);

    this.stage.groundAt(this.input.mouseX, this.input.mouseY, this.aim);
    const ahead = new THREE.Vector3(this.aim.x - W(this.px), 0, this.aim.z - W(this.py));
    if (ahead.length() > 6) ahead.setLength(6);
    // In the boss fight, frame both the Fool and The World.
    let fx = W(this.px);
    let fz = W(this.py);
    if (this.boss && this.boss.state !== 'dead') {
      fx += (W(this.boss.x) - fx) * 0.3;
      fz += (W(this.boss.y) - fz) * 0.3 - 0.8;
      ahead.multiplyScalar(0.4);
    }
    this.stage.update(dt, fx, fz, ahead, W(this.px), W(this.py));
    this.hud.setHp(this.hp, this.maxHp);
    this.hud.setCooldowns(this.cds, CARDS.map((c) => c.cd), this.dodgeCd <= 0);
    const ex = this.project(W(this.d.exit.x), 0.5, W(this.d.exit.y));
    this.hud.setArrow(this.state === 'play' && !this.isBoss ? ex[0] : null, ex[1]);
    if (this.boss && this.bs && this.boss.state !== 'dead') this.hud.setBoss('The World, reversed', this.boss.hp / this.boss.maxHp, this.bs.phase === 2);
    else if (this.state !== 'ending') this.hud.setBoss(null);
    this.hud.update(dt, (x, y, z) => this.project(x, y, z));
  }

  project(x: number, y: number, z: number): [number, number] {
    const v = new THREE.Vector3(x, y, z).project(this.stage.camera);
    if (v.z > 1) return [-999, -999];
    return [(v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight];
  }

  // ---------------------------------------------------------------- player

  private aimDir(): [number, number] {
    const dx = this.aim.x - W(this.px);
    const dz = this.aim.z - W(this.py);
    const L = Math.hypot(dx, dz) || 1;
    return [dx / L, dz / L];
  }

  /** Screen-space angle of a world direction (0 = right, +pi/2 = up on screen). */
  private screenAngle(dx: number, dz: number): number {
    return Math.atan2(-dz * 0.78, dx);
  }

  private move(x: number, y: number, dx: number, dy: number, r: number): [number, number, boolean] {
    let blocked = false;
    let nx = x + dx;
    let ny = y + dy;
    if (this.d.circleOpen(nx, y, r)) x = nx;
    else blocked = true;
    if (this.d.circleOpen(x, ny, r)) y = ny;
    else blocked = true;
    return [x, y, blocked];
  }

  private updatePlayer(dt: number): void {
    const inp = this.input;
    this.inv = Math.max(0, this.inv - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.atkCd = Math.max(0, this.atkCd - dt);

    if (this.falling > 0) {
      this.falling += dt;
      if (this.falling > 0.7) this.respawnAhead();
      return;
    }

    let mx = 0;
    let my = 0;
    if (inp.isDown('a') || inp.isDown('arrowleft')) mx -= 1;
    if (inp.isDown('d') || inp.isDown('arrowright')) mx += 1;
    if (inp.isDown('w') || inp.isDown('arrowup')) my -= 1;
    if (inp.isDown('s') || inp.isDown('arrowdown')) my += 1;
    const len = Math.hypot(mx, my);
    const [ax, az] = this.aimDir();

    if (this.reapT > 0) {
      this.reapT -= dt;
      [this.px, this.py] = this.move(this.px, this.py, this.dashX * 420 * dt, this.dashY * 420 * dt, 4.5);
      if (Math.floor(this.time * 60) % 2 === 0) this.fx.ghost(this.player.mesh, this.player.root.position, 0x9a8cff);
      for (const e of this.enemies) {
        if (e.state === 'dead' || e.state === 'falling' || this.reapHit.has(e)) continue;
        if (Math.hypot(e.x - this.px, e.y - this.py) < e.r + 10) {
          this.reapHit.add(e);
          if (e.kind !== 'boss' && e.hp / e.maxHp < 0.3) this.damage(e, 9999, this.dashX, this.dashY, true);
          else this.damage(e, 22, this.dashX, this.dashY);
        }
      }
    } else if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      [this.px, this.py] = this.move(this.px, this.py, this.dashX * 230 * dt, this.dashY * 230 * dt, 4.5);
      if (Math.floor(this.time * 60) % 3 === 0) this.fx.ghost(this.player.mesh, this.player.root.position, 0xffe0a0);
    } else {
      if (len > 0) [this.px, this.py] = this.move(this.px, this.py, (mx / len) * 80 * dt, (my / len) * 80 * dt, 4.5);
      if (inp.wasPressed(' ') && this.dodgeCd <= 0) {
        const dx = len > 0 ? mx / len : ax;
        const dy = len > 0 ? my / len : az;
        this.dashX = dx;
        this.dashY = dy;
        this.dodgeT = 0.2;
        this.dodgeCd = 0.7;
        this.inv = Math.max(this.inv, 0.24);
        this.fx.burst(W(this.px), 0.1, W(this.py), 0xc8b8a0, 6, 1.5, 0.8, 0.6);
      }
    }

    // Fall into the collapse (a dodge carries you over a pit).
    if (this.dodgeT <= 0 && this.reapT <= 0 && this.isPit(this.px, this.py)) {
      this.falling = 0.001;
      this.hud.message('You fall through the floor!');
      return;
    }

    if ((inp.wasClicked() || inp.mouseDown) && this.atkCd <= 0 && this.dodgeT <= 0 && this.reapT <= 0) this.attack(ax, az);
    if (this.dodgeT <= 0 && this.reapT <= 0) {
      if (inp.wasPressed('q') && this.cds[0] <= 0) this.castTower();
      if (inp.wasPressed('e') && this.cds[1] <= 0) this.castStar(ax, az);
      if (inp.wasPressed('r') && this.cds[2] <= 0) this.castDeath(ax, az);
    }

    const moving = len > 0 || this.dodgeT > 0 || this.reapT > 0;
    this.player.play(moving ? 'elf_m_run_anim' : 'elf_m_idle_anim', moving ? 10 : 6);
    this.player.flip = ax < 0;
  }

  private respawnAhead(): void {
    this.falling = 0;
    this.hurtPlayer(2, this.px, this.py, true);
    // Land on solid floor a little ahead of the collapse, toward the stairs.
    const d = this.d;
    let best = -1;
    let bestScore = Infinity;
    const target = this.front + 7;
    for (let i = 0; i < this.collapseDist.length; i++) {
      const di = this.collapseDist[i];
      if (di < 0 || this.collapsed[i]) continue;
      const c = d.cellCenter(i);
      if (!d.circleOpen(c.x, c.y, 5)) continue;
      const score = Math.abs(di - target) * 10 + Math.hypot(c.x - this.px, c.y - this.py) * 0.05;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) {
      const c = d.cellCenter(best);
      this.px = c.x;
      this.py = c.y;
    }
    this.fx.light(W(this.px), 2, W(this.py), 0xffe0a0, 20, 0.5);
    this.fx.shock(W(this.px), W(this.py), 1.2, 0xffe0a0);
    this.inv = 1.2;
  }

  private attack(ax: number, az: number): void {
    this.atkCd = 0.32;
    this.swingT = 0.14;
    this.swingDir *= -1;
    const a = this.screenAngle(ax, az);
    this.fx.slash(W(this.px) + ax * 0.75, 0.9, W(this.py) + az * 0.75, a, 0xfff0c8, 1.7);
    const range = 20;
    const arc = 1.15;
    let hit = false;
    for (const e of this.enemies) {
      if (e.state === 'dead' || e.state === 'falling') continue;
      const dx = e.x - this.px;
      const dy = e.y - this.py;
      const dist = Math.hypot(dx, dy);
      if (dist > range + e.r) continue;
      let da = Math.atan2(dy, dx) - Math.atan2(az, ax);
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > arc && dist > e.r + 4) continue;
      this.damage(e, 12, dx / (dist || 1), dy / (dist || 1));
      hit = true;
    }
    if (hit) {
      this.hitStop = 0.045;
      this.stage.addShake(0.12);
    }
  }

  private updateSword(dt: number): void {
    const s = this.sword;
    const [ax, az] = this.aimDir();
    const facing = ax < 0 ? -1 : 1;
    s.root.position.set(W(this.px) + facing * 0.32, 0, W(this.py) + 0.06);
    s.lift = 0.55 + this.player.lift;
    s.visible = this.player.root.visible;
    let rot = -facing * 0.5;
    if (this.swingT > 0) {
      this.swingT -= dt;
      const k = 1 - this.swingT / 0.14;
      const a = this.screenAngle(ax, az) - Math.PI / 2;
      rot = a + this.swingDir * (1.3 - k * 2.6);
    }
    s.mesh.rotation.z = rot;
    s.update(dt);
  }

  // ---------------------------------------------------------------- cards

  private castTower(): void {
    this.cds[0] = CARDS[0].cd;
    // Strike at the cursor, clamped to a reach around the Fool.
    let tx = this.aim.x * 16;
    let ty = this.aim.z * 16;
    const dx = tx - this.px;
    const dy = ty - this.py;
    const L = Math.hypot(dx, dy);
    if (L > 150) {
      tx = this.px + (dx / L) * 150;
      ty = this.py + (dy / L) * 150;
    }
    const r = 34;
    const ring = this.fx.ring(W(tx), W(ty), W(r), 0x9fb8ff, 0.5);
    this.rings.push(ring);
    let t = 0;
    const pulse = () => {
      if (ring.done) return;
      t += 1 / 60;
      ring.mat.opacity = 0.35 + 0.45 * Math.abs(Math.sin(t * 20));
      if (t < 0.5) this.pending.push({ t: 1 / 60, fn: pulse });
    };
    pulse();
    this.pending.push({
      t: 0.5,
      fn: () => {
        this.fx.endRing(ring);
        this.fx.lightning(W(tx), W(ty));
        this.fx.scorch(W(tx), W(ty), W(r));
        this.fx.shock(W(tx), W(ty), W(r) * 1.1, 0xbcd0ff);
        this.stage.addShake(0.45);
        this.stage.post.grade.uniforms.flash.value = 0.25;
        this.pending.push({ t: 0.08, fn: () => (this.stage.post.grade.uniforms.flash.value = 0) });
        for (const e of this.enemies) {
          if (e.state === 'dead' || e.state === 'falling') continue;
          const d = Math.hypot(e.x - tx, e.y - ty);
          if (d < r + e.r) this.damage(e, 40, (e.x - tx) / (d || 1), (e.y - ty) / (d || 1), true);
        }
      },
    });
  }

  private castStar(ax: number, az: number): void {
    this.cds[1] = CARDS[1].cd;
    const base = Math.atan2(az, ax);
    for (let i = 0; i < 5; i++) {
      const a = base + (i - 2) * 0.32;
      const orb = new Orb(this.stage.scene, FX.star, 0xffe9a0, 0.45, 0.9);
      this.bullets.push({
        x: this.px,
        y: this.py,
        vx: Math.cos(a) * 150,
        vy: Math.sin(a) * 150,
        r: 4,
        dmg: 14,
        life: 2.2,
        owner: 'player',
        orb,
        homing: null,
        spin: Math.random() * 6,
      });
    }
    this.fx.light(W(this.px), 1.5, W(this.py), 0xffe9a0, 15, 0.4);
  }

  private castDeath(ax: number, az: number): void {
    this.cds[2] = CARDS[2].cd;
    this.dashX = ax;
    this.dashY = az;
    this.reapT = 0.24;
    this.reapHit.clear();
    this.inv = Math.max(this.inv, 0.32);
    this.fx.light(W(this.px), 1.5, W(this.py), 0x9a8cff, 18, 0.45);
  }

  // ---------------------------------------------------------------- damage

  private damage(e: Enemy, dmg: number, nx: number, ny: number, big = false): void {
    if (e.state === 'dead' || e.state === 'falling') return;
    if (e.kind === 'boss' && this.bs?.mode === 'turn') {
      this.hud.floater(W(e.x), 3, W(e.y), 'immune', '#9fffb0');
      return;
    }
    e.hp -= dmg;
    e.flash = 0.12;
    e.aggro = true;
    const kb = e.kind === 'boss' ? 0 : big ? 180 : 110;
    e.kx += nx * kb;
    e.ky += ny * kb;
    const wx = W(e.x);
    const wz = W(e.y);
    this.fx.burst(wx, 0.6, wz, 0xffd0a0, big ? 14 : 7, 2.5, 1.5, 2);
    const shown = dmg >= 9999 ? 'EXECUTE' : `${Math.round(dmg)}`;
    this.hud.floater(wx, 1.6, wz, shown, dmg >= 9999 ? '#c8b8ff' : big ? '#ffe070' : '#fff', big || dmg >= 9999);
    if (e.hp <= 0) this.kill(e);
  }

  private kill(e: Enemy): void {
    this.kills++;
    if (e.kind === 'boss') {
      this.bossDefeated(e);
      return;
    }
    e.state = 'dead';
    e.t = 0.6;
    e.bar.visible = false;
    const wx = W(e.x);
    const wz = W(e.y);
    this.fx.burst(wx, 0.5, wz, 0xff8a40, 18, 3, 2.5, 2.2);
    this.fx.light(wx, 1, wz, 0xff9a50, 6, 0.3);
    if (Math.random() < 0.14) this.dropHeart(e.x, e.y);
  }

  private dropHeart(x: number, y: number): void {
    const orb = new Orb(this.stage.scene, FX.dot, 0xff5060, 0.3, 0.45);
    const b: Bullet = { x, y, vx: 0, vy: 0, r: 8, dmg: -1, life: 12, owner: 'player', orb, spin: 0 };
    (b as Bullet & { heart: boolean }).heart = true;
    this.bullets.push(b);
  }

  hurtPlayer(dmg: number, sx: number, sy: number, unavoidable = false): void {
    if (this.god) return;
    if (!unavoidable && this.inv > 0) return;
    this.hp -= dmg;
    this.inv = 0.8;
    this.stage.addShake(0.35);
    this.fx.burst(W(this.px), 0.8, W(this.py), 0xff4040, 10, 2, 1.5, 2);
    this.stage.post.grade.uniforms.tint.value.set(1.4, 0.7, 0.7);
    this.pending.push({ t: 0.12, fn: () => this.stage.post.grade.uniforms.tint.value.set(1, 1, 1) });
    const dx = this.px - sx;
    const dy = this.py - sy;
    const L = Math.hypot(dx, dy) || 1;
    [this.px, this.py] = this.move(this.px, this.py, (dx / L) * 6, (dy / L) * 6, 4.5);
    if (this.hp <= 0) this.die();
  }

  private die(): void {
    this.hp = 0;
    this.state = 'dead';
    this.hud.showOverlay(`
      <div>
        <h1>The Fool falls</h1>
        <h2>The keep takes you with it.</h2>
        <p>You reached floor ${this.depth}.</p>
        <div class="go">Walk again</div>
      </div>`);
  }

  private levelClear(): void {
    this.state = 'clear';
    const alive = this.enemies.filter((e) => e.state !== 'dead').length;
    this.hud.showOverlay(`
      <div>
        <h1>The keep falls behind you</h1>
        <h2>Floor ${this.depth} escaped</h2>
        <p>${alive === 0 ? 'Nothing followed you down.' : `${alive} of them went down with the stones.`}</p>
        ${this.depth + 1 >= BOSS_FLOOR ? '<p>The last stairs lead down into a green light. Something vast is turning there.</p><div class="go">Face The World</div>' : '<div class="go">Go deeper</div>'}
      </div>`);
  }

  // ---------------------------------------------------------------- enemies

  private updateFlow(dt: number): void {
    this.flowT -= dt;
    if (this.flowT > 0) return;
    this.flowT = 0.25;
    this.d.bfs(this.d.cellIndex(this.px, this.py), this.flow);
  }

  private steer(e: Enemy, speed: number, dt: number): boolean {
    const d = this.d;
    let tx = this.px;
    let ty = this.py;
    if (!d.lineOfSight(e.x, e.y, this.px, this.py)) {
      const cx = Math.floor(e.x / 16);
      const cy = Math.floor(e.y / 16);
      let best = this.flow[cy * d.cols + cx];
      let bx = cx;
      let by = cy;
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          if (!ox && !oy) continue;
          const nx = cx + ox;
          const ny = cy + oy;
          if (!d.isFloorCell(nx, ny)) continue;
          if (ox && oy && (!d.isFloorCell(cx + ox, cy) || !d.isFloorCell(cx, cy + oy))) continue;
          const v = this.flow[ny * d.cols + nx];
          if (v >= 0 && (best < 0 || v < best)) {
            best = v;
            bx = nx;
            by = ny;
          }
        }
      tx = (bx + 0.5) * 16;
      ty = (by + 0.5) * 16;
    }
    const dx = tx - e.x;
    const dy = ty - e.y;
    const L = Math.hypot(dx, dy) || 1;
    let blocked;
    [e.x, e.y, blocked] = this.move(e.x, e.y, (dx / L) * speed * dt, (dy / L) * speed * dt, e.r);
    e.faceX = Math.sign(dx) || e.faceX;
    e.moving = true;
    return blocked;
  }

  private updateEnemy(e: Enemy, dt: number): void {
    if (e.kind === 'boss') {
      if (e.state !== 'dead') this.updateBoss(e, dt);
      else e.t = 999;
      return;
    }
    if (e.state === 'dead') {
      e.t -= dt;
      return;
    }
    if (e.state === 'falling') {
      e.fallY += dt;
      if (e.fallY > 0.8) {
        e.state = 'dead';
        e.t = 0;
      }
      return;
    }
    e.flash = Math.max(0, e.flash - dt);
    e.cd = Math.max(0, e.cd - dt);
    e.moving = false;
    // Knockback.
    if (Math.abs(e.kx) + Math.abs(e.ky) > 1) {
      [e.x, e.y] = this.move(e.x, e.y, e.kx * dt, e.ky * dt, e.r);
      e.kx *= Math.exp(-dt * 12);
      e.ky *= Math.exp(-dt * 12);
    }
    if (this.isPit(e.x, e.y)) {
      e.state = 'falling';
      e.fallY = 0;
      e.bar.visible = false;
      return;
    }
    const dist = Math.hypot(this.px - e.x, this.py - e.y);
    if (!e.aggro && dist < 120 && this.d.lineOfSight(e.x, e.y, this.px, this.py)) e.aggro = true;
    if (!e.aggro || this.falling > 0) return;

    if (e.state === 'windup') {
      e.t -= dt;
      if (e.t <= 0) {
        e.state = 'chase';
        if (e.kind === 'caster') {
          e.cd = 1.9 + Math.random() * 0.6;
          const a = Math.atan2(this.py - e.y, this.px - e.x);
          const orb = new Orb(this.stage.scene, FX.bolt, 0xff7ae0, 0.32, 0.8);
          this.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, r: 3, dmg: 1, life: 2.6, owner: 'enemy', orb, spin: 0 });
          this.fx.light(W(e.x), 1, W(e.y), 0xff7ae0, 5, 0.25);
        } else {
          e.cd = e.kind === 'stalker' ? 0.8 : 1.0;
          const a = Math.atan2(this.py - e.y, this.px - e.x);
          this.fx.slash(W(e.x) + Math.cos(a) * 0.5, 0.6, W(e.y) + Math.sin(a) * 0.5, this.screenAngle(Math.cos(a), Math.sin(a)), 0xff5040, 1.2);
          if (dist <= e.r + 4.5 + 10) this.hurtPlayer(1, e.x, e.y);
        }
      }
      return;
    }

    e.faceX = Math.sign(this.px - e.x) || e.faceX;
    const speed = e.speed;
    if (e.kind === 'caster') {
      const los = this.d.lineOfSight(e.x, e.y, this.px, this.py);
      if (los && e.cd <= 0 && dist < 150) {
        e.state = 'windup';
        e.t = 0.5;
      } else if (dist < 60 && los) {
        const dx = e.x - this.px;
        const dy = e.y - this.py;
        const L = Math.hypot(dx, dy) || 1;
        [e.x, e.y] = this.move(e.x, e.y, (dx / L) * speed * dt, (dy / L) * speed * dt, e.r);
        e.moving = true;
      } else if (dist > 105 || !los) {
        this.steer(e, speed, dt);
      } else {
        const dx = this.px - e.x;
        const dy = this.py - e.y;
        const L = Math.hypot(dx, dy) || 1;
        if (Math.random() < dt * 0.4) e.strafe *= -1;
        let blocked;
        [e.x, e.y, blocked] = this.move(e.x, e.y, (-dy / L) * e.strafe * speed * 0.6 * dt, (dx / L) * e.strafe * speed * 0.6 * dt, e.r);
        if (blocked) e.strafe *= -1;
        e.moving = true;
      }
    } else {
      const reach = e.kind === 'stalker' ? 6 : 7;
      if (dist <= e.r + 4.5 + reach) {
        if (e.cd <= 0) {
          e.state = 'windup';
          e.t = e.kind === 'stalker' ? 0.3 : 0.45;
        }
      } else this.steer(e, speed, dt);
    }
  }

  private separateEnemies(): void {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.state === 'dead' || a.state === 'falling') continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.state === 'dead' || b.state === 'falling') continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = a.r + b.r;
        if (d > 0 && d < min) {
          const nx = dx / d;
          const ny = dy / d;
          const ka = a.kind === 'boss' ? 0 : b.kind === 'boss' ? 1 : 0.5;
          const kb2 = b.kind === 'boss' ? 0 : a.kind === 'boss' ? 1 : 0.5;
          [a.x, a.y] = this.move(a.x, a.y, -nx * (min - d) * ka, -ny * (min - d) * ka, a.r);
          [b.x, b.y] = this.move(b.x, b.y, nx * (min - d) * kb2, ny * (min - d) * kb2, b.r);
        }
      }
    }
  }

  private renderEnemy(e: Enemy, dt: number): void {
    if (e.kind === 'boss') {
      e.flash = Math.max(0, e.flash - dt);
      const b = this.bs!;
      const wind = b.mode === 'axis' && b.step === 0 && b.windTotal > 0 ? 1 - Math.max(0, b.t) / b.windTotal : b.mode === 'turn' ? 1 : 0;
      this.bossVis?.setPos(W(e.x), W(e.y));
      this.bossVis?.update(dt, wind, b.phase === 2, e.flash, b.mode === 'turn');
      return;
    }
    const s = e.sprite;
    const base = STATS[e.kind].base;
    s.setPos(e.x, e.y);
    s.flip = e.faceX < 0;
    if (e.state === 'dead') {
      s.lift = 0;
      s.mat.opacity = 1;
      s.mesh.scale.y *= 1;
      s.root.position.y = -(0.6 - e.t) * 0.8;
      s.flash(2 * e.t);
    } else if (e.state === 'falling') {
      s.root.position.y = -e.fallY * e.fallY * 8;
    } else {
      s.play(e.moving ? `${base}_run_anim` : `${base}_idle_anim`, e.moving ? 10 : 6);
      const wind = e.state === 'windup';
      s.flash(e.flash > 0 ? 3 : wind ? 0.8 + Math.sin(this.time * 40) * 0.4 : 0.06);
      s.mat.emissive.set(e.flash > 0 ? 0xffffff : wind ? 0xff3020 : 0xffffff);
    }
    s.update(dt);
    if (e.hp < e.maxHp && e.state !== 'dead' && e.state !== 'falling') {
      e.bar.visible = true;
      e.bar.position.set(W(e.x), 1.55, W(e.y) + 0.05);
      e.barFill.scale.x = Math.max(0.001, e.hp / e.maxHp);
    }
  }

  // ---------------------------------------------------------------- bullets

  private updateBullets(dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      const heart = (b as Bullet & { heart?: boolean }).heart;
      if (heart) {
        if (Math.hypot(b.x - this.px, b.y - this.py) < 12) {
          this.hp = Math.min(this.maxHp, this.hp + 1);
          this.hud.floater(W(b.x), 1.2, W(b.y), '+♥', '#ff8090');
          this.fx.light(W(b.x), 1, W(b.y), 0xff5060, 8, 0.4);
          b.life = 0;
        }
        if (b.life <= 0 || this.isPit(b.x, b.y)) {
          b.orb.destroy();
          this.bullets.splice(i, 1);
        }
        continue;
      }
      if (b.owner === 'player' && b.homing !== undefined) {
        if (!b.homing || b.homing.state === 'dead' || b.homing.state === 'falling') {
          let best: Enemy | null = null;
          let bd = 170;
          for (const e of this.enemies) {
            if (e.state === 'dead' || e.state === 'falling') continue;
            const d = Math.hypot(e.x - b.x, e.y - b.y);
            if (d < bd) {
              bd = d;
              best = e;
            }
          }
          b.homing = best;
        }
        if (b.homing) {
          const dx = b.homing.x - b.x;
          const dy = b.homing.y - b.y;
          const L = Math.hypot(dx, dy) || 1;
          const sp = Math.hypot(b.vx, b.vy);
          const k = 1 - Math.exp(-dt * 7);
          b.vx += ((dx / L) * sp - b.vx) * k;
          b.vy += ((dy / L) * sp - b.vy) * k;
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      let dead = b.life <= 0 || !this.d.isOpen(b.x, b.y);
      if (!dead && b.owner === 'enemy') {
        if (Math.hypot(b.x - this.px, b.y - this.py) < b.r + 4.5 && this.falling <= 0) {
          if (this.inv <= 0 && !this.god) {
            this.hurtPlayer(b.dmg, b.x, b.y);
            dead = true;
          }
        }
      } else if (!dead) {
        for (const e of this.enemies) {
          if (e.state === 'dead' || e.state === 'falling') continue;
          if (Math.hypot(b.x - e.x, b.y - e.y) < b.r + e.r) {
            const L = Math.hypot(b.vx, b.vy) || 1;
            this.damage(e, b.dmg, b.vx / L, b.vy / L);
            dead = true;
            break;
          }
        }
      }
      if (dead) {
        this.fx.burst(W(b.x), b.orb.height, W(b.y), b.owner === 'enemy' ? 0xff7ae0 : 0xffe9a0, 6, 1.5, 1, 2);
        b.orb.destroy();
        this.bullets.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- The World

  private spawnBoss(): void {
    const d = this.d;
    const e = this.spawnEnemy('boss', d.exit.x, d.exit.y - 30);
    e.sprite.visible = false;
    e.aggro = true;
    e.state = 'chase';
    this.boss = e;
    this.bossVis = new WorldBoss(this.stage.scene);
    this.bs = { phase: 1, mode: 'rest', t: 3.0, step: 0, count: 0, angle: 0, spin: 1, cycle: 0, trailT: 0, contactCd: 0, dirX: 0, dirY: 1, windTotal: 0 };
    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0),
      new THREE.MeshBasicMaterial({ map: FX.strip, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: hdr(0xff6a50, 1.6) }),
    );
    lane.position.y = 0.035;
    lane.visible = false;
    lane.renderOrder = 2;
    this.stage.scene.add(lane);
    this.lane = lane;
  }

  private enemyBullet(x: number, y: number, a: number, speed: number, life: number, color = 0x9fffb0): void {
    const orb = new Orb(this.stage.scene, FX.orb, color, 0.34, 1.0);
    this.bullets.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: 3.5, dmg: 1, life, owner: 'enemy', orb, spin: 0 });
  }

  /** Floor warning that bursts after `delay` seconds. */
  private telegraph(x: number, y: number, r: number, delay: number, color: number, fn: () => void): void {
    const ring = this.fx.ring(W(x), W(y), W(r), color, 0.4);
    this.rings.push(ring);
    let t = 0;
    const tick = () => {
      if (ring.done) return;
      t += 1 / 60;
      const k = Math.min(1, t / delay);
      ring.mat.opacity = 0.25 + 0.6 * k + 0.15 * Math.sin(t * 30);
      ring.mesh.scale.set(W(r) * 2 * (0.6 + 0.4 * k), 1, W(r) * 2 * (0.6 + 0.4 * k));
      if (t < delay) this.pending.push({ t: 1 / 60, fn: tick });
    };
    tick();
    this.pending.push({
      t: delay,
      fn: () => {
        this.fx.endRing(ring);
        fn();
      },
    });
  }

  private summonAround(e: Enemy, n: number): void {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random();
      const p = this.d.nearestFloor(e.x + Math.cos(a) * 50, e.y + Math.sin(a) * 50);
      const m = this.spawnEnemy(Math.random() < 0.7 ? 'husk' : 'stalker', p.x, p.y);
      m.aggro = true;
      this.fx.shock(W(p.x), W(p.y), 0.8, 0x9fffb0);
      this.fx.burst(W(p.x), 0.3, W(p.y), 0x9fffb0, 10, 2, 2, 2);
    }
  }

  private updateBoss(e: Enemy, dt: number): void {
    const b = this.bs!;
    const p2 = b.phase === 2;
    b.t -= dt;
    b.contactCd -= dt;
    if (this.lane) this.lane.visible = false;

    if (b.phase === 1 && e.hp <= e.maxHp / 2) {
      b.phase = 2;
      b.mode = 'turn';
      b.t = 2.2;
      this.bossPhaseTwo(e);
      return;
    }

    const dx = this.px - e.x;
    const dy = this.py - e.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < e.r + 4.5 && b.contactCd <= 0 && this.falling <= 0) {
      b.contactCd = 0.7;
      this.hurtPlayer(2, e.x, e.y);
    }

    switch (b.mode) {
      case 'turn':
        if (b.t <= 0) {
          b.mode = 'rest';
          b.t = 0.6;
        }
        break;

      case 'rest': {
        const want = d > 85 ? 1 : d < 55 ? -1 : 0;
        if (want) [e.x, e.y] = this.move(e.x, e.y, (dx / d) * e.speed * want * dt, (dy / d) * e.speed * want * dt, e.r);
        if (b.t <= 0) this.startPattern(e);
        break;
      }

      case 'orbit':
        if (b.t <= 0) {
          const n = p2 ? 20 : 14;
          for (let k = 0; k < n; k++) this.enemyBullet(e.x, e.y, b.angle + (k * Math.PI * 2) / n, p2 ? 66 : 56, 3.2);
          this.fx.light(W(e.x), 2, W(e.y) + 0.5, 0x9fffb0, 10, 0.25);
          b.angle += (p2 ? 0.16 : 0.2) * b.spin;
          b.count--;
          b.t = p2 ? 0.32 : 0.5;
          if (b.count <= 0) this.endPattern(p2 ? 1.0 : 1.3);
        }
        break;

      case 'continents':
        if (b.t <= 0 && b.count > 0) {
          const first = b.step === 0;
          b.step++;
          const off = first ? 0 : 20 + Math.random() * 45;
          const a = Math.random() * Math.PI * 2;
          const x = this.px + Math.cos(a) * off;
          const y = this.py + Math.sin(a) * off;
          this.telegraph(x, y, 26, p2 ? 0.85 : 1.0, 0x5fae6a, () => {
            this.fx.shock(W(x), W(y), W(26), 0x7fdc8a);
            this.fx.burst(W(x), 0.2, W(y), 0x7fdc8a, 16, 3, 3, 2.5);
            this.fx.light(W(x), 1.2, W(y), 0x7fdc8a, 14, 0.3);
            this.stage.addShake(0.15);
            if (Math.hypot(this.px - x, this.py - y) < 26 + 2) this.hurtPlayer(2, x, y);
          });
          b.count--;
          b.t = p2 ? 0.16 : 0.28;
          if (b.count <= 0) {
            if (p2) this.pending.push({ t: 1.0, fn: () => { if (this.boss && this.boss.state !== 'dead') for (let k = 0; k < 14; k++) this.enemyBullet(e.x, e.y, (k * Math.PI * 2) / 14, 60, 3.2); } });
            this.endPattern(1.6);
          }
        }
        break;

      case 'axis':
        if (b.step === 0) {
          if (b.t > 0.25) {
            b.dirX = dx / d;
            b.dirY = dy / d;
          }
          if (this.lane) {
            this.lane.visible = true;
            this.lane.position.set(W(e.x), 0.035, W(e.y));
            this.lane.rotation.y = -Math.atan2(b.dirY, b.dirX);
            this.lane.scale.set(W(300), 1, W(e.r * 2));
            (this.lane.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.4 * Math.abs(Math.sin(this.time * 18));
          }
          if (b.t <= 0) {
            b.step = 1;
            b.t = 1.0;
          }
        } else {
          const v = p2 ? 330 : 280;
          let blocked;
          [e.x, e.y, blocked] = this.move(e.x, e.y, b.dirX * v * dt, b.dirY * v * dt, e.r);
          if (Math.random() < dt * 30) this.fx.burst(W(e.x), 0.1, W(e.y), 0x9fffb0, 2, 1, 1, 1.5);
          if (p2) {
            b.trailT -= dt;
            if (b.trailT <= 0) {
              b.trailT = 0.08;
              const a = Math.atan2(b.dirY, b.dirX);
              this.enemyBullet(e.x, e.y, a + Math.PI / 2, 38, 3, 0xffb09a);
              this.enemyBullet(e.x, e.y, a - Math.PI / 2, 38, 3, 0xffb09a);
            }
          }
          if (blocked || b.t <= 0) {
            if (blocked) {
              this.stage.addShake(0.5);
              this.fx.burst(W(e.x + b.dirX * e.r), 1, W(e.y + b.dirY * e.r), 0xc8b8a0, 20, 3, 3, 1);
            }
            b.count--;
            if (b.count > 0) {
              b.step = 0;
              b.t = b.windTotal = p2 ? 0.55 : 0.75;
            } else this.endPattern(1.3);
          }
        }
        break;
    }
  }

  private startPattern(e: Enemy): void {
    const b = this.bs!;
    const p2 = b.phase === 2;
    const order: BossMode[] = ['orbit', 'continents', 'axis'];
    b.mode = order[b.cycle % 3];
    b.cycle++;
    b.step = 0;
    if (p2 && b.cycle % 3 === 0) this.summonAround(e, 2);
    this.hud.message(PATTERN_NAMES[b.mode], 1.4);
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
        b.t = b.windTotal = p2 ? 0.65 : 0.85;
        break;
      default:
        break;
    }
  }

  private endPattern(rest: number): void {
    const b = this.bs!;
    b.mode = 'rest';
    b.t = rest;
  }

  private bossPhaseTwo(e: Enemy): void {
    this.stage.post.grade.uniforms.flash.value = 0.35;
    this.pending.push({ t: 0.1, fn: () => (this.stage.post.grade.uniforms.flash.value = 0) });
    this.stage.addShake(0.7);
    this.fx.shock(W(e.x), W(e.y), 4, 0xffb09a);
    this.fx.light(W(e.x), 3, W(e.y) + 1, 0xffb09a, 40, 0.8, 18);
    for (const b of this.bullets) if (b.owner === 'enemy') b.life = 0;
    this.summonAround(e, 4);
    this.hud.announce('The World turns', 'Everything is faster now.');
  }

  private bossDefeated(e: Enemy): void {
    e.state = 'dead';
    e.t = 999;
    this.state = 'ending';
    for (const b of this.bullets) b.orb.destroy();
    this.bullets = [];
    for (const r of this.rings) if (!r.done) this.fx.endRing(r);
    this.rings = [];
    this.pending = [];
    if (this.lane) this.lane.visible = false;
    for (const m of this.enemies) if (m !== e && m.state !== 'dead') {
      m.state = 'dead';
      m.t = 0.6;
      m.bar.visible = false;
      this.fx.burst(W(m.x), 0.5, W(m.y), 0x9fffb0, 10, 2, 2, 2);
    }
    this.hud.setBoss(null);
    this.hud.setObjective('');
    this.hud.announce('The World rights itself');
    this.stage.post.grade.uniforms.flash.value = 0.6;
    this.stage.addShake(0.9);
    const wx = W(e.x);
    const wz = W(e.y);
    for (let k = 0; k < 4; k++) this.fx.burst(wx, 2 + k, wz, k % 2 ? 0xf2b134 : 0x7fdc8a, 30, 4, 3, 3);
    this.fx.light(wx, 3, wz + 1, 0xfff0c0, 60, 2.5, 20);
    this.fx.shock(wx, wz, 6, 0xf2b134);
    let t = 0;
    const tick = () => {
      t += 1 / 60;
      this.stage.post.grade.uniforms.flash.value = Math.max(0, 0.6 - t * 1.5);
      if (this.bossVis) this.bossVis.dying = t;
      if (Math.random() < 0.3) this.fx.burst(wx + (Math.random() - 0.5) * 3, 2 + Math.random() * 4, wz, 0xf2b134, 4, 2, 1, 3);
      if (t < 3) this.endingTimers.push({ t: 1 / 60, fn: tick });
      else this.showEnding();
    };
    tick();
  }

  private showEnding(): void {
    this.state = 'won';
    this.hud.clearFloaters();
    this.bossVis?.destroy();
    this.bossVis = null;
    const positions = ['Past', 'Present', 'Future'];
    const mins = Math.floor(this.runTime / 60);
    const secs = Math.floor(this.runTime % 60);
    this.hud.showOverlay(`
      <div>
        <h1>Your reading</h1>
        <h2>The World is upright again. The Reader turns your three cards.</h2>
        <div class="hud-reading">
          ${CARDS.map((c, i) => `<figure data-card="${i}"><figcaption>${positions[i]} · ${c.name}</figcaption><p>${READINGS[i][i]}</p></figure>`).join('')}
        </div>
        <p style="opacity:.75">Escaped the keep and righted the World in ${mins}:${String(secs).padStart(2, '0')} · ${this.kills} fallen</p>
        <div class="go">Walk again</div>
      </div>`);
    document.querySelectorAll<HTMLElement>('.hud-reading figure').forEach((f) => {
      const i = Number(f.dataset.card);
      f.prepend(cardCanvas(CARDS[i]));
    });
  }

  // ---------------------------------------------------------------- debug

  killAll(): void {
    for (const e of this.enemies) if (e.state !== 'dead' && e.kind !== 'boss') this.kill(e);
  }

  toExit(): void {
    const p = this.d.nearestFloor(this.d.exit.x - 30, this.d.exit.y);
    this.px = p.x;
    this.py = p.y;
  }
}
