/**
 * Organic level generation:
 *  1. noise + random fill (or a carved canyon / round arena)
 *  2. cellular automata to grow cave shapes
 *  3. keep only the largest connected region
 *  4. blur the grid into a scalar field; collision and outlines both read this field
 *  5. marching squares on the field, then Chaikin smoothing, gives the wall outlines
 *  6. start and exit are the two ends of the longest path
 */
import { Noise2D, RNG } from './rng';

export interface Pt {
  x: number;
  y: number;
}

export interface GenParams {
  cols: number;
  rows: number;
  cell: number;
  mode: 'cave' | 'canyon' | 'arena';
  /** Cave: floor where noise mix > fill. Higher = more walls. */
  fill: number;
  noiseScale: number;
  /** 0..1: how much the fill follows smooth noise vs pure random. */
  noiseWeight: number;
  caIters: number;
  /** Canyon half-width range in cells. */
  canyonWidth: [number, number];
  /** Arena radius in cells. */
  arenaRadius: number;
}

export const DEFAULT_GEN: GenParams = {
  cols: 110,
  rows: 85,
  cell: 20,
  mode: 'cave',
  fill: 0.47,
  noiseScale: 0.07,
  noiseWeight: 0.6,
  caIters: 5,
  canyonWidth: [3, 6],
  arenaRadius: 26,
};

/** Wall margin in cells. Thick enough that the HUD never covers the player at the map edge. */
const BORDER = 7;

export class Level {
  readonly width: number;
  readonly height: number;

  constructor(
    readonly cols: number,
    readonly rows: number,
    readonly cell: number,
    /** 1 = floor, 0 = wall (largest region only). */
    readonly walk: Uint8Array,
    /** Smoothed field, 1 = floor. Iso line 0.5 is the wall edge. */
    readonly field: Float32Array,
    readonly start: Pt,
    readonly exit: Pt,
    /** Path distance in cells from the start (-1 = unreachable). */
    readonly distFromStart: Int32Array,
    /** Smoothed closed outlines in world pixels. */
    readonly contours: Pt[][],
  ) {
    this.width = cols * cell;
    this.height = rows * cell;
  }

  /** Bilinear sample of the field at a world position. */
  sample(x: number, y: number): number {
    const gx = x / this.cell - 0.5;
    const gy = y / this.cell - 0.5;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    if (ix < 0 || iy < 0 || ix >= this.cols - 1 || iy >= this.rows - 1) return 0;
    const fx = gx - ix;
    const fy = gy - iy;
    const i = iy * this.cols + ix;
    const f = this.field;
    const a = f[i];
    const b = f[i + 1];
    const c = f[i + this.cols];
    const d = f[i + this.cols + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  isOpen(x: number, y: number): boolean {
    return this.sample(x, y) >= 0.5;
  }

  circleOpen(x: number, y: number, r: number): boolean {
    if (!this.isOpen(x, y)) return false;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (!this.isOpen(x + Math.cos(a) * r, y + Math.sin(a) * r)) return false;
    }
    return true;
  }

  lineOfSight(ax: number, ay: number, bx: number, by: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    const steps = Math.ceil(len / 10);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (!this.isOpen(ax + dx * t, ay + dy * t)) return false;
    }
    return true;
  }

