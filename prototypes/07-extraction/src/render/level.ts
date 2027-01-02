// Turns a Crypt into 3D: flagstone floor with baked corner shade, brick walls (low on the
// camera side so they never hide the hero), pillars, braziers, wall sconces, props, the
// chests, the two exits, spike plates. Static pieces are merged into a few big meshes.
import * as THREE from 'three';
import { CELL, Crypt, Deco } from '../gen/crypt';
import { RNG } from '../gen/rng';
import { TEX } from './textures';
import { additive, floorPlane, glowSprite, hdr } from './fx';
import { glowMat, std, PARTS } from './models';
import { Builder, chamferBox, jitter, loft, rockGeo, trs } from './lowpoly';

export const WALL_H = 3.4;
export const LOW_H = 0.6;

export interface LightSource {
  pos: THREE.Vector3;
  color: number;
  intensity: number;
  distance: number;
  lit: boolean;
  phase: number;
  /** 0..1 flicker strength. */
  flicker: number;
}

export interface Brazier {
  x: number;
  z: number;
  light: LightSource;
  flames: THREE.Sprite[];
  coals: THREE.Mesh;
  lit: boolean;
  /** Time since it was lit, for the flare-up. */
  age: number;
}

export interface Breakable {
  x: number;
  z: number;
  r: number;
  obj: THREE.Object3D;
  alive: boolean;
}

export interface Spike {
  x: number;
  z: number;
  plate: THREE.Mesh;
  spikes: THREE.Mesh;
  glow: THREE.Mesh;
  t: number;
}

export interface Exit {
  x: number;
  z: number;
  rune: THREE.Mesh;
  fill: THREE.Mesh;
  beam: THREE.Mesh;
  /** 0 to 1 while the hero stands in it. */
  progress: number;
}

export interface Chest {
  x: number;
  z: number;
  open: boolean;
  lid: THREE.Object3D;
  glow: THREE.Object3D;
  light: LightSource;
}

/** Radius of an exit's circle. */
export const EXIT_R = 2.6;

const flameCol = 0xff8a3a;

/** One Builder per material; each becomes a single merged mesh. */
class Builders {
  private map = new Map<THREE.Material, Builder>();
  /** Per-material hash jitter [horizontal, vertical], for hand-cut stone. */
  readonly jit = new Map<THREE.Material, [number, number]>();
  get(m: THREE.Material): Builder {
    let b = this.map.get(m);
    if (!b) this.map.set(m, (b = new Builder()));
    return b;
  }
  build(parent: THREE.Object3D, cast = true): void {
    for (const [mat, b] of this.map) {
      if (b.empty) continue;
      const geo = b.build();
      const j = this.jit.get(mat);
      if (j) jitter(geo, j[0], 3, j[1]);
      const mesh = new THREE.Mesh(geo, mat);
      const glow = mat instanceof THREE.MeshBasicMaterial;
      mesh.castShadow = cast && !glow;
      mesh.receiveShadow = !glow;
      parent.add(mesh);
    }
    this.map.clear();
  }
}

const _col = new THREE.Color();
/** A stone colour: base shifted a little in hue and lightness. */
function vary(rng: RNG, base: number, l = 0.1, h = 0.02): THREE.Color {
  _col.setHex(base).offsetHSL(rng.range(-h, h), rng.range(-0.04, 0.04), rng.range(-l, l));
  return _col;
}

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);

// Shared low-poly parts (never disposed with a level).
const SH = {
  cone4: loft([{ y: 0, r: 1 }, { y: 1, r: 0 }], 4, { rot: Math.PI / 4 }),
  octa: new THREE.OctahedronGeometry(1, 0),
  ico0: new THREE.IcosahedronGeometry(1, 0),
  rocks: [1, 2, 3, 4, 5, 6].map((k) => rockGeo(k)),
  drum: jitter(loft([{ y: 0, r: 0.46 }, { y: 0.06, r: 0.52 }, { y: 0.74, r: 0.52 }, { y: 0.8, r: 0.46 }], 8, { rot: Math.PI / 8 }), 0.02, 9),
  skull: loft([{ y: -0.6, rx: 0.5, rz: 0.55, z: 0.25 }, { y: 0, rx: 0.9, rz: 1 }, { y: 0.6, rx: 0.85, rz: 0.95 }, { y: 1.0, r: 0 }], 7),
};
const SHARED = new Set<THREE.BufferGeometry>([...Object.values(SH).flat(), floorPlane]);

const STONE = 0x625e64;
const MORTAR = 0x16141a;

