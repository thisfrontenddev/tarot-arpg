/**
 * Procedural dungeon on a 16 px grid:
 *  noise + cellular automata (or a carved canyon / round arena), largest region only,
 *  walls thickened so every wall block can show its 2-tile face, start and exit far apart.
 */
import { Noise2D, RNG } from './rng';

export const TILE = 16;

export interface Pt {
  x: number;
  y: number;
}

export interface GenParams {
  cols: number;
  rows: number;
  mode: 'cave' | 'canyon' | 'arena';
  fill: number;
  noiseScale: number;
  noiseWeight: number;
  caIters: number;
  canyonWidth: [number, number];
  arenaRadius: number;
}

export const DEFAULT_GEN: GenParams = {
  cols: 64,
  rows: 52,
  mode: 'cave',
  fill: 0.47,
  noiseScale: 0.09,
  noiseWeight: 0.6,
  caIters: 5,
  canyonWidth: [2.2, 3.6],
  arenaRadius: 15,
};

/** Wall margin in cells. */
const BORDER = 4;

export class Dungeon {
  readonly width: number;
  readonly height: number;

  constructor(
    readonly cols: number,
    readonly rows: number,
    /** 1 = floor. */
    readonly walk: Uint8Array,
    readonly start: Pt,
    readonly exit: Pt,
    readonly distFromStart: Int32Array,
    readonly mode: GenParams['mode'],
  ) {
    this.width = cols * TILE;
    this.height = rows * TILE;
  }

  isFloorCell(cx: number, cy: number): boolean {
    return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows && this.walk[cy * this.cols + cx] === 1;
  }

  isOpen(x: number, y: number): boolean {
    return this.isFloorCell(Math.floor(x / TILE), Math.floor(y / TILE));
  }

  /** Feet are a small circle; test centre and 8 points around it. */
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
    const steps = Math.ceil(Math.hypot(dx, dy) / 6);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (!this.isOpen(ax + dx * t, ay + dy * t)) return false;
    }
    return true;
  }

  cellIndex(x: number, y: number): number {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(x / TILE)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(y / TILE)));
    return cy * this.cols + cx;
  }

  cellCenter(i: number): Pt {
    return { x: ((i % this.cols) + 0.5) * TILE, y: (Math.floor(i / this.cols) + 0.5) * TILE };
  }

  pathDist(x: number, y: number): number {
    return this.distFromStart[this.cellIndex(x, y)];
  }

  bfs(from: number, out?: Int32Array): Int32Array {
    return bfs(this.walk, this.cols, this.rows, from, out);
  }

  /** Nearest floor cell centre to a point (spiral search). */
  nearestFloor(x: number, y: number): Pt {
    const cx = Math.floor(x / TILE);
    const cy = Math.floor(y / TILE);
    for (let r = 0; r < Math.max(this.cols, this.rows); r++) {
      for (let yy = cy - r; yy <= cy + r; yy++) {
        for (let xx = cx - r; xx <= cx + r; xx++) {
          if (Math.max(Math.abs(xx - cx), Math.abs(yy - cy)) !== r) continue;
          if (this.isFloorCell(xx, yy)) return { x: (xx + 0.5) * TILE, y: (yy + 0.5) * TILE };
        }
      }
    }
    return { x, y };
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

export function generateDungeon(seed: number, p: GenParams): Dungeon {
  const rng = new RNG(seed);
  for (let attempt = 0; attempt < 20; attempt++) {
    const d = tryGenerate(rng, p);
    if (d) return d;
  }
  const fb = tryGenerate(rng, { ...p, mode: 'arena', arenaRadius: Math.min(p.cols, p.rows) * 0.38 });
  if (!fb) throw new Error('dungeon generation failed');
  return fb;
}

function tryGenerate(rng: RNG, p: GenParams): Dungeon | null {
  const { cols, rows } = p;
  const n = cols * rows;
  const noise = new Noise2D(rng);
  let g: Uint8Array = new Uint8Array(n);
  const inBorder = (x: number, y: number) => x < BORDER || y < BORDER + 1 || x >= cols - BORDER || y >= rows - BORDER;
  let canyonEnds: [Pt, Pt] | null = null;

  if (p.mode === 'cave') {
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        if (inBorder(x, y)) continue;
        const v = noise.fbm(x * p.noiseScale, y * p.noiseScale, 3) * p.noiseWeight + rng.next() * (1 - p.noiseWeight);
        g[y * cols + x] = v > p.fill ? 1 : 0;
      }
  } else if (p.mode === 'canyon') {
    const spine: Pt[] = [];
    const amp = rows / 2 - BORDER - 5;
    const freq = (rng.range(2, 2.8) * Math.PI * 2) / cols;
    const phase = rng.range(0, Math.PI * 2);
    for (let x = BORDER + 3; x <= cols - BORDER - 4; x += 0.5) {
      spine.push({ x, y: rows / 2 + Math.sin(x * freq + phase) * amp * 0.85 + (noise.get(x * 0.08, 3.7) - 0.5) * 5 });
    }
    canyonEnds = [spine[0], spine[spine.length - 1]];
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        if (inBorder(x, y)) continue;
        let best = Infinity;
        let bx = 0;
        for (const s of spine) {
          const d = (s.x - x) ** 2 + (s.y - y) ** 2;
          if (d < best) { best = d; bx = s.x; }
        }
        const [w0, w1] = p.canyonWidth;
        const w = w0 + (w1 - w0) * noise.get(bx * 0.07, 9.1) + (noise.get(x * 0.25, y * 0.25) - 0.5) * 1.6;
        const pocket = Math.sqrt(best) < w + 3 && noise.fbm(x * 0.15, y * 0.15, 2) > 0.63;
        g[y * cols + x] = Math.sqrt(best) < w || pocket ? 1 : 0;
      }
  } else {
    const cx = cols / 2;
    const cy = rows / 2;
    const R = p.arenaRadius;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        if (inBorder(x, y)) continue;
        const d = Math.hypot(x - cx, (y - cy) * 1.15);
        g[y * cols + x] = d < R + (noise.fbm(x * 0.12, y * 0.12, 3) - 0.5) * 4 ? 1 : 0;
      }
  }

  g = cellularAutomata(g, cols, rows, p.mode === 'cave' ? p.caIters : 2);
  g = largestRegion(g, cols, rows);
  g = thickenWalls(g, cols, rows);
  g = largestRegion(g, cols, rows);

  let floor = 0;
  for (let i = 0; i < n; i++) floor += g[i];
  const minRatio = p.mode === 'canyon' ? 0.1 : p.mode === 'arena' ? 0.15 : 0.22;
  if (floor < n * minRatio) return null;

  const interior = (i: number) => {
    if (!g[i]) return false;
    const x = i % cols;
    const y = (i - x) / cols;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!g[(y + dy) * cols + x + dx]) return false;
    return true;
  };

  let start: number;
  let exit: number;
  if (p.mode === 'arena') {
    exit = nearestMatching(Math.floor(rows / 2) * cols + Math.floor(cols / 2), cols, rows, interior);
    start = nearestMatching(Math.floor(rows / 2 + p.arenaRadius * 0.6) * cols + Math.floor(cols / 2), cols, rows, interior);
  } else {
    let seedCell = -1;
    if (canyonEnds) seedCell = nearestMatching(Math.round(canyonEnds[0].y) * cols + Math.round(canyonEnds[0].x), cols, rows, interior);
    if (seedCell < 0) for (let i = 0; i < n; i++) if (interior(i)) { seedCell = i; break; }
    if (seedCell < 0) return null;
    start = canyonEnds ? seedCell : farthest(bfs(g, cols, rows, seedCell), interior);
    exit = farthest(bfs(g, cols, rows, start), interior);
  }
  if (start < 0 || exit < 0) return null;
  const dist = bfs(g, cols, rows, start);
  if (p.mode !== 'arena' && dist[exit] < (p.mode === 'canyon' ? cols * 0.75 : 55)) return null;
  const c = (i: number): Pt => ({ x: ((i % cols) + 0.5) * TILE, y: (Math.floor(i / cols) + 0.5) * TILE });
  return new Dungeon(cols, rows, g, c(start), c(exit), dist, p.mode);
}