  cellIndex(x: number, y: number): number {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cell)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cell)));
    return cy * this.cols + cx;
  }

  cellCenter(i: number): Pt {
    return { x: ((i % this.cols) + 0.5) * this.cell, y: (Math.floor(i / this.cols) + 0.5) * this.cell };
  }

  /** Path distance (cells) from a world point over the walk grid. */
  pathDistFromStart(x: number, y: number): number {
    return this.distFromStart[this.cellIndex(x, y)];
  }

  /** BFS distance field from one cell, 4-connected. */
  bfs(from: number, out?: Int32Array): Int32Array {
    return bfs(this.walk, this.cols, this.rows, from, out);
  }

  /** For wall cells: distance in cells to the nearest floor (0 on floor). */
  wallDistance(): Int32Array {
    const n = this.cols * this.rows;
    const d = new Int32Array(n).fill(-1);
    const q = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let i = 0; i < n; i++) if (this.walk[i]) { d[i] = 0; q[qt++] = i; }
    while (qh < qt) {
      const i = q[qh++];
      const x = i % this.cols;
      const y = (i - x) / this.cols;
      const nb = [x > 0 ? i - 1 : -1, x < this.cols - 1 ? i + 1 : -1, y > 0 ? i - this.cols : -1, y < this.rows - 1 ? i + this.cols : -1];
      for (const j of nb) if (j >= 0 && d[j] < 0) { d[j] = d[i] + 1; q[qt++] = j; }
    }
    return d;
  }
}

function bfs(walk: Uint8Array, cols: number, rows: number, from: number, out?: Int32Array): Int32Array {
  const n = cols * rows;
  const d = out ?? new Int32Array(n);
  d.fill(-1);
  const q = new Int32Array(n);
  let qh = 0;
  let qt = 0;
  d[from] = 0;
  q[qt++] = from;
  while (qh < qt) {
    const i = q[qh++];
    const x = i % cols;
    const nd = d[i] + 1;
    if (x > 0 && walk[i - 1] && d[i - 1] < 0) { d[i - 1] = nd; q[qt++] = i - 1; }
    if (x < cols - 1 && walk[i + 1] && d[i + 1] < 0) { d[i + 1] = nd; q[qt++] = i + 1; }
    if (i >= cols && walk[i - cols] && d[i - cols] < 0) { d[i - cols] = nd; q[qt++] = i - cols; }
    if (i < n - cols && walk[i + cols] && d[i + cols] < 0) { d[i + cols] = nd; q[qt++] = i + cols; }
  }
  return d;
}

export function generateLevel(seed: number, p: GenParams): Level {
  const rng = new RNG(seed);
  for (let attempt = 0; attempt < 15; attempt++) {
    const lv = tryGenerate(rng, p);
    if (lv) return lv;
  }
  const fallback = tryGenerate(rng, { ...p, mode: 'arena', arenaRadius: Math.min(p.cols, p.rows) * 0.4 });
  if (!fallback) throw new Error('level generation failed');
  return fallback;
}

