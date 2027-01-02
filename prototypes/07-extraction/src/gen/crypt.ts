/**
 * One large crypt on a grid of 2 m cells: rectangular rooms joined by 2-cell corridors (a
 * spanning tree plus a few loops), pillars, braziers, spike plates. Two exits lie far from the
 * start. The Devil's round hall hangs off one exit room, so no route has to cross it.
 * World space: x = column * CELL, z = row * CELL, y up.
 */
import { RNG } from './rng';

export const CELL = 2;

export interface Pt {
  x: number;
  z: number;
}

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
  /** World centre. */
  cx: number;
  cz: number;
}

export const enum Deco {
  None = 0,
  Pillar = 2,
  Brazier = 3,
}

export class Crypt {
  readonly width: number;
  readonly depth: number;

  constructor(
    readonly cols: number,
    readonly rows: number,
    /** 1 = floor you can stand on. */
    readonly walk: Uint8Array,
    /** Pillars and braziers: solid cells that are not walls. */
    readonly deco: Uint8Array,
    /** Room index per cell, -1 for corridors and walls. */
    readonly roomOf: Int16Array,
    readonly rooms: Room[],
    readonly startRoom: number,
    /** Exit rooms. The first is the one next to the Devil's hall. */
    readonly exitRooms: number[],
    /** The Devil's hall. */
    readonly hallRoom: number,
    readonly spikes: number[],
  ) {
    this.width = cols * CELL;
    this.depth = rows * CELL;
  }

  get start(): Pt {
    const r = this.rooms[this.startRoom];
    return { x: r.cx, z: r.cz };
  }

  get exits(): Pt[] {
    return this.exitRooms.map((i) => ({ x: this.rooms[i].cx, z: this.rooms[i].cz }));
  }

  get hall(): Pt {
    const r = this.rooms[this.hallRoom];
    return { x: r.cx, z: r.cz };
  }

  isFloorCell(cx: number, cy: number): boolean {
    return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows && this.walk[cy * this.cols + cx] === 1;
  }

  /** Solid for movement: walls, pillars, braziers. */
  isOpen(x: number, z: number): boolean {
    return this.isFloorCell(Math.floor(x / CELL), Math.floor(z / CELL));
  }

