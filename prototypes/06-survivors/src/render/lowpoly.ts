// Low-poly modelling kit, after the faceted "POLYGON" look: continuous organic shapes made of
// a few dozen flat facets, matte flat colours, chunky chamfered blocks, jittered rocks.
// Everything returns non-indexed geometry, so every triangle gets its own flat normal.
import * as THREE from 'three';

/** One cross-section of a loft: an ellipse at height y, centred on (x, z). */
export interface Ring {
  y: number;
  /** Radius, or rx/rz for an ellipse. 0 makes a point (a tip). */
  r?: number;
  rx?: number;
  rz?: number;
  x?: number;
  z?: number;
}

export interface LoftOpts {
  /** Angle offset of the first vertex, radians. */
  rot?: number;
  /** Open arc [a0, a1] instead of a closed ring (no caps). Angle 0 is +x, PI/2 is +z. */
  arc?: [number, number];
  /** No caps at either end. */
  open?: boolean;
  /** Faces point inward (inside of a bowl). */
  flip?: boolean;
}

const _a = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _o = new THREE.Vector3();

class Tris {
  pos: number[] = [];
  /** Push a triangle, skipping degenerate ones, turned so its normal agrees with `out`. */
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, out: THREE.Vector3 | null, flip = false): void {
    _n.subVectors(b, a).cross(_o.subVectors(c, a));
    if (_n.lengthSq() < 1e-12) return;
    let swap = false;
    if (out) swap = _n.dot(out) < 0;
    if (flip) swap = !swap;
    if (swap) this.pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    else this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** Skin a list of rings (ordered along the axis) into a faceted solid. */
export function loft(rings: Ring[], sides = 8, o: LoftOpts = {}): THREE.BufferGeometry {
  const T = new Tris();
  const rot = o.rot ?? 0;
  const arc = o.arc;
  const n = arc ? sides + 1 : sides;
  const pts = rings.map((r) => {
    const rx = r.rx ?? r.r ?? 0;
    const rz = r.rz ?? r.r ?? 0;
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const a = arc ? arc[0] + ((arc[1] - arc[0]) * i) / sides : rot + (i / sides) * Math.PI * 2;
      out.push(new THREE.Vector3((r.x ?? 0) + Math.cos(a) * rx, r.y, (r.z ?? 0) + Math.sin(a) * rz));
    }
    return out;
  });
  const centre = (k: number) => new THREE.Vector3(rings[k].x ?? 0, rings[k].y, rings[k].z ?? 0);
  const segs = arc ? sides : sides;
  for (let k = 0; k < rings.length - 1; k++) {
    const A = pts[k];
    const B = pts[k + 1];
    const mid = centre(k).add(centre(k + 1)).multiplyScalar(0.5);
    for (let i = 0; i < segs; i++) {
      const j = arc ? i + 1 : (i + 1) % n;
      const p0 = A[i], p1 = A[j], p2 = B[j], p3 = B[i];
      // Outward = from the axis to the middle of this quad.
      const out = _c.copy(p0).add(p1).add(p2).add(p3).multiplyScalar(0.25).sub(mid);
      out.y = 0;
      if (out.lengthSq() < 1e-10) out.set(0, 1, 0);
      const ov = out.clone();
      T.tri(p0, p2, p1, ov, o.flip);
      T.tri(p0, p3, p2, ov, o.flip);
    }
  }
  if (!arc && !o.open) {
    for (const [k, nb] of [[0, 1], [rings.length - 1, rings.length - 2]] as const) {
      const r = rings[k];
      if ((r.rx ?? r.r ?? 0) === 0 && (r.rz ?? r.r ?? 0) === 0) continue;
      const c = centre(k);
      const out = c.clone().sub(centre(nb));
      if (out.lengthSq() < 1e-10) out.set(0, k === 0 ? -1 : 1, 0);
      for (let i = 0; i < n; i++) T.tri(c, pts[k][i], pts[k][(i + 1) % n], out, o.flip);
    }
  }
  return T.geometry();
}

/** A hanging limb from y = 0 down to y = -len, radii listed top to bottom (evenly spaced). */
export function limbGeo(radii: number[], len: number, sides = 6, rot = 0, zs?: number[]): THREE.BufferGeometry {
  const rings: Ring[] = radii.map((r, i) => ({ y: -len * (i / (radii.length - 1)), r, z: zs?.[i] ?? 0 }));
  rings.reverse();
  return loft(rings, sides, { rot });
}

/** Dome with a flat base at y = 0, radius 1, height 1. */
export function domeGeo(sides = 7, rings = 3): THREE.BufferGeometry {
  const rs: Ring[] = [];
  for (let k = 0; k <= rings; k++) {
    const a = (k / rings) * (Math.PI / 2);
    rs.push({ y: Math.sin(a), r: Math.cos(a) * (k === rings ? 0 : 1) });
  }
  return loft(rs, sides, { rot: Math.PI / sides });
}