export class Level {
  readonly group = new THREE.Group();
  readonly lights: LightSource[] = [];
  readonly braziers: Brazier[] = [];
  readonly breakables: Breakable[] = [];
  readonly spikes: Spike[] = [];
  /** Static round obstacles (pillar bases, braziers, sarcophagi...). */
  readonly solids: { x: number; z: number; r: number }[] = [];
  readonly heights: Float32Array;
readonly exits: Exit[] = [];
  pentagram: THREE.Mesh | null = null;
  private flames: { s: THREE.Sprite; base: number; phase: number }[] = [];
  private seeMats: THREE.MeshStandardMaterial[] = [];
  private seeU = { uSee: { value: new THREE.Vector3(-999, -999, 0) }, uSeeDepth: { value: 0 } };
  private time = 0;

  constructor(readonly c: Crypt, seed: number) {
    const rng = new RNG(seed ^ 0x5151);
    this.heights = this.computeHeights();
    const mk = (rough: number, see: boolean) => {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, flatShading: true });
      if (see) this.seeThrough(m);
      return m;
    };
    this.mFloor = mk(0.95, false);
    this.mWall = mk(0.92, true);
    this.mProp = mk(0.85, false);
    this.mGlow = glowMat(0xffb050, 6);
    const B = new Builders();
    B.jit.set(this.mFloor, [0.045, 0.012]);
    B.jit.set(this.mWall, [0.025, 0.02]);
    this.buildFloor(rng, B.get(this.mFloor));
    this.buildWalls(rng, B.get(this.mWall));
    this.buildPillars(rng, B.get(this.mWall));
    this.buildBraziers(rng);
    this.buildSconces(rng, B.get(this.mProp));
    this.buildProps(rng, B.get(this.mProp), B.get(this.mGlow));
    for (const e of c.exits) this.buildExit(e.x, e.z);
    this.buildPentagram();
    this.buildSpikes();
    B.build(this.group);
  }

  private mFloor: THREE.MeshStandardMaterial;
  private mWall: THREE.MeshStandardMaterial;
  private mProp: THREE.MeshStandardMaterial;
  private mGlow: THREE.MeshBasicMaterial;

  private floorish(cx: number, cy: number): boolean {
    const c = this.c;
    if (cx < 0 || cy < 0 || cx >= c.cols || cy >= c.rows) return false;
    const i = cy * c.cols + cx;
    return c.walk[i] === 1 || c.deco[i] !== Deco.None;
  }

  /** 0 = no wall mesh, otherwise the wall height. */
  private computeHeights(): Float32Array {
    const c = this.c;
    const h = new Float32Array(c.cols * c.rows);
    for (let y = 0; y < c.rows; y++)
      for (let x = 0; x < c.cols; x++) {
        if (this.floorish(x, y)) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (this.floorish(x + dx, y + dy)) near = true;
        if (!near) continue;
        let low = false;
        for (let k = 1; k <= 3; k++) if (this.floorish(x, y - k)) low = true;
        h[y * c.cols + x] = low ? LOW_H : WALL_H;
      }
    return h;
  }

  /** Corner shade at a world point: darker near walls. */
  private ao(wx: number, wz: number): number {
    const gx = wx / CELL, gz = wz / CELL;
    const x = Math.floor(gx), y = Math.floor(gz);
    const fx = gx - x, fz = gz - y;
    const wall = (cx: number, cy: number) => (this.floorish(cx, cy) ? 0 : 1);
    // Distance-ish to the walls on each side of this cell.
    let s = 1;
    if (wall(x - 1, y)) s = Math.min(s, 0.45 + fx * 0.8);
    if (wall(x + 1, y)) s = Math.min(s, 0.45 + (1 - fx) * 0.8);
    if (wall(x, y - 1)) s = Math.min(s, 0.45 + fz * 0.8);
    if (wall(x, y + 1)) s = Math.min(s, 0.45 + (1 - fz) * 0.8);
    return Math.min(1, s);
  }

  /** Flagstones: each cell split into one to four chamfered slabs, over dark mortar. */
  private buildFloor(rng: RNG, b: Builder): void {
    const c = this.c;
    const spikeCells = new Set(c.spikes);
    const slab = (cx: number, cz: number, w: number, d: number) => {
      const top = rng.range(-0.025, 0.0);
      const l = (): number => rng.range(-0.018, 0.018);
      const k = this.ao(cx, cz) * (rng.chance(0.08) ? 0.72 : 1);
      const base = rng.chance(0.12) ? 0x4e5448 : rng.chance(0.18) ? 0x5e5650 : 0x565558;
      b.color(vary(rng, base, 0.08), k);
      b.block(V3(cx, top, cz), V3(1, 0, 0), UP, w - 0.06, d - 0.06, 0.16, 0.045, [l(), l(), l(), l()]);
    };
    for (let y = 0; y < c.rows; y++)
      for (let x = 0; x < c.cols; x++) {
        if (!this.floorish(x, y)) continue;
        const x0 = x * CELL, z0 = y * CELL;
        b.color(MORTAR);
        b.quad(V3(x0, -0.08, z0), V3(x0, -0.08, z0 + CELL), V3(x0 + CELL, -0.08, z0 + CELL), V3(x0 + CELL, -0.08, z0));
        if (spikeCells.has(y * c.cols + x)) continue;
        const roll = rng.next();
        const h = CELL / 2;
        if (roll < 0.4) {
          for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) slab(x0 + h * dx + h / 2, z0 + h * dz + h / 2, h, h);
        } else if (roll < 0.72) {
          if (rng.chance(0.5)) for (const dx of [0, 1]) slab(x0 + h * dx + h / 2, z0 + h, h, CELL);
          else for (const dz of [0, 1]) slab(x0 + h, z0 + h * dz + h / 2, CELL, h);
        } else if (roll < 0.9) {
          slab(x0 + h, z0 + h, CELL, CELL);
        } else {
          // One big slab and two small ones.
          slab(x0 + h / 2, z0 + h, h, CELL);
          slab(x0 + h + h / 2, z0 + h / 2, h, h);
          slab(x0 + h + h / 2, z0 + h + h / 2, h, h);
        }
      }
  }

  /** Walls of stacked, chamfered stone blocks in running bond, capped with slabs. */
  private buildWalls(rng: RNG, b: Builder): void {
    const c = this.c;
    const H = (x: number, y: number) => (x < 0 || y < 0 || x >= c.cols || y >= c.rows ? 0 : this.heights[y * c.cols + x]);
    const sides: [number, number, THREE.Vector3, THREE.Vector3][] = [
      [0, 1, V3(0, 0, 1), V3(1, 0, 0)],
      [0, -1, V3(0, 0, -1), V3(-1, 0, 0)],
      [1, 0, V3(1, 0, 0), V3(0, 0, -1)],
      [-1, 0, V3(-1, 0, 0), V3(0, 0, 1)],
    ];
    const o = new THREE.Vector3();
    for (let y = 0; y < c.rows; y++)
      for (let x = 0; x < c.cols; x++) {
        const h = H(x, y);
        if (!h) continue;
        const cx = (x + 0.5) * CELL, cz = (y + 0.5) * CELL;
        for (const [dx, dy, n, u] of sides) {
          const nh = H(x + dx, y + dy);
          if (nh >= h) continue;
          // The face plane, and its left end (u = 0).
          const face = V3(cx + dx * CELL * 0.5, 0, cz + dy * CELL * 0.5);
          const left = face.clone().addScaledVector(u, -CELL / 2);
          const at = (uu: number, vv: number, out = 0) => left.clone().addScaledVector(u, uu).setY(vv).addScaledVector(n, out);
          // Mortar behind the blocks.
          b.color(MORTAR);
          b.quad(at(0, nh, -0.03), at(CELL, nh, -0.03), at(CELL, h, -0.03), at(0, h, -0.03));
          const courses = Math.max(1, Math.round((h - nh) / 0.48));
          const ch = (h - nh) / courses;
          for (let k = 0; k < courses; k++) {
            let cur = (k + x + y) % 2 ? -rng.range(0.25, 0.5) : 0;
            const v0 = nh + k * ch;
            while (cur < CELL - 0.05) {
              const w = rng.range(0.55, 1.05);
              const s0 = Math.max(0, cur), s1 = Math.min(CELL, cur + w);
              cur += w;
              if (s1 - s0 < 0.18) continue;
              const shade = (0.5 + 0.5 * Math.min(1, (v0 + ch / 2) / 1.8)) * (rng.chance(0.1) ? 0.75 : 1);
              const base = rng.chance(0.1) ? 0x5c6456 : rng.chance(0.2) ? 0x786e66 : STONE;
              b.color(vary(rng, base, 0.08), shade);
              const l = (): number => rng.range(-0.02, 0.02);
              o.copy(at((s0 + s1) / 2, v0 + ch / 2, rng.range(0, 0.045)));
              b.block(o, u, n, s1 - s0 - 0.05, ch - 0.05, 0.3, 0.05, [l(), l(), l(), l()]);
            }
          }
        }
        // Capstones: 2 x 2 rough slabs.
        const x0 = x * CELL, z0 = y * CELL;
        for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          b.color(vary(rng, 0x4c4854, 0.08));
          const l = (): number => rng.range(-0.025, 0.025);
          b.block(V3(x0 + 0.5 + dx, h + rng.range(0, 0.04), z0 + 0.5 + dz), V3(1, 0, 0), UP, 0.97, 0.97, 0.25, 0.06, [l(), l(), l(), l()]);
        }
      }
  }

  private buildPillars(rng: RNG, b: Builder): void {
    const c = this.c;
    for (let i = 0; i < c.deco.length; i++) {
      if (c.deco[i] !== Deco.Pillar) continue;
      const p = c.cellCenter(i);
      b.color(vary(rng, 0x4e4a56, 0.05));
      b.geo(chamferBox(1.5, 0.4, 1.5, 0.07), trs(p.x, 0.2, p.z, 1, 1, 1, rng.range(-0.05, 0.05)));
      b.color(vary(rng, 0x5a5662, 0.05));
      b.geo(chamferBox(1.2, 0.22, 1.2, 0.05), trs(p.x, 0.5, p.z, 1, 1, 1, rng.range(-0.08, 0.08)));
      // Shaft of stacked drums, each turned and nudged a little.
      for (let k = 0; k < 4; k++) {
        b.color(vary(rng, 0x77717a, 0.07));
        b.geo(SH.drum, trs(p.x + rng.range(-0.02, 0.02), 0.61 + k * 0.8, p.z + rng.range(-0.02, 0.02), 1, 1, 1, rng.range(0, Math.PI)));
      }
      b.color(vary(rng, 0x5a5662, 0.05));
      b.geo(chamferBox(1.2, 0.22, 1.2, 0.05), trs(p.x, 3.82, p.z, 1, 1, 1, rng.range(-0.08, 0.08)));
      b.color(vary(rng, 0x4a4652, 0.05));
      b.geo(chamferBox(1.5, 0.34, 1.5, 0.07), trs(p.x, 4.08, p.z, 1, 1, 1, rng.range(-0.05, 0.05)));
      // Fallen chips at the foot.
      for (let k = 0; k < 3; k++) {
        const a = rng.range(0, Math.PI * 2);
        b.color(vary(rng, 0x5a5662, 0.06));
        b.geo(rng.pick(SH.rocks), trs(p.x + Math.cos(a) * 0.95, 0.05, p.z + Math.sin(a) * 0.95, rng.range(0.08, 0.16), rng.range(0.06, 0.1), rng.range(0.08, 0.16), rng.range(0, 6)));
      }
      this.solids.push({ x: p.x, z: p.z, r: 0.85 });
    }
  }

  private addFlame(parent: THREE.Object3D, x: number, y: number, z: number, size: number, color = flameCol): THREE.Sprite[] {
    const out: THREE.Sprite[] = [];
    const core = glowSprite(0xffe2a0, 3.2, size * 0.55, TEX.flame);
    core.center.set(0.5, 0.15);
    core.position.set(x, y, z);
    const outer = glowSprite(color, 2.2, size, TEX.flame);
    outer.center.set(0.5, 0.18);
    outer.position.set(x, y, z);
    const halo = glowSprite(color, 0.5, size * 3.2);
    halo.position.set(x, y + size * 0.4, z);
    parent.add(halo, outer, core);
    for (const [s, base] of [[outer, size], [core, size * 0.55]] as const) this.flames.push({ s, base, phase: Math.random() * 10 });
    out.push(outer, core, halo);
    return out;
  }

  private buildBraziers(rng: RNG): void {
    const c = this.c;
    for (let i = 0; i < c.deco.length; i++) {
      if (c.deco[i] !== Deco.Brazier) continue;
      const p = c.cellCenter(i);
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      g.rotation.y = rng.range(0, Math.PI);
      const b = new Builder();
      // Stepped stone foot and a column.
      b.color(vary(rng, 0x55515c, 0.05));
      b.geo(loft([{ y: 0, r: 0.62 }, { y: 0.22, r: 0.62 }, { y: 0.22, r: 0.48 }, { y: 0.34, r: 0.44 }], 6));
      b.color(vary(rng, 0x625e6a, 0.05));
      b.geo(jitter(loft([{ y: 0.3, r: 0.27 }, { y: 0.88, r: 0.23 }, { y: 0.92, r: 0.32 }, { y: 1.02, r: 0.32 }], 6), 0.015, i));
      // Iron bowl, outside and in, with three claws on the rim.
      b.color(0x2e2a2c);
      b.geo(loft([{ y: 1.0, r: 0.28 }, { y: 1.18, r: 0.55 }, { y: 1.34, r: 0.64 }, { y: 1.4, r: 0.62 }], 8, { open: true }));
      b.geo(loft([{ y: 1.2, r: 0.42 }, { y: 1.4, r: 0.6 }], 8, { open: true, flip: true }));
      b.geo(loft([{ y: 1.2, r: 0.42 }, { y: 1.2, r: 0 }], 8, { open: true, flip: true }));
      b.color(0x3a3436);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        b.geo(SH.cone4, trs(Math.cos(a) * 0.6, 1.36, Math.sin(a) * 0.6, 0.05, 0.22, 0.05, -a, 0, 0));
      }
      const body = new THREE.Mesh(b.build(), this.mProp);
      body.castShadow = body.receiveShadow = true;
      g.add(body);
      // A heap of coals; glows once lit.
      const cb = new Builder();
      for (let k = 0; k < 9; k++) {
        const a = rng.range(0, Math.PI * 2);
        const d = rng.range(0, 0.38);
        cb.geo(rng.pick(SH.rocks), trs(Math.cos(a) * d, 1.26 + rng.range(0, 0.05), Math.sin(a) * d, rng.range(0.09, 0.15), rng.range(0.06, 0.1), rng.range(0.09, 0.15), rng.range(0, 6)));
      }
      const cg = cb.build();
      cg.deleteAttribute('color');
      const coals = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: hdr(0x3a1008, 1) }));
      g.add(coals);
      const flames = this.addFlame(g, 0, 1.3, 0, 1.3);
      for (const f of flames) f.visible = false;
      this.group.add(g);
      const light: LightSource = { pos: new THREE.Vector3(p.x, 2.2, p.z), color: 0xff8a3a, intensity: 26, distance: 14, lit: false, phase: rng.range(0, 10), flicker: 0.25 };
      this.lights.push(light);
      this.braziers.push({ x: p.x, z: p.z, light, flames, coals, lit: false, age: 0 });
      this.solids.push({ x: p.x, z: p.z, r: 0.6 });
    }
  }

  lightBrazier(b: Brazier): void {
    if (b.lit) return;
    b.lit = true;
    b.light.lit = true;
    b.age = 0;
    for (const f of b.flames) f.visible = true;
    (b.coals.material as THREE.MeshBasicMaterial).color.copy(hdr(0xff5a1a, 2.5));
  }

  /** Torches on tall walls whose face the camera sees (their south side opens onto floor). */
  private buildSconces(rng: RNG, b: Builder): void {
    const c = this.c;
    const taken: number[] = [];
    for (let y = 0; y < c.rows; y++)
      for (let x = 0; x < c.cols; x++) {
        const i = y * c.cols + x;
        if (this.heights[i] !== WALL_H || !this.floorish(x, y + 1) || !this.floorish(x, y + 2)) continue;
        if (!rng.chance(0.3)) continue;
        if (taken.some((t) => Math.abs((t % c.cols) - x) + Math.abs(Math.floor(t / c.cols) - y) < 5)) continue;
        taken.push(i);
        const px = (x + 0.5) * CELL;
        const pz = (y + 1) * CELL + 0.05;
        b.color(0x2a2628);
        b.geo(chamferBox(0.18, 0.55, 0.1, 0.02), trs(px, 2.0, pz + 0.05, 1, 1, 1));
        b.geo(chamferBox(0.07, 0.07, 0.42, 0.015), trs(px, 2.18, pz + 0.26, 1, 1, 1, 0, -0.45));
        b.geo(loft([{ y: 0, r: 0.06 }, { y: 0.12, r: 0.15 }, { y: 0.16, r: 0.14 }], 6), trs(px, 2.26, pz + 0.44, 1, 1, 1));
        this.addFlame(this.group, px, 2.42, pz + 0.44, 0.7);
        this.lights.push({ pos: new THREE.Vector3(px, 2.6, pz + 0.9), color: 0xff9a4a, intensity: 12, distance: 10, lit: true, phase: rng.range(0, 10), flicker: 0.3 });
      }
  }

  private buildProps(rng: RNG, b: Builder, glow: Builder): void {
    const c = this.c;
    const edge: number[] = [];
    for (let y = 0; y < c.rows; y++)
      for (let x = 0; x < c.cols; x++) {
        const i = y * c.cols + x;
        if (!c.walk[i] || c.roomOf[i] < 0) continue;
        let walls = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!this.floorish(x + dx, y + dy)) walls++;
        if (walls >= 1) edge.push(i);
      }
    rng.shuffle(edge);
    const boneCol = 0xcfc3a2;
    let placed = 0;
    for (const i of edge) {
      if (placed > c.rooms.length * 4) break;
      const p = c.cellCenter(i);
      if (c.exitRooms.includes(c.roomOf[i])) continue;
      if (Math.hypot(p.x - c.start.x, p.z - c.start.z) < 3) continue;
      const roll = rng.next();
      const jx = p.x + rng.range(-0.3, 0.3);
      const jz = p.z + rng.range(-0.3, 0.3);
      if (roll < 0.35) this.addBreakable(jx, jz, rng);
      else if (roll < 0.6) {
        // Bone pile with a skull on top.
        for (let k = 0; k < 8; k++) {
          const a = rng.range(0, Math.PI * 2);
          const d = rng.range(0, 0.55);
          b.color(vary(rng, boneCol, 0.08));
          b.geo(PARTS.boneGeo(rng.range(0.35, 0.55), 0.028), trs(jx + Math.cos(a) * d, 0.04 + k * 0.012, jz + Math.sin(a) * d, 1, 1, 1, rng.range(0, 6), Math.PI / 2 + rng.range(-0.2, 0.2)));
        }
        b.color(vary(rng, boneCol, 0.05));
        b.geo(SH.skull, trs(jx, 0.16, jz, 0.13, 0.13, 0.13, rng.range(0, 6), rng.range(-0.4, 0.4)));
        b.color(0x0a0808);
        const sk = rng.range(0, 6);
        b.geo(SH.ico0, trs(jx + Math.sin(sk) * 0.11, 0.18, jz + Math.cos(sk) * 0.11, 0.04, 0.035, 0.04));
      } else if (roll < 0.8) {
        // Candle cluster on a wax puddle.
        b.color(0x8a8068);
        b.geo(jitter(loft([{ y: 0, r: 0.34 }, { y: 0.02, r: 0.28 }], 7), 0.04, i), trs(jx, 0, jz, 1, 1, 1));
        const n = rng.int(3, 6);
        for (let k = 0; k < n; k++) {
          const cx = jx + rng.range(-0.35, 0.35);
          const cz = jz + rng.range(-0.35, 0.35);
          const h = rng.range(0.15, 0.5);
          b.color(vary(rng, 0xe0d6b4, 0.05));
          b.geo(loft([{ y: 0, r: 0.06 }, { y: h * 0.9, r: 0.05 }, { y: h, r: 0.042 }], 6), trs(cx, 0, cz, 1, 1, 1, rng.range(0, 1)));
          glow.geo(SH.octa, trs(cx, h + 0.06, cz, 0.03, 0.065, 0.03));
        }
        const l = this.lights.find((q) => q.pos.distanceTo(new THREE.Vector3(jx, 0.6, jz)) < 5);
        if (!l) this.lights.push({ pos: new THREE.Vector3(jx, 0.8, jz), color: 0xffa050, intensity: 4, distance: 5, lit: true, phase: rng.range(0, 10), flicker: 0.2 });
      } else {
        // Rubble fallen from the wall.
        for (let k = 0; k < 6; k++) {
          b.color(vary(rng, STONE, 0.08));
          const s = rng.range(0.1, 0.28);
          b.geo(rng.pick(SH.rocks), trs(jx + rng.range(-0.6, 0.6), s * 0.4, jz + rng.range(-0.6, 0.6), s, s * rng.range(0.6, 0.9), s * rng.range(0.8, 1.2), rng.range(0, 6)));
        }
      }
      placed++;
    }
    // A sarcophagus with a carved effigy in the middle of some rooms.
    c.rooms.forEach((r, ri) => {
      if (ri === c.startRoom || ri === c.hallRoom || c.exitRooms.includes(ri) || r.w < 6 || r.h < 6 || !rng.chance(0.45)) return;
      const cx = r.cx;
      const cz = r.cz;
      if (!c.isOpen(cx, cz)) return;
      const rot = rng.chance(0.5) ? 0 : Math.PI / 2;
      const M = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
        const lx = rot ? z : x, lz = rot ? -x : z;
        return trs(cx + lx, y, cz + lz, sx, sy, sz, rot);
      };
      b.color(vary(rng, 0x48444e, 0.04));
      b.geo(chamferBox(1.05, 0.2, 2.3, 0.05), M(0, 0.1, 0));
      b.color(vary(rng, 0x5a5660, 0.04));
      b.geo(chamferBox(0.95, 0.55, 2.15, 0.05), M(0, 0.45, 0));
      b.color(vary(rng, 0x6a6670, 0.04));
      b.geo(chamferBox(1.12, 0.16, 2.35, 0.05), M(0, 0.8, 0));
      // Effigy: head on a pillow, body, folded hands.
      b.color(vary(rng, 0x7a7680, 0.03));
      b.geo(chamferBox(0.42, 0.08, 0.26, 0.03), M(0, 0.92, -0.82));
      b.geo(SH.skull, M(0, 0.99, -0.8, 0.11, 0.1, 0.12));
      b.geo(loft([{ y: -0.65, rx: 0.2, rz: 0.08 }, { y: -0.1, rx: 0.27, rz: 0.1 }, { y: 0.45, rx: 0.24, rz: 0.09 }], 6), trs(cx, 0.96, cz, 1, 1, 1, rot, Math.PI / 2));
      b.geo(SH.ico0, M(0, 1.08, -0.2, 0.09, 0.06, 0.12));
      this.solids.push({ x: cx, z: cz, r: 1.1 });
    });
  }

  private addBreakable(x: number, z: number, rng: RNG): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rng.range(0, Math.PI);
    const b = new Builder();
    const wood = 0x6a4a2c;
    const iron = 0x2e2a2a;
    if (rng.chance(0.5)) {
      // Barrel: bulging staves, two iron hoops, a lid.
      b.color(vary(rng, wood, 0.06));
      b.geo(loft([{ y: 0, r: 0.3 }, { y: 0.2, r: 0.35 }, { y: 0.42, r: 0.37 }, { y: 0.64, r: 0.35 }, { y: 0.84, r: 0.3 }], 9));
      b.color(iron);
      b.geo(loft([{ y: 0.15, r: 0.35 }, { y: 0.22, r: 0.365 }], 9, { open: true }));
      b.geo(loft([{ y: 0.62, r: 0.365 }, { y: 0.69, r: 0.345 }], 9, { open: true }));
      b.color(vary(rng, 0x4e3620, 0.05));
      b.geo(loft([{ y: 0.84, r: 0.27 }, { y: 0.86, r: 0.27 }], 9));
    } else {
      // Crate with an X brace on each side.
      b.color(vary(rng, wood, 0.06));
      b.geo(chamferBox(0.7, 0.7, 0.7, 0.04), trs(0, 0.35, 0, 1, 1, 1));
      b.color(vary(rng, 0x4e3620, 0.05));
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        const ox = Math.sin(a) * 0.36, oz = Math.cos(a) * 0.36;
        for (const d of [1, -1]) b.geo(chamferBox(0.09, 0.9, 0.04, 0.012), trs(ox, 0.35, oz, 1, 1, 1, a, 0, d * 0.78));
      }
      b.geo(chamferBox(0.74, 0.06, 0.74, 0.02), trs(0, 0.7, 0, 1, 1, 1));
    }
    const m = new THREE.Mesh(b.build(), this.mProp);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    this.group.add(g);
    this.breakables.push({ x, z, r: 0.42, obj: g, alive: true });
  }

  /** A way out: a glowing circle on the floor under a beam of light. */
  private buildExit(x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const rune = new THREE.Mesh(floorPlane, additive(hdr(0xf2b134, 1.4), TEX.rune, 0.8));
    rune.position.y = 0.05;
    rune.scale.set(EXIT_R * 2, 1, EXIT_R * 2);
    const fill = new THREE.Mesh(floorPlane, additive(hdr(0xffd890, 1.4), TEX.glow, 0.9));
    fill.position.y = 0.04;
    fill.visible = false;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), additive(hdr(0xffd890, 1.2), TEX.beam, 0.3));
    beam.position.y = 6;
    beam.scale.set(0.8, 12, 0.8);
    g.add(rune, fill, beam);
    this.group.add(g);
    this.lights.push({ pos: new THREE.Vector3(x, 2.5, z), color: 0xffc870, intensity: 30, distance: 12, lit: true, phase: 0, flicker: 0.05 });
    this.exits.push({ x, z, rune, fill, beam, progress: 0 });
  }

  /** A crate with gold bands and a lid that lifts. */
  addChest(x: number, z: number, turn: number): Chest {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    const part = (build: (b: Builder) => void): THREE.Mesh => {
      const b = new Builder();
      build(b);
      const m = new THREE.Mesh(b.build(), this.mProp);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    g.add(part((b) => {
      b.color(new THREE.Color(0x6a4a2c));
      b.geo(chamferBox(1.0, 0.5, 0.66, 0.04), trs(0, 0.25, 0, 1, 1, 1));
      b.color(new THREE.Color(0xb08432));
      for (const dx of [-0.36, 0.36]) b.geo(chamferBox(0.1, 0.52, 0.7, 0.02), trs(dx, 0.26, 0, 1, 1, 1));
    }));
    const lid = new THREE.Group();
    lid.position.set(0, 0.5, -0.33);
    lid.add(part((b) => {
      b.color(new THREE.Color(0x7a5632));
      b.geo(chamferBox(1.04, 0.2, 0.7, 0.05), trs(0, 0.1, 0.33, 1, 1, 1));
      b.color(new THREE.Color(0xb08432));
      for (const dx of [-0.36, 0.36]) b.geo(chamferBox(0.1, 0.23, 0.73, 0.02), trs(dx, 0.1, 0.33, 1, 1, 1));
      b.geo(chamferBox(0.16, 0.2, 0.08, 0.02), trs(0, 0.03, 0.69, 1, 1, 1));
    }));
    g.add(lid);
    const glow = glowSprite(0xf2b134, 0.6, 1.8);
    glow.position.y = 0.6;
    g.add(glow);
    this.group.add(g);
    const light: LightSource = { pos: new THREE.Vector3(x, 1.4, z), color: 0xf2b134, intensity: 6, distance: 6, lit: true, phase: x, flicker: 0.1 };
    this.lights.push(light);
    this.solids.push({ x, z, r: 0.55 });
    return { x, z, open: false, lid, glow, light };
  }

  openChest(c: Chest): void {
    c.open = true;
    c.lid.rotation.x = -1.9;
    c.glow.visible = false;
    c.light.lit = false;
  }

  private buildPentagram(): void {
    const h = this.c.hall;
    const m = new THREE.Mesh(floorPlane, additive(hdr(0xff2a1a, 0.35), TEX.pentagram, 0.8));
    m.position.set(h.x, 0.03, h.z);
    m.scale.set(15, 1, 15);
    this.group.add(m);
    this.pentagram = m;
  }

  private buildSpikes(): void {
    const c = this.c;
    const iron = std(0x2e2c30, 0.6, 0.3);
    const spikeMat = std(0x9a948c, 0.4, 0.5);
    const sb = new Builder();
    for (let gy = 0; gy < 4; gy++)
      for (let gx = 0; gx < 4; gx++) sb.geo(SH.cone4, trs(-0.6 + gx * 0.4, 0, -0.6 + gy * 0.4, 0.07, 0.6, 0.07, (gx + gy) * 0.4));
    const spikeGeo = sb.build();
    spikeGeo.deleteAttribute('color');
    const pb = new Builder();
    pb.geo(chamferBox(1.9, 0.08, 1.9, 0.03));
    for (let gy = 0; gy < 4; gy++)
      for (let gx = 0; gx < 4; gx++) pb.geo(chamferBox(0.16, 0.02, 0.16, 0.01), trs(-0.6 + gx * 0.4, 0.045, -0.6 + gy * 0.4, 1, 1, 1));
    const plateGeo = pb.build();
    plateGeo.deleteAttribute('color');
    for (const i of c.spikes) {
      const p = c.cellCenter(i);
      const plate = new THREE.Mesh(plateGeo, iron);
      plate.position.set(p.x, 0.0, p.z);
      plate.receiveShadow = true;
      const spikes = new THREE.Mesh(spikeGeo, spikeMat);
      spikes.position.set(p.x, -0.6, p.z);
      spikes.castShadow = true;
      const glow = new THREE.Mesh(floorPlane, additive(hdr(0xff3a1a, 1.5), TEX.ring, 0));
      glow.position.set(p.x, 0.09, p.z);
      glow.scale.set(2.2, 1, 2.2);
      this.group.add(plate, spikes, glow);
      this.spikes.push({ x: p.x, z: p.z, plate, spikes, glow, t: Math.random() * 3 });
    }
  }

  private seeThrough(m: THREE.MeshStandardMaterial): void {
    const u = this.seeU;
    this.seeMats.push(m);
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSee = u.uSee;
      shader.uniforms.uSeeDepth = u.uSeeDepth;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'void main() {',
          `uniform vec3 uSee;
uniform float uSeeDepth;
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0)); int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  return (m[i] + 0.5) / 16.0;
}
void main() {`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
{
  float dist = length(gl_FragCoord.xy - uSee.xy);
  float inCircle = 1.0 - smoothstep(uSee.z * 0.55, uSee.z, dist);
  float inFront = step(vViewPosition.z, uSeeDepth - 1.0);
  float fade = inCircle * inFront * 0.85;
  if (fade > 0.0 && bayer4(floor(gl_FragCoord.xy / 2.0)) < fade) discard;
}`,
        );
    };
    m.customProgramCacheKey = () => 'see-through';
  }

  setSeeThrough(px: number, py: number, radius: number, depth: number): void {
    this.seeU.uSee.value.set(px, py, radius);
    this.seeU.uSeeDepth.value = depth;
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    for (const f of this.flames) {
      if (!f.s.visible) continue;
      const k = 1 + Math.sin(t * 13 + f.phase) * 0.06 + Math.sin(t * 29 + f.phase * 2) * 0.05;
      f.s.scale.set(f.base * (2 - k) * 0.55, f.base * k, 1);
    }
    for (const b of this.braziers) {
      if (!b.lit) continue;
      b.age += dt;
    }
    for (const e of this.exits) {
      const k = e.progress;
      e.rune.rotation.y += dt * (0.3 + k * 2);
      (e.rune.material as THREE.MeshBasicMaterial).color.copy(hdr(0xf2b134, 1.4 + k * 1.4 + Math.sin(t * 3) * 0.2));
      (e.beam.material as THREE.MeshBasicMaterial).opacity = 0.3 + k * 0.5 + Math.sin(t * 3) * 0.05;
      e.fill.visible = k > 0;
      e.fill.scale.set(EXIT_R * 2.6 * k, 1, EXIT_R * 2.6 * k);
    }
    if (this.pentagram) this.pentagram.rotation.y += dt * 0.05;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry && !SHARED.has(m.geometry)) m.geometry.dispose();
    });
  }
}