  circleOpen(x: number, z: number, r: number): boolean {
    if (!this.isOpen(x, z)) return false;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (!this.isOpen(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false;
    }
    return true;
  }

  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.6);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (!this.isOpen(ax + dx * t, az + dz * t)) return false;
    }
    return true;
  }

  cellIndex(x: number, z: number): number {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(x / CELL)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(z / CELL)));
    return cy * this.cols + cx;
  }

  cellCenter(i: number): Pt {
    return { x: ((i % this.cols) + 0.5) * CELL, z: (Math.floor(i / this.cols) + 0.5) * CELL };
  }

  roomAt(x: number, z: number): number {
    return this.roomOf[this.cellIndex(x, z)];
  }

  bfs(from: number, out?: Int32Array): Int32Array {
    return bfs(this.walk, this.cols, this.rows, from, out);
  }

  nearestFloor(x: number, z: number): Pt {
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(z / CELL);
    for (let r = 0; r < Math.max(this.cols, this.rows); r++)
      for (let yy = cy - r; yy <= cy + r; yy++)
        for (let xx = cx - r; xx <= cx + r; xx++) {
          if (Math.max(Math.abs(xx - cx), Math.abs(yy - cy)) !== r) continue;
          if (this.isFloorCell(xx, yy)) return { x: (xx + 0.5) * CELL, z: (yy + 0.5) * CELL };
        }
    return { x, z };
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

const COLS = 78;
const ROWS = 66;
/** Ordinary rooms, besides the Devil's hall. */
const ROOMS = 16;
/** The Devil's hall: radius in cells, and the square it needs. */
const HALL_R = 8.3;
const HALL = 17;
/** Walking distance from the start to either exit, and between the exits, in cells. */
const EXIT_FAR = 42;
const EXITS_APART = 26;

export function generateCrypt(seed: number): Crypt {
  const rng = new RNG(seed);
  for (let attempt = 0; attempt < 3000; attempt++) {
    const c = tryCrypt(rng);
    if (c) return c;
  }
  throw new Error('crypt generation failed');
}

function tryCrypt(rng: RNG): Crypt | null {
  const cols = COLS;
  const rows = ROWS;
  const n = cols * rows;
  const rooms: Room[] = [];
  const add = (x: number, y: number, w: number, h: number) => rooms.push({ x, y, w, h, cx: (x + w / 2) * CELL, cz: (y + h / 2) * CELL });

  // The hall goes near a corner, out of the way of most corridors.
  add(rng.chance(0.5) ? rng.int(3, 6) : cols - HALL - rng.int(3, 6), rng.chance(0.5) ? rng.int(3, 6) : rows - HALL - rng.int(3, 6), HALL, HALL);
  for (let tries = 0; tries < 600 && rooms.length < ROOMS + 1; tries++) {
    const w = rng.int(6, 10);
    const h = rng.int(6, 9);
    const x = rng.int(3, cols - w - 3);
    const y = rng.int(3, rows - h - 3);
    if (!rooms.some((r) => x < r.x + r.w + 3 && x + w + 3 > r.x && y < r.y + r.h + 3 && y + h + 3 > r.y)) add(x, y, w, h);
  }
  if (rooms.length < ROOMS + 1) return null;

  const walk = new Uint8Array(n);
  const deco = new Uint8Array(n);
  const roomOf = new Int16Array(n).fill(-1);
  const hall = rooms[0];
  rooms.forEach((r, ri) => {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) {
        if (ri === 0 && Math.hypot(x + 0.5 - r.x - r.w / 2, y + 0.5 - r.y - r.h / 2) >= HALL_R) continue;
        walk[y * cols + x] = 1;
        roomOf[y * cols + x] = ri;
      }
  });

  const centre = (r: Room) => [Math.floor(r.x + r.w / 2), Math.floor(r.y + r.h / 2)] as const;
  const gap = (a: number, b: number) => {
    const [ax, ay] = centre(rooms[a]);
    const [bx, by] = centre(rooms[b]);
    return Math.abs(ax - bx) + Math.abs(ay - by);
  };
  // Prim's spanning tree over the ordinary rooms, then extra links for loops.
  const inTree = [1];
  const edges: [number, number][] = [];
  while (inTree.length < rooms.length - 1) {
    let best = Infinity;
    let pair: [number, number] = [1, 1];
    for (const a of inTree)
      for (let b = 1; b < rooms.length; b++) {
        if (inTree.includes(b) || gap(a, b) >= best) continue;
        best = gap(a, b);
        pair = [a, b];
      }
    edges.push(pair);
    inTree.push(pair[1]);
  }
  for (let k = 0; k < 4; k++) {
    const a = rng.int(1, rooms.length - 1);
    const near = rooms.map((_, i) => i).filter((i) => i > 0 && i !== a && !edges.some((e) => e.includes(a) && e.includes(i))).sort((p, q) => gap(a, p) - gap(a, q));
    if (near.length) edges.push([a, near[0]]);
  }

  const corridorCells: number[] = [];
  /** An L of 2-cell corridor. Refuses to cut through the Devil's hall unless it leads there. */
  const link = (a: number, b: number): boolean => {
    const [ax, ay] = centre(rooms[a]);
    const [bx, by] = centre(rooms[b]);
    const first = rng.chance(0.5);
    for (const hFirst of [first, !first]) {
      const path: number[] = [];
      let clear = true;
      const step = (x: number, y: number) => {
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 2 || yy < 2 || xx >= cols - 2 || yy >= rows - 2) continue;
            if (a && b && xx >= hall.x - 1 && yy >= hall.y - 1 && xx <= hall.x + hall.w && yy <= hall.y + hall.h) clear = false;
            path.push(yy * cols + xx);
          }
      };
      for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) step(x, hFirst ? ay : by);
      for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) step(hFirst ? bx : ax, y);
      if (!clear) continue;
      for (const i of path) {
        if (!walk[i]) corridorCells.push(i);
        walk[i] = 1;
      }
      return true;
    }
    return false;
  };
  for (const [a, b] of edges) if (!link(a, b)) return null;

  const cellOf = (r: Room) => {
    const [x, y] = centre(r);
    return y * cols + x;
  };
  const from = (i: number) => bfs(walk, cols, rows, cellOf(rooms[i]));
  // One exit beside the hall; the start and the other exit as far off as they go.
  const ordinary = rooms.map((_, i) => i).slice(1);
  const exitA = ordinary.reduce((a, b) => (gap(0, b) < gap(0, a) ? b : a));
  const dA = from(exitA);
  const startRoom = ordinary.reduce((a, b) => (dA[cellOf(rooms[b])] > dA[cellOf(rooms[a])] ? b : a));
  const dS = from(startRoom);
  const score = (i: number) => Math.min(dS[cellOf(rooms[i])], dA[cellOf(rooms[i])] * (EXIT_FAR / EXITS_APART));
  const exitB = ordinary.filter((i) => i !== exitA && i !== startRoom).reduce((a, b) => (score(b) > score(a) ? b : a));
  const at = (d: Int32Array, i: number) => d[cellOf(rooms[i])];
  if (at(dS, exitA) < EXIT_FAR || at(dS, exitB) < EXIT_FAR || at(dA, exitB) < EXITS_APART) return null;
  link(exitA, 0);

  decorate(rng, rooms, walk, deco, cols, rows, startRoom, [exitA, exitB]);

  // Spike plates in some corridor cells away from rooms.
  const spikes: number[] = [];
  rng.shuffle(corridorCells);
  for (const i of corridorCells) {
    if (spikes.length >= 14) break;
    if (!walk[i] || roomOf[i] >= 0) continue;
    if (spikes.some((s) => Math.abs((s % cols) - (i % cols)) + Math.abs(Math.floor(s / cols) - Math.floor(i / cols)) < 6)) continue;
    spikes.push(i);
  }

  return new Crypt(cols, rows, walk, deco, roomOf, rooms, startRoom, [exitA, exitB], 0, spikes);
}