function tryGenerate(rng: RNG, p: GenParams): Level | null {
  const { cols, rows } = p;
  const n = cols * rows;
  const noise = new Noise2D(rng);
  let g: Uint8Array = new Uint8Array(n);
  const inBorder = (x: number, y: number) => x < BORDER || y < BORDER || x >= cols - BORDER || y >= rows - BORDER;

  let canyonEnds: [Pt, Pt] | null = null;

  if (p.mode === 'cave') {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (inBorder(x, y)) continue;
        const v = noise.fbm(x * p.noiseScale, y * p.noiseScale, 3) * p.noiseWeight + rng.next() * (1 - p.noiseWeight);
        g[y * cols + x] = v > p.fill ? 1 : 0;
      }
    }
  } else if (p.mode === 'canyon') {
    // A snaking spine from the left edge to the right edge.
    const spine: Pt[] = [];
    const amp = rows / 2 - BORDER - 8;
    const freq = rng.range(2.2, 3.2) * Math.PI * 2 / cols;
    const phase = rng.range(0, Math.PI * 2);
    for (let x = BORDER + 3; x <= cols - BORDER - 4; x += 0.5) {
      const wobble = (noise.get(x * 0.05, 7.3) - 0.5) * 10;
      spine.push({ x, y: rows / 2 + Math.sin(x * freq + phase) * amp * 0.85 + wobble });
    }
    canyonEnds = [spine[0], spine[spine.length - 1]];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (inBorder(x, y)) continue;
        let best = Infinity;
        let bestX = 0;
        for (const s of spine) {
          const d = (s.x - x) ** 2 + (s.y - y) ** 2;
          if (d < best) { best = d; bestX = s.x; }
        }
        const dist = Math.sqrt(best);
        const [w0, w1] = p.canyonWidth;
        const w = w0 + (w1 - w0) * noise.get(bestX * 0.06, 3.1) + (noise.get(x * 0.2, y * 0.2) - 0.5) * 3;
        // Side pockets: noisy alcoves just outside the canyon.
        const pocket = dist < w + 6 && noise.fbm(x * 0.12, y * 0.12, 2) > 0.62;
        g[y * cols + x] = dist < w || pocket ? 1 : 0;
      }
    }
  } else {
    const cx = cols / 2;
    const cy = rows / 2;
    const R = p.arenaRadius;
    const pillars: Pt[] = [];
    const pa = rng.range(0, Math.PI);
    for (let k = 0; k < 4; k++) {
      const a = pa + (k * Math.PI) / 2;
      pillars.push({ x: cx + Math.cos(a) * R * 0.58, y: cy + Math.sin(a) * R * 0.58 });
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (inBorder(x, y)) continue;
        const d = Math.hypot(x - cx, y - cy);
        const edge = R + (noise.fbm(x * 0.1, y * 0.1, 3) - 0.5) * 9;
        let floor = d < edge;
        for (const pl of pillars) if (Math.hypot(x - pl.x, y - pl.y) < 2.2) floor = false;
        g[y * cols + x] = floor ? 1 : 0;
      }
    }
  }

  g = cellularAutomata(g, cols, rows, p.mode === 'cave' ? p.caIters : 2);

  // Largest region, then blur, then re-threshold so grid and field agree.
  let walk = largestRegion(g, cols, rows);
  let field = blur(walk, cols, rows);
  const thresh = new Uint8Array(n);
  for (let i = 0; i < n; i++) thresh[i] = field[i] >= 0.5 ? 1 : 0;
  walk = largestRegion(thresh, cols, rows);
  field = blur(walk, cols, rows);
  for (let i = 0; i < n; i++) if (field[i] < 0.5) walk[i] = 0;
  walk = largestRegion(walk, cols, rows);

  let floorCount = 0;
  for (let i = 0; i < n; i++) floorCount += walk[i];
  const minRatio = p.mode === 'canyon' ? 0.1 : p.mode === 'arena' ? 0.15 : 0.22;
  if (floorCount < n * minRatio) return null;

  // Cells deep inside the floor make good start/exit spots.
  const interior = (i: number) => walk[i] === 1 && field[i] > 0.97;

  let start: number;
  let exit: number;
  if (p.mode === 'arena') {
    const cx = Math.floor(cols / 2);
    const cy = Math.floor(rows / 2);
    exit = nearestMatching(cy * cols + cx, cols, rows, interior);
    start = nearestMatching(Math.floor(cy + p.arenaRadius * 0.7) * cols + cx, cols, rows, interior);
  } else {
    let seedCell = -1;
    if (canyonEnds) seedCell = nearestMatching(Math.round(canyonEnds[0].y) * cols + Math.round(canyonEnds[0].x), cols, rows, interior);
    if (seedCell < 0) for (let i = 0; i < n; i++) if (interior(i)) { seedCell = i; break; }
    if (seedCell < 0) return null;
    const d0 = bfs(walk, cols, rows, seedCell);
    start = canyonEnds ? seedCell : farthest(d0, interior);
    const d1 = bfs(walk, cols, rows, start);
    exit = farthest(d1, interior);
  }
  if (start < 0 || exit < 0) return null;
  const distFromStart = bfs(walk, cols, rows, start);
  if (p.mode !== 'arena' && distFromStart[exit] < (p.mode === 'canyon' ? cols * 0.8 : 60)) return null;

  const contours = marchingSquares(field, cols, rows, p.cell).map((c) => chaikin(chaikin(c)));
  const center = (i: number): Pt => ({ x: ((i % cols) + 0.5) * p.cell, y: (Math.floor(i / cols) + 0.5) * p.cell });
  return new Level(cols, rows, p.cell, walk, field, center(start), center(exit), distFromStart, contours);
}

