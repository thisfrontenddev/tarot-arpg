// XP gems: one instanced mesh, so a floor full of them costs a single draw call.
import * as THREE from 'three';
import { hdr } from './fx';

export const MAX_GEMS = 160;

export interface Gem {
  x: number;
  z: number;
  value: number;
  /** Flying to the hero. */
  pulled: boolean;
  age: number;
}

export class GemField {
  readonly list: Gem[] = [];
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: hdr(0x58c8ff, 1.6) }), MAX_GEMS);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** At the limit, the value goes into the closest gem, so no XP is lost. */
  drop(x: number, z: number, value: number): void {
    if (this.list.length < MAX_GEMS) {
      this.list.push({ x, z, value, pulled: false, age: Math.random() * 6 });
      return;
    }
    let best = this.list[0];
    for (const g of this.list) if (Math.hypot(g.x - x, g.z - z) < Math.hypot(best.x - x, best.z - z)) best = g;
    best.value += value;
  }

  clear(): void {
    this.list.length = 0;
    this.mesh.count = 0;
  }

  /** Pulls gems within `reach` to the hero. Returns the XP collected. */
  update(dt: number, hx: number, hz: number, reach: number): number {
    let got = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i];
      g.age += dt;
      const dx = hx - g.x;
      const dz = hz - g.z;
      const d = Math.hypot(dx, dz);
      if (d < reach) g.pulled = true;
      if (!g.pulled) continue;
      const step = 15 * dt;
      if (d < 0.5 + step) {
        got += g.value;
        this.list[i] = this.list[this.list.length - 1];
        this.list.pop();
        continue;
      }
      g.x += (dx / d) * step;
      g.z += (dz / d) * step;
    }
    this.list.forEach((g, i) => {
      const k = Math.min(0.34, 0.13 + Math.sqrt(g.value) * 0.03);
      this.q.setFromEuler(this.e.set(0, g.age * 2, 0));
      this.mesh.setMatrixAt(i, this.m.compose(this.p.set(g.x, 0.4 + Math.sin(g.age * 3) * 0.08, g.z), this.q, this.s.set(k, k * 1.6, k)));
    });
    this.mesh.count = this.list.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    return got;
  }
}