// ---------- deterministic hash noise ----------
function hash(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(Math.round(x * 1000) | 0, 374761393) ^ Math.imul(Math.round(y * 1000) | 0, 668265263) ^ Math.imul(Math.round(z * 1000) | 0, 2147483647) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}

/**
 * Move every vertex by a hash of its position, so shared corners move together and the
 * surface stays closed. Gives stone, rock and chipped edges.
 */
export function jitter(g: THREE.BufferGeometry, amt: number, seed = 1, yAmt = amt): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x + hash(x, y, z, seed) * amt, y + hash(x, y, z, seed + 7) * yAmt, z + hash(x, y, z, seed + 13) * amt);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** A rock: an icosahedron pushed around. */
export function rockGeo(seed: number, detail = 0): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  return jitter(g, 0.28, seed);
}

// ---------- chamfered blocks, pushed straight into arrays ----------
const U = new THREE.Vector3();
const V = new THREE.Vector3();
const N = new THREE.Vector3();

/**
 * Collects flat-coloured, non-indexed triangles. Used to merge whole levels into one mesh
 * per material, with a colour per block.
 */
export class Builder {
  pos: number[] = [];
  col: number[] = [];
  private cr = 1;
  private cg = 1;
  private cb = 1;

  color(c: THREE.Color | number, k = 1): this {
    const col = typeof c === 'number' ? new THREE.Color(c) : c;
    this.cr = col.r * k;
    this.cg = col.g * k;
    this.cb = col.b * k;
    return this;
  }

  private v(p: THREE.Vector3): void {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(this.cr, this.cg, this.cb);
  }

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void {
    this.v(a);
    this.v(b);
    this.v(c);
  }

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /**
   * A block whose outer face sits at `o` (centre), facing `n`, spanning w along `u` and h
   * along `v`, reaching `d` back. Chamfer b on the front edges. No back face.
   * `lift` moves the four front corners along n (per corner) for uneven stone.
   */
  block(o: THREE.Vector3, u: THREE.Vector3, n: THREE.Vector3, w: number, h: number, d: number, b: number, lift?: [number, number, number, number]): void {
    U.copy(u).normalize();
    N.copy(n).normalize();
    V.crossVectors(N, U); // u x v = n  =>  v = n x u
    const hw = w / 2, hh = h / 2;
    const L = lift ?? [0, 0, 0, 0];
    const corner = (su: number, sv: number, inset: number, back: number, li: number) =>
      new THREE.Vector3().copy(o)
        .addScaledVector(U, su * (hw - inset))
        .addScaledVector(V, sv * (hh - inset))
        .addScaledVector(N, -back + li);
    const signs: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const front = signs.map(([su, sv], i) => corner(su, sv, b, 0, L[i]));
    const ring = signs.map(([su, sv], i) => corner(su, sv, 0, b, L[i] * 0.6));
    const backR = signs.map(([su, sv]) => corner(su, sv, 0, d, 0));
    this.quad(front[0], front[1], front[2], front[3]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(ring[i], ring[j], front[j], front[i]);
      this.quad(backR[i], backR[j], ring[j], ring[i]);
    }
  }

  /** Append a geometry (transformed), painting it the current colour. */
  geo(g: THREE.BufferGeometry, m?: THREE.Matrix4): void {
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      _a.fromBufferAttribute(p, i);
      if (m) _a.applyMatrix4(m);
      this.v(_a);
    }
    if (src !== g) src.dispose();
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
export function trs(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 {
  _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
  return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

/** A free-standing chamfered box (all six faces), centred, as its own geometry. */
export function chamferBox(w: number, h: number, d: number, b = 0.04): THREE.BufferGeometry {
  const B = new Builder();
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const o = new THREE.Vector3();
  // Each face is a block reaching back to the centre, so the six meet without gaps.
  B.block(o.set(0, 0, hd), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), w, h, hd, b);
  B.block(o.set(0, 0, -hd), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), w, h, hd, b);
  B.block(o.set(hw, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), d, h, hw, b);
  B.block(o.set(-hw, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), d, h, hw, b);
  B.block(o.set(0, hh, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), w, d, hh, b);
  B.block(o.set(0, -hh, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0), w, d, hh, b);
  const g = B.build();
  g.deleteAttribute('color');
  return g;
}

/** Faceted tube along a curve, tapering from r0 to r1 (horns, tails, chains of bone). */
export function taperTube(curve: THREE.Curve<THREE.Vector3>, seg: number, r0: number, r1: number, radial = 5): THREE.BufferGeometry {
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, c);
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  const out = g.toNonIndexed();
  g.dispose();
  out.deleteAttribute('uv');
  out.computeVertexNormals();
  return out;
}

/** Curve through points, for taperTube. */
export function curve(pts: [number, number, number][]): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
}