function nearestMatching(from: number, cols: number, rows: number, ok: (i: number) => boolean): number {
  // Spiral search by growing squares.
  const fx = from % cols;
  const fy = Math.floor(from / cols);
  for (let r = 0; r < Math.max(cols, rows); r++) {
    for (let y = fy - r; y <= fy + r; y++) {
      for (let x = fx - r; x <= fx + r; x++) {
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        if (Math.max(Math.abs(x - fx), Math.abs(y - fy)) !== r) continue;
        const i = y * cols + x;
        if (ok(i)) return i;
      }
    }
  }
  return -1;
}

function farthest(d: Int32Array, ok: (i: number) => boolean): number {
  let best = -1;
  let bi = -1;
  for (let i = 0; i < d.length; i++) if (d[i] > best && ok(i)) { best = d[i]; bi = i; }
  return bi;
}

function cellularAutomata(g: Uint8Array, cols: number, rows: number, iters: number): Uint8Array {
  let cur = g;
  for (let it = 0; it < iters; it++) {
    const next = new Uint8Array(cur.length);
    for (let y = BORDER; y < rows - BORDER; y++) {
      for (let x = BORDER; x < cols - BORDER; x++) {
        let walls = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && !cur[(y + dy) * cols + x + dx]) walls++;
        const i = y * cols + x;
        next[i] = walls >= 5 ? 0 : walls <= 3 ? 1 : cur[i];
      }
    }
    cur = next;
  }
  return cur;
}

function largestRegion(g: Uint8Array, cols: number, rows: number): Uint8Array {
  const n = cols * rows;
  const label = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  let bestLabel = -1;
  let bestSize = 0;
  let cur = 0;
  for (let i = 0; i < n; i++) {
    if (!g[i] || label[i] >= 0) continue;
    let sp = 0;
    stack[sp++] = i;
    label[i] = cur;
    let size = 0;
    while (sp) {
      const j = stack[--sp];
      size++;
      const x = j % cols;
      const nb = [x > 0 ? j - 1 : -1, x < cols - 1 ? j + 1 : -1, j - cols, j + cols];
      for (const k of nb) if (k >= 0 && k < n && g[k] && label[k] < 0) { label[k] = cur; stack[sp++] = k; }
    }
    if (size > bestSize) { bestSize = size; bestLabel = cur; }
    cur++;
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = label[i] === bestLabel ? 1 : 0;
  // Bound rows stay walls.
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (x < BORDER || y < BORDER || x >= cols - BORDER || y >= rows - BORDER) out[y * cols + x] = 0;
  return out;
}

/** 3x3 Gaussian blur of a binary grid. */
function blur(g: Uint8Array, cols: number, rows: number): Float32Array {
  const out = new Float32Array(cols * rows);
  const k = [1, 2, 1, 2, 4, 2, 1, 2, 1];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      let s = 0;
      let ki = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += g[(y + dy) * cols + x + dx] * k[ki++];
      out[y * cols + x] = s / 16;
    }
  }
  return out;
}

