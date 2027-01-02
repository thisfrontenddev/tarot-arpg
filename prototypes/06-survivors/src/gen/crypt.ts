/**
 * The arena on a grid of 2 m cells: a round open floor with braziers and pillars.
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
    /** True: a pentagram on the floor and no altar. */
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

/** Arena size, in cells. */
const SIZE = 42;
const RADIUS = 17;
/** World radius inside which the floor is clear of pillars (the Devil walks here). */
export const CLEAR_R = 24;

/**
 * One round, open arena. Braziers stand in three loose rings (the inner four are lit at the
 * start); pillars only near the wall, so the middle stays open.
 */
export function generateArena(seed: number): Crypt {
  const rng = new RNG(seed);
  const n = SIZE * SIZE;
  const walk = new Uint8Array(n);
  const deco = new Uint8Array(n);
  const roomOf = new Int16Array(n).fill(-1);
  const mid = SIZE / 2;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      if (Math.hypot(x + 0.5 - mid, y + 0.5 - mid) >= RADIUS) continue;
      walk[y * SIZE + x] = 1;
      roomOf[y * SIZE + x] = 0;
    }
  const ring = (count: number, r: number, turn: number, kind: (k: number) => Deco) => {
    for (let k = 0; k < count; k++) {
      const a = turn + (k / count) * Math.PI * 2;
      const i = Math.floor(mid + Math.sin(a) * r) * SIZE + Math.floor(mid + Math.cos(a) * r);
      walk[i] = 0;
      deco[i] = kind(k);
    }
  };
  ring(4, 3, Math.PI / 4, () => Deco.Brazier);
  ring(8, 8.5, rng.range(0, Math.PI), () => Deco.Brazier);
  ring(18, 14, rng.range(0, Math.PI), (k) => (k % 3 ? Deco.Pillar : Deco.Brazier));
  const hall: Room = { x: mid - RADIUS, y: mid - RADIUS, w: RADIUS * 2, h: RADIUS * 2, cx: mid * CELL, cz: mid * CELL };
  return new Crypt(SIZE, SIZE, walk, deco, roomOf, [hall], 0, 0, [], true);
}
