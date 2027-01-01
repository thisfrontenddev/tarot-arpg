// Small helper that accumulates textured quads into one BufferGeometry.
import * as THREE from 'three';
import { Frame, uvRect } from '../assets';

type V3 = [number, number, number];

export class QuadBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  quads = 0;

  /**
   * p0..p3 are the corners that map to the texture's top-left, top-right, bottom-right, bottom-left.
   * Winding is fixed up automatically so the face points along `n`.
   * `shade` gives a per-corner brightness (used for baked ambient occlusion).
   */
  add(p0: V3, p1: V3, p2: V3, p3: V3, n: V3, f: Frame, shade: [number, number, number, number] = [1, 1, 1, 1], tint: V3 = [1, 1, 1], flipU = false): number {
    const [u0, v0, u1, v1] = uvRect(f);
    const a = flipU ? u1 : u0;
    const b = flipU ? u0 : u1;
    const base = this.pos.length / 3;
    const pts = [p0, p1, p2, p3];
    const uvs = [a, v1, b, v1, b, v0, a, v0];
    for (let i = 0; i < 4; i++) {
      this.pos.push(...pts[i]);
      this.nor.push(...n);
      this.uv.push(uvs[i * 2], uvs[i * 2 + 1]);
      this.col.push(tint[0] * shade[i], tint[1] * shade[i], tint[2] * shade[i]);
    }
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1];
    const cy = e1[2] * e2[0] - e1[0] * e2[2];
    const cz = e1[0] * e2[1] - e1[1] * e2[0];
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    return this.quads++;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
