// Turns a Crypt into 3D: flagstone floor with baked corner shade, brick walls (low on the
// camera side so they never hide the hero), pillars, braziers, wall sconces, props, the
// altar that ends a floor, spike plates. Static pieces are merged into a few big meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELL, Crypt, Deco } from '../gen/crypt';
import { RNG } from '../gen/rng';
import { TEX } from './textures';
import { additive, floorPlane, glowSprite, hdr } from './fx';
import { glowMat, std } from './models';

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

const flameCol = 0xff8a3a;

class Batch {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4): void {
    const g = geo.index ? geo.clone() : geo.clone();
    g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    let list = this.parts.get(mat);
    if (!list) this.parts.set(mat, (list = []));
    list.push(g.index ? g : g);
  }

  build(parent: THREE.Object3D, shadows = true): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [mat, geos] of this.parts) {
      const indexed = geos.map((g) => (g.index ? g : indexGeo(g)));
      const merged = mergeGeometries(indexed, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadows && !(mat instanceof THREE.MeshBasicMaterial);
      mesh.receiveShadow = !(mat instanceof THREE.MeshBasicMaterial);
      parent.add(mesh);
      out.push(mesh);
      for (const g of geos) g.dispose();
    }
    this.parts.clear();
    return out;
  }
}

function indexGeo(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const idx = new Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  g.setIndex(idx);
  return g;
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
function mat4(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 {
  Q.setFromEuler(E.set(rx, ry, rz));
  return M.compose(V.set(x, y, z), Q, S.set(sx, sy, sz));
}

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  cyl12: new THREE.CylinderGeometry(1, 1, 1, 12),
  bowl: new THREE.CylinderGeometry(1, 0.6, 1, 10, 1, true),
  cone6: new THREE.ConeGeometry(1, 1, 6),
  rock: new THREE.IcosahedronGeometry(1, 0),
  ico: new THREE.IcosahedronGeometry(1, 1),
  octa: new THREE.OctahedronGeometry(1, 0),
};

export class Level {
  readonly group = new THREE.Group();
  readonly lights: LightSource[] = [];
  readonly braziers: Brazier[] = [];
  readonly breakables: Breakable[] = [];
  readonly spikes: Spike[] = [];
  /** Static round obstacles (pillar bases, braziers, sarcophagi...). */
  readonly solids: { x: number; z: number; r: number }[] = [];
  readonly heights: Float32Array;
  altar: { x: number; z: number; ring: THREE.Mesh; beam: THREE.Mesh; gem: THREE.Mesh; light: LightSource; active: boolean } | null = null;
  pentagram: THREE.Mesh | null = null;
  private flames: { s: THREE.Sprite; base: number; phase: number }[] = [];
  private seeMats: THREE.MeshStandardMaterial[] = [];
  private seeU = { uSee: { value: new THREE.Vector3(-999, -999, 0) }, uSeeDepth: { value: 0 } };
  private time = 0;

  constructor(readonly c: Crypt, seed: number) {
    const rng = new RNG(seed ^ 0x5151);
    this.heights = this.computeHeights();
    const mWall = new THREE.MeshStandardMaterial({ map: TEX.wall, normalMap: TEX.wallN, roughness: 0.92, vertexColors: true });
    const mTop = new THREE.MeshStandardMaterial({ map: TEX.top, roughness: 1, color: 0x7a7480 });
    const mPillar = new THREE.MeshStandardMaterial({ map: TEX.wall, normalMap: TEX.wallN, roughness: 0.9, color: 0xb8b0a8 });
    for (const m of [mWall, mTop, mPillar]) this.seeThrough(m);
    this.buildFloor(rng);
    this.buildWalls(mWall, mTop);
    const batch = new Batch();
    const glow = new Batch();
    this.buildPillars(batch, mPillar);
    this.buildBraziers(rng);
    this.buildSconces(rng, batch);
    this.buildProps(rng, batch, glow);
    if (!c.boss) this.buildAltar();
    else this.buildPentagram();
    this.buildSpikes();
    batch.build(this.group);
    glow.build(this.group, false);
  }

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

  private buildFloor(rng: RNG): void {
    const c = this.c;
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const wallAt = (x: number, y: number) => (this.floorish(x, y) ? 0 : 1);
    // Corner shade: darker where walls meet the floor.
    const shade = (vx: number, vy: number) => {
      const w = wallAt(vx - 1, vy - 1) + wallAt(vx, vy - 1) + wallAt(vx - 1, vy) + wallAt(vx, vy);
      return [1, 0.62, 0.42, 0.3, 0.3][w];
    };
    for (let y = 0; y < c.rows; y++)
      for (let x = 0; x < c.cols; x++) {
        if (!this.floorish(x, y)) continue;
        const b = pos.length / 3;
        const tint = 0.9 + rng.next() * 0.12;
        for (const [vx, vy] of [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]]) {
          pos.push(vx * CELL, 0, vy * CELL);
          uv.push((vx * CELL) / 8, 1 - (vy * CELL) / 8);
          const s = shade(vx, vy) * tint;
          col.push(s, s, s);
        }
        idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ map: TEX.floor, normalMap: TEX.floorN, roughness: 0.88, vertexColors: true });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildWalls(mWall: THREE.Material, mTop: THREE.Material): void {
    const c = this.c;
    const sp: number[] = [], su: number[] = [], sc: number[] = [], si: number[] = [];
    const tp: number[] = [], tu: number[] = [], ti: number[] = [];
    const H = (x: number, y: number) => (x < 0 || y < 0 || x >= c.cols || y >= c.rows ? 0 : this.heights[y * c.cols + x]);
    const quad = (a: number[], b: number[], cc: number[], d: number[], uvs: number[][], shades: number[]) => {
      const base = sp.length / 3;
      for (const [k, p] of [a, b, cc, d].entries()) {
        sp.push(p[0], p[1], p[2]);
        su.push(uvs[k][0], uvs[k][1]);
        sc.push(shades[k], shades[k], shades[k]);
      }
      si.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const shadeAt = (y: number) => 0.45 + 0.55 * Math.min(1, y / 1.6);
    for (let y = 0; y < c.rows; y++)
      for (let x = 0; x < c.cols; x++) {
        const h = H(x, y);
        if (!h) continue;
        const x0 = x * CELL, x1 = x0 + CELL, z0 = y * CELL, z1 = z0 + CELL;
        // Sides: towards any neighbour lower than this wall.
        const sides: [number, number, number[], number[], number[], number[]][] = [
          [0, 1, [x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]], // south (+z)
          [0, -1, [x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0]], // north
          [1, 0, [x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1]], // east
          [-1, 0, [x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]], // west
        ];
        for (const [dx, dy, a, b, cc, d] of sides) {
          const nh = H(x + dx, y + dy);
          if (nh >= h) continue;
          const bottom = nh;
          const A = [a[0], bottom, a[2]], B = [b[0], bottom, b[2]];
          const u0 = dx === 0 ? a[0] / CELL : a[2] / CELL;
          const u1 = dx === 0 ? b[0] / CELL : b[2] / CELL;
          quad(A, B, cc, d, [[u0, bottom / CELL], [u1, bottom / CELL], [u1, h / CELL], [u0, h / CELL]], [shadeAt(bottom), shadeAt(bottom), shadeAt(h), shadeAt(h)]);
        }
        const base = tp.length / 3;
        tp.push(x0, h, z0, x0, h, z1, x1, h, z1, x1, h, z0);
        tu.push(x0 / 4, z0 / 4, x0 / 4, z1 / 4, x1 / 4, z1 / 4, x1 / 4, z0 / 4);
        ti.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    const side = new THREE.BufferGeometry();
    side.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    side.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
    side.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    side.setIndex(si);
    side.computeVertexNormals();
    const top = new THREE.BufferGeometry();
    top.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
    top.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2));
    top.setIndex(ti);
    top.computeVertexNormals();
    for (const [g, m] of [[side, mWall], [top, mTop]] as const) {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildPillars(batch: Batch, mat: THREE.Material): void {
    const c = this.c;
    const cap = std(0x4a4650, 0.9);
    this.seeThrough(cap);
    for (let i = 0; i < c.deco.length; i++) {
      if (c.deco[i] !== Deco.Pillar) continue;
      const p = c.cellCenter(i);
      batch.add(GEO.box, cap, mat4(p.x, 0.2, p.z, 1.5, 0.4, 1.5));
      batch.add(GEO.box, cap, mat4(p.x, 0.5, p.z, 1.25, 0.2, 1.25));
      batch.add(GEO.cyl8, mat, mat4(p.x, 0.6 + 1.6, p.z, 0.52, 3.2, 0.52, Math.PI / 8));
      batch.add(GEO.box, cap, mat4(p.x, 3.9, p.z, 1.4, 0.35, 1.4));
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
    const stone = std(0x5a5660, 0.9);
    const iron = std(0x2a2628, 0.5, 0.7);
    for (let i = 0; i < c.deco.length; i++) {
      if (c.deco[i] !== Deco.Brazier) continue;
      const p = c.cellCenter(i);
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, sx: number, sy: number, sz: number) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.y = y;
        mesh.scale.set(sx, sy, sz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
        return mesh;
      };
      add(GEO.cyl8, stone, 0.15, 0.55, 0.3, 0.55);
      add(GEO.cyl8, stone, 0.6, 0.3, 0.9, 0.3);
      const bowl = add(GEO.bowl, iron, 1.2, 0.6, 0.35, 0.6);
      (bowl.material as THREE.Material).side = THREE.DoubleSide;
      for (let k = 0; k < 3; k++) {
        const leg = add(GEO.box, iron, 1.0, 0.06, 0.5, 0.06);
        const a = (k / 3) * Math.PI * 2;
        leg.position.set(Math.cos(a) * 0.4, 1.05, Math.sin(a) * 0.4);
        leg.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4);
      }
      const coals = new THREE.Mesh(GEO.cyl12, new THREE.MeshBasicMaterial({ color: hdr(0x3a1008, 1) }));
      coals.position.y = 1.3;
      coals.scale.set(0.5, 0.05, 0.5);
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
  private buildSconces(rng: RNG, batch: Batch): void {
    const c = this.c;
    const iron = std(0x242022, 0.5, 0.7);
    const taken: number[] = [];
    for (let y = 0; y < c.rows; y++)
      for (let x = 0; x < c.cols; x++) {
        const i = y * c.cols + x;
        if (this.heights[i] !== WALL_H || !this.floorish(x, y + 1) || !this.floorish(x, y + 2)) continue;
        if (!rng.chance(0.3)) continue;
        if (taken.some((t) => Math.abs((t % c.cols) - x) + Math.abs(Math.floor(t / c.cols) - y) < 5)) continue;
        taken.push(i);
        const px = (x + 0.5) * CELL;
        const pz = (y + 1) * CELL;
        batch.add(GEO.box, iron, mat4(px, 2.0, pz + 0.12, 0.12, 0.5, 0.2));
        batch.add(GEO.box, iron, mat4(px, 2.2, pz + 0.3, 0.08, 0.08, 0.4, 0, 0.5));
        batch.add(GEO.bowl, iron, mat4(px, 2.35, pz + 0.45, 0.16, 0.14, 0.16));
        this.addFlame(this.group, px, 2.4, pz + 0.45, 0.7);
        this.lights.push({ pos: new THREE.Vector3(px, 2.6, pz + 0.9), color: 0xff9a4a, intensity: 12, distance: 10, lit: true, phase: rng.range(0, 10), flicker: 0.3 });
      }
  }

  private buildProps(rng: RNG, batch: Batch, glow: Batch): void {
    const c = this.c;
    const bone = std(0xcfc3a6, 0.85);
    const rock = std(0x3a3638, 0.95);
    const wax = std(0xd8cfb0, 0.7);
    const stone = std(0x4e4a52, 0.9);
    const stoneDark = std(0x35323a, 0.9);
    const flameGlow = glowMat(0xffb050, 6);
    const wood = std(0x4a3220, 0.9);
    const band = std(0x2a2422, 0.5, 0.7);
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
    const startRoom = c.boss ? -1 : c.startRoom;
    let placed = 0;
    for (const i of edge) {
      if (placed > c.rooms.length * 4) break;
      const p = c.cellCenter(i);
      if (c.roomOf[i] === c.exitRoom && !c.boss) continue;
      if (Math.hypot(p.x - c.start.x, p.z - c.start.z) < 3) continue;
      const roll = rng.next();
      const jx = p.x + rng.range(-0.3, 0.3);
      const jz = p.z + rng.range(-0.3, 0.3);
      if (roll < 0.35) this.addBreakable(jx, jz, rng, wood, band);
      else if (roll < 0.6) {
        // Bone pile.
        for (let k = 0; k < 7; k++) {
          const a = rng.range(0, Math.PI * 2);
          const d = rng.range(0, 0.6);
          batch.add(GEO.cyl8, bone, mat4(jx + Math.cos(a) * d, 0.05, jz + Math.sin(a) * d, 0.04, rng.range(0.35, 0.6), 0.04, rng.range(0, 3), Math.PI / 2));
        }
        batch.add(GEO.ico, bone, mat4(jx, 0.12, jz, 0.13, 0.14, 0.15, rng.range(0, 6)));
      } else if (roll < 0.8) {
        // Candle cluster.
        const n = rng.int(3, 6);
        for (let k = 0; k < n; k++) {
          const cx = jx + rng.range(-0.4, 0.4);
          const cz = jz + rng.range(-0.4, 0.4);
          const h = rng.range(0.15, 0.5);
          batch.add(GEO.cyl8, wax, mat4(cx, h / 2, cz, 0.05, h, 0.05));
          glow.add(GEO.ico, flameGlow, mat4(cx, h + 0.05, cz, 0.03, 0.06, 0.03));
        }
        const l = this.lights.find((q) => q.pos.distanceTo(new THREE.Vector3(jx, 0.6, jz)) < 5);
        if (!l) this.lights.push({ pos: new THREE.Vector3(jx, 0.8, jz), color: 0xffa050, intensity: 4, distance: 5, lit: true, phase: rng.range(0, 10), flicker: 0.2 });
      } else {
        // Rubble.
        for (let k = 0; k < 5; k++) batch.add(GEO.rock, rock, mat4(jx + rng.range(-0.6, 0.6), 0.08, jz + rng.range(-0.6, 0.6), rng.range(0.1, 0.25), rng.range(0.08, 0.18), rng.range(0.1, 0.25), rng.range(0, 6)));
      }
      placed++;
    }
    // A sarcophagus in the middle of some rooms.
    c.rooms.forEach((r, ri) => {
      if (ri === startRoom || ri === c.exitRoom || c.boss || r.w < 6 || r.h < 6 || !rng.chance(0.45)) return;
      const cx = r.cx;
      const cz = r.cz;
      if (!c.isOpen(cx, cz)) return;
      const rot = rng.chance(0.5) ? 0 : Math.PI / 2;
      batch.add(GEO.box, stoneDark, mat4(cx, 0.35, cz, 1.0, 0.7, 2.2, rot));
      batch.add(GEO.box, stone, mat4(cx, 0.78, cz, 1.15, 0.16, 2.35, rot));
      batch.add(GEO.box, stone, mat4(cx, 0.9, cz, 0.12, 0.08, 1.2, rot));
      batch.add(GEO.box, stone, mat4(cx, 0.9, cz + (rot ? 0 : -0.5), rot ? 0.12 : 0.7, 0.08, rot ? 0.7 : 0.12, rot));
      this.solids.push({ x: cx, z: cz, r: 1.1 });
    });
  }

  private addBreakable(x: number, z: number, rng: RNG, wood: THREE.Material, band: THREE.Material): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rng.range(0, Math.PI);
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, sx: number, sy: number, sz: number) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.y = y;
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    };
    if (rng.chance(0.5)) {
      part(GEO.cyl12, wood, 0.42, 0.34, 0.84, 0.34);
      part(GEO.cyl12, band, 0.2, 0.36, 0.06, 0.36);
      part(GEO.cyl12, band, 0.66, 0.36, 0.06, 0.36);
    } else {
      part(GEO.box, wood, 0.35, 0.7, 0.7, 0.7);
      part(GEO.box, band, 0.35, 0.74, 0.08, 0.74);
    }
    this.group.add(g);
    this.breakables.push({ x, z, r: 0.42, obj: g, alive: true });
  }

  private buildAltar(): void {
    const c = this.c;
    const e = c.exit;
    const stone = std(0x55505a, 0.85);
    const g = new THREE.Group();
    g.position.set(e.x, 0, e.z);
    for (const [y, s, h] of [[0.1, 3.2, 0.2], [0.3, 2.4, 0.2]] as const) {
      const m = new THREE.Mesh(GEO.box, stone);
      m.position.y = y;
      m.scale.set(s, h, s);
      m.receiveShadow = m.castShadow = true;
      g.add(m);
    }
    const ring = new THREE.Mesh(floorPlane, additive(hdr(0xf2b134, 0.5), TEX.rune, 0.6));
    ring.position.y = 0.42;
    ring.scale.set(2.3, 1, 2.3);
    g.add(ring);
    const gem = new THREE.Mesh(GEO.octa, new THREE.MeshStandardMaterial({ color: 0x3a2a10, emissive: 0xf2b134, emissiveIntensity: 0.3, roughness: 0.3, metalness: 0.5, flatShading: true }));
    gem.position.y = 1.6;
    gem.scale.set(0.3, 0.5, 0.3);
    g.add(gem);
    const beamMat = additive(hdr(0xffd890, 1.2), TEX.beam, 0);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), beamMat);
    beam.position.y = 6;
    beam.scale.set(1.0, 12, 1.0);
    g.add(beam);
    this.group.add(g);
    const light: LightSource = { pos: new THREE.Vector3(e.x, 2.5, e.z), color: 0xffc870, intensity: 0, distance: 12, lit: true, phase: 0, flicker: 0.05 };
    this.lights.push(light);
    this.altar = { x: e.x, z: e.z, ring, beam, gem, light, active: false };
  }

  activateAltar(): void {
    if (!this.altar) return;
    this.altar.active = true;
    this.altar.light.intensity = 30;
    (this.altar.gem.material as THREE.MeshStandardMaterial).emissiveIntensity = 3;
  }

  private buildPentagram(): void {
    const h = this.c.rooms[0];
    const m = new THREE.Mesh(floorPlane, additive(hdr(0xff2a1a, 0.35), TEX.pentagram, 0.8));
    m.position.set(h.cx, 0.03, h.cz);
    m.scale.set(15, 1, 15);
    this.group.add(m);
    this.pentagram = m;
  }

  private buildSpikes(): void {
    const c = this.c;
    const iron = std(0x2a282c, 0.5, 0.7);
    const spikeMat = std(0x9a948c, 0.35, 0.8);
    const cones: THREE.BufferGeometry[] = [];
    for (let gy = 0; gy < 4; gy++)
      for (let gx = 0; gx < 4; gx++) {
        const g = GEO.cone6.clone();
        g.applyMatrix4(mat4(-0.6 + gx * 0.4, 0.3, -0.6 + gy * 0.4, 0.07, 0.6, 0.07));
        cones.push(g);
      }
    const spikeGeo = mergeGeometries(cones)!;
    for (const i of c.spikes) {
      const p = c.cellCenter(i);
      const plate = new THREE.Mesh(GEO.box, iron);
      plate.position.set(p.x, 0.03, p.z);
      plate.scale.set(1.8, 0.06, 1.8);
      plate.receiveShadow = true;
      const spikes = new THREE.Mesh(spikeGeo, spikeMat);
      spikes.position.set(p.x, -0.6, p.z);
      spikes.castShadow = true;
      const glow = new THREE.Mesh(floorPlane, additive(hdr(0xff3a1a, 1.5), TEX.ring, 0));
      glow.position.set(p.x, 0.08, p.z);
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
    if (this.altar) {
      const a = this.altar;
      a.gem.rotation.y += dt * (a.active ? 2 : 0.4);
      a.gem.position.y = 1.6 + Math.sin(t * 2) * 0.1;
      const bm = a.beam.material as THREE.MeshBasicMaterial;
      bm.opacity += ((a.active ? 0.55 + Math.sin(t * 3) * 0.1 : 0) - bm.opacity) * Math.min(1, dt * 3);
      const rm = a.ring.material as THREE.MeshBasicMaterial;
      rm.color.copy(hdr(0xf2b134, a.active ? 2.2 + Math.sin(t * 4) * 0.4 : 0.35));
      a.ring.rotation.y += dt * 0.3;
    }
    if (this.pentagram) this.pentagram.rotation.y += dt * 0.05;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry && !(Object.values(GEO) as THREE.BufferGeometry[]).includes(m.geometry) && m.geometry !== floorPlane) m.geometry.dispose();
    });
  }
}