/** Pillars in big halls, braziers in two corners of each room; undone if they cut a path. */
function decorate(rng: RNG, rooms: Room[], walk: Uint8Array, deco: Uint8Array, cols: number, rows: number, startRoom: number, exitRooms: number[]): void {
  const place = (x: number, y: number, kind: Deco) => {
    const i = y * cols + x;
    if (!walk[i]) return;
    // Keep corridor mouths clear: no solid cell next to a floor cell outside the room.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const j = (y + dy) * cols + x + dx;
      if (walk[j] && deco[j] === Deco.None && !insideAnyRoom(rooms, x + dx, y + dy)) return;
    }
    walk[i] = 0;
    deco[i] = kind;
  };
  rooms.forEach((r, ri) => {
    if (ri === 0) {
      // The Devil's hall: a ring of pillars and braziers.
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        place(Math.floor(r.x + r.w / 2 + Math.cos(a) * 6), Math.floor(r.y + r.h / 2 + Math.sin(a) * 6), k % 2 ? Deco.Pillar : Deco.Brazier);
      }
      return;
    }
    if (r.w >= 7 && r.h >= 7 && !exitRooms.includes(ri)) {
      for (const [fx, fy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        place(Math.floor(r.x + (r.w - 1) * fx + 0.5), Math.floor(r.y + (r.h - 1) * fy + 0.5), Deco.Pillar);
      }
    }
    const corners = rng.shuffle([
      [r.x, r.y],
      [r.x + r.w - 1, r.y],
      [r.x, r.y + r.h - 1],
      [r.x + r.w - 1, r.y + r.h - 1],
    ]);
    const count = ri === startRoom ? 2 : rng.int(1, 2);
    for (let k = 0; k < count; k++) place(corners[k][0], corners[k][1], Deco.Brazier);
  });
  // Connectivity check: if any floor cell is cut off, drop all decorations.
  let first = -1;
  let total = 0;
  for (let i = 0; i < walk.length; i++) if (walk[i]) { total++; if (first < 0) first = i; }
  const d = bfs(walk, cols, rows, first);
  let reached = 0;
  for (let i = 0; i < d.length; i++) if (d[i] >= 0) reached++;
  if (reached < total) {
    for (let i = 0; i < walk.length; i++) if (deco[i]) { walk[i] = 1; deco[i] = Deco.None; }
  }
}

function insideAnyRoom(rooms: Room[], x: number, y: number): boolean {
  return rooms.some((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h);
}