/**
 * Any vertical wall run between two floors shorter than 3 cells is opened up,
 * so every north wall has room for its 2-tile face plus a top.
 */
function thickenWalls(g: Uint8Array, cols: number, rows: number): Uint8Array {
  const out = g.slice();
  for (let x = 0; x < cols; x++) {
    let y = 0;
    while (y < rows) {
      if (out[y * cols + x]) { y++; continue; }
      let e = y;
      while (e < rows && !out[e * cols + x]) e++;
      const len = e - y;
      if (y > 0 && e < rows && len < 3) for (let k = y; k < e; k++) out[k * cols + x] = 1;
      y = e;
    }
  }
  // Also remove single-cell wall pillars sticking out sideways.
  for (let y = 1; y < rows - 1; y++)
    for (let x = 1; x < cols - 1; x++) {
      const i = y * cols + x;
      if (!out[i] && out[i - 1] && out[i + 1]) out[i] = 1;
    }
  return out;
}

function nearestMatching(from: number, cols: number, rows: number, ok: (i: number) => boolean): number {
  const fx = from % cols;
  const fy = Math.floor(from / cols);
  for (let r = 0; r < Math.max(cols, rows); r++)
    for (let y = fy - r; y <= fy + r; y++)
      for (let x = fx - r; x <= fx + r; x++) {
        if (x < 0 || y < 0 || x >= cols || y >= rows || Math.max(Math.abs(x - fx), Math.abs(y - fy)) !== r) continue;
        if (ok(y * cols + x)) return y * cols + x;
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
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1; x < cols - 1; x++) {
        let walls = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && !cur[(y + dy) * cols + x + dx]) walls++;
        const i = y * cols + x;
        next[i] = walls >= 5 ? 0 : walls <= 3 ? 1 : cur[i];
      }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (x < BORDER || y < BORDER + 1 || x >= cols - BORDER || y >= rows - BORDER) next[y * cols + x] = 0;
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
      for (const k of [x > 0 ? j - 1 : -1, x < cols - 1 ? j + 1 : -1, j - cols, j + cols])
        if (k >= 0 && k < n && g[k] && label[k] < 0) { label[k] = cur; stack[sp++] = k; }
    }
    if (size > bestSize) { bestSize = size; bestLabel = cur; }
    cur++;
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = label[i] === bestLabel ? 1 : 0;
  return out;
}

/** Bridson Poisson-disk sampling over a rectangle. */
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
      for (let yy = Math.max(0, gy - 2); yy <= Math.min(gh - 1, gy + 2) && ok; yy++)
        for (let xx = Math.max(0, gx - 2); xx <= Math.min(gw - 1, gx + 2); xx++) {
          const id = grid[yy * gw + xx];
          if (id >= 0 && (pts[id].x - q.x) ** 2 + (pts[id].y - q.y) ** 2 < r * r) { ok = false; break; }
        }
      if (ok) { add(q); found = true; break; }
    }
    if (!found) { active[ai] = active[active.length - 1]; active.pop(); }
  }
  return pts;
}