/** Marching squares on the cell-centre lattice at iso 0.5, chained into closed loops. */
function marchingSquares(f: Float32Array, cols: number, rows: number, cell: number): Pt[][] {
  const iso = 0.5;
  const H = (i: number, j: number) => (j * cols + i) * 2;
  const V = (i: number, j: number) => (j * cols + i) * 2 + 1;
  const adj = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const tl = f[j * cols + i];
      const tr = f[j * cols + i + 1];
      const br = f[(j + 1) * cols + i + 1];
      const bl = f[(j + 1) * cols + i];
      const c = (tl >= iso ? 8 : 0) | (tr >= iso ? 4 : 0) | (br >= iso ? 2 : 0) | (bl >= iso ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const top = H(i, j);
      const bottom = H(i, j + 1);
      const left = V(i, j);
      const right = V(i + 1, j);
      const centerIn = (tl + tr + br + bl) / 4 >= iso;
      switch (c) {
        case 1: case 14: link(left, bottom); break;
        case 2: case 13: link(bottom, right); break;
        case 3: case 12: link(left, right); break;
        case 4: case 11: link(top, right); break;
        case 6: case 9: link(top, bottom); break;
        case 7: case 8: link(top, left); break;
        case 5:
          if (centerIn) { link(top, left); link(bottom, right); } else { link(top, right); link(left, bottom); }
          break;
        case 10:
          if (centerIn) { link(top, right); link(left, bottom); } else { link(top, left); link(bottom, right); }
          break;
      }
    }
  }
  const pos = (id: number): Pt => {
    const base = id >> 1;
    const i = base % cols;
    const j = Math.floor(base / cols);
    if ((id & 1) === 0) {
      const a = f[j * cols + i];
      const b = f[j * cols + i + 1];
      const t = (iso - a) / (b - a || 1e-6);
      return { x: (i + 0.5 + t) * cell, y: (j + 0.5) * cell };
    }
    const a = f[j * cols + i];
    const b = f[(j + 1) * cols + i];
    const t = (iso - a) / (b - a || 1e-6);
    return { x: (i + 0.5) * cell, y: (j + 0.5 + t) * cell };
  };
  const visited = new Set<number>();
  const loops: Pt[][] = [];
  for (const startId of adj.keys()) {
    if (visited.has(startId)) continue;
    const loop: Pt[] = [];
    let prev = -1;
    let cur = startId;
    for (let guard = 0; guard < 200000; guard++) {
      visited.add(cur);
      loop.push(pos(cur));
      const nb = adj.get(cur)!;
      const next = nb[0] !== prev ? nb[0] : nb[1];
      if (next === undefined || next === startId || visited.has(next)) break;
      prev = cur;
      cur = next;
    }
    if (loop.length >= 4) loops.push(loop);
  }
  return loops;
}

function chaikin(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
    out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
  }
  return out;
}

/** Bridson Poisson-disk sampling over a rectangle. Filter the result for the area you want. */
export function poisson(rng: RNG, w: number, h: number, r: number, k = 20): Pt[] {
  const cs = r / Math.SQRT2;
  const gw = Math.ceil(w / cs);
  const gh = Math.ceil(h / cs);
  const grid = new Int32Array(gw * gh).fill(-1);
  const pts: Pt[] = [];
  const active: number[] = [];
  const add = (p: Pt) => {
    pts.push(p);
    active.push(pts.length - 1);
    grid[Math.floor(p.y / cs) * gw + Math.floor(p.x / cs)] = pts.length - 1;
  };
  add({ x: rng.range(0, w), y: rng.range(0, h) });
  while (active.length) {
    const ai = Math.floor(rng.next() * active.length);
    const p = pts[active[ai]];
    let found = false;
    for (let t = 0; t < k; t++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(r, 2 * r);
      const q = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
      if (q.x < 0 || q.y < 0 || q.x >= w || q.y >= h) continue;
      const gx = Math.floor(q.x / cs);
      const gy = Math.floor(q.y / cs);
      let ok = true;
      for (let yy = Math.max(0, gy - 2); yy <= Math.min(gh - 1, gy + 2) && ok; yy++) {
        for (let xx = Math.max(0, gx - 2); xx <= Math.min(gw - 1, gx + 2); xx++) {
          const id = grid[yy * gw + xx];
          if (id >= 0 && (pts[id].x - q.x) ** 2 + (pts[id].y - q.y) ** 2 < r * r) { ok = false; break; }
        }
      }
      if (ok) { add(q); found = true; break; }
    }
    if (!found) {
      active[ai] = active[active.length - 1];
      active.pop();
    }
  }
  return pts;
}
