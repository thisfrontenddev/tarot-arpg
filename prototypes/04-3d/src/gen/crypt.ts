/**
 * Crypt layout on a grid of 2 m cells: rectangular rooms joined by 2-cell corridors
 * (a spanning tree plus a loop or two), pillars in the big halls, braziers in corners,
 * spike plates in some corridors. The boss floor is one round hall behind an antechamber.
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
    readonly exitRoom: number,
    readonly spikes: number[],
    readonly boss: boolean,
  ) {
    this.width = cols * CELL;
    this.depth = rows * CELL;
  }

  get start(): Pt {
    const r = this.rooms[this.startRoom];
    return { x: r.cx, z: r.cz };
  }

  get exit(): Pt {
    const r = this.rooms[this.exitRoom];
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

export interface CryptParams {
  rooms: number;
  cols: number;
  rows: number;
}

export function generateCrypt(seed: number, p: CryptParams): Crypt {
  const rng = new RNG(seed);
  for (let attempt = 0; attempt < 40; attempt++) {
    const c = tryRooms(rng, p);
    if (c) return c;
  }
  throw new Error('crypt generation failed');
}

function tryRooms(rng: RNG, p: CryptParams): Crypt | null {
  const { cols, rows } = p;
  const n = cols * rows;
  const walk = new Uint8Array(n);
  const deco = new Uint8Array(n);
  const roomOf = new Int16Array(n).fill(-1);
  const rooms: Room[] = [];

  for (let tries = 0; tries < 400 && rooms.length < p.rooms; tries++) {
    const w = rng.int(5, 9);
    const h = rng.int(5, 8);
    const x = rng.int(3, cols - w - 3);
    const y = rng.int(3, rows - h - 3);
    const clash = rooms.some((r) => x < r.x + r.w + 3 && x + w + 3 > r.x && y < r.y + r.h + 3 && y + h + 3 > r.y);
    if (clash) continue;
    rooms.push({ x, y, w, h, cx: (x + w / 2) * CELL, cz: (y + h / 2) * CELL });
  }
  if (rooms.length < p.rooms) return null;

  rooms.forEach((r, ri) => {
    for (let yy = r.y; yy < r.y + r.h; yy++)
      for (let xx = r.x; xx < r.x + r.w; xx++) {
        walk[yy * cols + xx] = 1;
        roomOf[yy * cols + xx] = ri;
      }
  });

  // Prim's spanning tree over room centres, then one or two extra links for loops.
  const centre = (r: Room) => [Math.floor(r.x + r.w / 2), Math.floor(r.y + r.h / 2)] as const;
  const inTree = [0];
  const edges: [number, number][] = [];
  while (inTree.length < rooms.length) {
    let best = Infinity;
    let pair: [number, number] = [0, 0];
    for (const a of inTree)
      for (let b = 0; b < rooms.length; b++) {
        if (inTree.includes(b)) continue;
        const [ax, ay] = centre(rooms[a]);
        const [bx, by] = centre(rooms[b]);
        const d = Math.abs(ax - bx) + Math.abs(ay - by);
        if (d < best) { best = d; pair = [a, b]; }
      }
    edges.push(pair);
    inTree.push(pair[1]);
  }
  for (let k = 0; k < 2; k++) {
    const a = rng.int(0, rooms.length - 1);
    const b = rng.int(0, rooms.length - 1);
    if (a !== b) edges.push([a, b]);
  }
  const corridorCells: number[] = [];
  const carve = (x: number, y: number) => {
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 2 || yy < 2 || xx >= cols - 2 || yy >= rows - 2) continue;
        const i = yy * cols + xx;
        if (!walk[i]) corridorCells.push(i);
        walk[i] = 1;
      }
  };
  for (const [a, b] of edges) {
    const [ax, ay] = centre(rooms[a]);
    const [bx, by] = centre(rooms[b]);
    const hFirst = rng.chance(0.5);
    if (hFirst) {
      for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) carve(x, ay);
      for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) carve(bx, y);
    } else {
      for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) carve(ax, y);
      for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) carve(x, by);
    }
  }

  // Start: the room nearest the bottom-left; exit: the farthest by walking distance.
  let startRoom = 0;
  let bestScore = -Infinity;
  rooms.forEach((r, i) => {
    const s = r.cz - r.cx * 0.5;
    if (s > bestScore) { bestScore = s; startRoom = i; }
  });
  const cellOf = (r: Room) => Math.floor(r.cz / CELL) * cols + Math.floor(r.cx / CELL);
  const dist = bfs(walk, cols, rows, cellOf(rooms[startRoom]));
  let exitRoom = 0;
  let far = -1;
  rooms.forEach((r, i) => {
    const d = dist[cellOf(r)];
    if (d > far) { far = d; exitRoom = i; }
  });
  if (far < 24) return null;

  decorate(rng, rooms, walk, deco, cols, rows, startRoom, exitRoom);

  // Spike plates in some corridor cells away from rooms.
  const spikes: number[] = [];
  rng.shuffle(corridorCells);
  for (const i of corridorCells) {
    if (spikes.length >= 6) break;
    if (!walk[i] || roomOf[i] >= 0) continue;
    if (spikes.some((s) => Math.abs((s % cols) - (i % cols)) + Math.abs(Math.floor(s / cols) - Math.floor(i / cols)) < 6)) continue;
    spikes.push(i);
  }

  return new Crypt(cols, rows, walk, deco, roomOf, rooms, startRoom, exitRoom, spikes, false);
}

/** Pillars in big halls, braziers in two corners of each room; undone if they cut a path. */
function decorate(rng: RNG, rooms: Room[], walk: Uint8Array, deco: Uint8Array, cols: number, rows: number, startRoom: number, exitRoom: number): void {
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
    if (r.w >= 7 && r.h >= 7 && ri !== exitRoom) {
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

/** The boss floor: an antechamber, a short hall, and one great round chamber. */
export function generateBossCrypt(): Crypt {
  const cols = 40;
  const rows = 46;
  const n = cols * rows;
  const walk = new Uint8Array(n);
  const deco = new Uint8Array(n);
  const roomOf = new Int16Array(n).fill(-1);
  const ax = 20;
  const ay = 18;
  const R = 10.5;
  const hall: Room = { x: ax - 11, y: ay - 11, w: 22, h: 22, cx: ax * CELL, cz: ay * CELL };
  const ante: Room = { x: 17, y: 35, w: 6, h: 6, cx: 20 * CELL, cz: 38 * CELL };
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      // Octagon-ish circle.
      const dx = x + 0.5 - ax;
      const dy = y + 0.5 - ay;
      if (Math.hypot(dx, dy) < R && Math.abs(dx) + Math.abs(dy) < R * 1.3) {
        walk[i] = 1;
        roomOf[i] = 0;
      }
      if (x >= ante.x && x < ante.x + ante.w && y >= ante.y && y < ante.y + ante.h) {
        walk[i] = 1;
        roomOf[i] = 1;
      }
      if (x >= 19 && x < 21 && y >= ay + 8 && y < ante.y) walk[i] = 1;
    }
  // Ring of pillars and braziers around the hall.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.floor(ax + Math.cos(a) * (R - 2.2));
    const y = Math.floor(ay + Math.sin(a) * (R - 2.2));
    const i = y * cols + x;
    walk[i] = 0;
    deco[i] = k % 2 ? Deco.Pillar : Deco.Brazier;
  }
  for (const [x, y] of [[17, 35], [22, 35]]) {
    walk[y * cols + x] = 0;
    deco[y * cols + x] = Deco.Brazier;
  }
  return new Crypt(cols, rows, walk, deco, roomOf, [hall, ante], 1, 0, [], true);
}
