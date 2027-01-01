// Spell and hit effects in 3D: flash lights, spark bursts, floor telegraphs, lightning, swing arcs.
// Everything bright uses HDR colours (> 1) so the bloom pass makes it glow.
import * as THREE from 'three';
import { FX } from './pixel';

const FLASH_POOL = 5;
const SPARKS = 600;
const V_STRETCH = 1.3; // camera-facing planes are stretched so circles stay round under the tilt

interface Flash {
  light: THREE.PointLight;
  life: number;
  max: number;
  peak: number;
}

interface Timed {
  obj: THREE.Object3D;
  life: number;
  max: number;
  update?: (k: number, dt: number) => void;
}

export interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  done: boolean;
}

const planeV = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  return g;
})();
const planeFloor = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
})();

export function hdr(hex: number, k: number): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(k);
}

export class Effects {
  private flashes: Flash[] = [];
  private timed: Timed[] = [];
  private sparkPos = new Float32Array(SPARKS * 3);
  private sparkCol = new Float32Array(SPARKS * 3);
  private sparkVel = new Float32Array(SPARKS * 3);
  private sparkLife = new Float32Array(SPARKS);
  private sparkNext = 0;
  private sparks: THREE.Points;

  constructor(readonly scene: THREE.Scene) {
    for (let i = 0; i < FLASH_POOL; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 1.6);
      scene.add(l);
      this.flashes.push({ light: l, life: 0, max: 1, peak: 0 });
    }
    const g = new THREE.BufferGeometry();
    for (let i = 0; i < SPARKS; i++) this.sparkPos[i * 3 + 1] = -100;
    g.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));
    const m = new THREE.PointsMaterial({
      map: FX.dot,
      size: 0.12,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparks = new THREE.Points(g, m);
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
  }

  /** A short burst of real light (it lights walls, floor and sprites). */
  light(x: number, y: number, z: number, color: number, peak: number, dur: number, dist = 10): void {
    let f = this.flashes.find((q) => q.life <= 0);
    if (!f) f = this.flashes.reduce((a, b) => (a.life < b.life ? a : b));
    f.light.position.set(x, y, z);
    f.light.color.set(color);
    f.light.distance = dist;
    f.life = f.max = dur;
    f.peak = peak;
  }

  burst(x: number, y: number, z: number, color: number, n: number, speed = 3, up = 2, bright = 2.5): void {
    const c = hdr(color, bright);
    for (let k = 0; k < n; k++) {
      const i = this.sparkNext;
      this.sparkNext = (this.sparkNext + 1) % SPARKS;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.sparkPos[i * 3] = x;
      this.sparkPos[i * 3 + 1] = y;
      this.sparkPos[i * 3 + 2] = z;
      this.sparkVel[i * 3] = Math.cos(a) * s;
      this.sparkVel[i * 3 + 1] = up * (0.4 + Math.random());
      this.sparkVel[i * 3 + 2] = Math.sin(a) * s;
      this.sparkCol[i * 3] = c.r;
      this.sparkCol[i * 3 + 1] = c.g;
      this.sparkCol[i * 3 + 2] = c.b;
      this.sparkLife[i] = 0.35 + Math.random() * 0.45;
    }
  }

  /** Floor telegraph ring. Call `fill` each frame with 0..1 progress. */
  ring(x: number, z: number, r: number, color: number, opacity = 0.8): Ring {
    const mat = new THREE.MeshBasicMaterial({ map: FX.ring, transparent: true, depthWrite: false, opacity, blending: THREE.AdditiveBlending });
    mat.color.copy(hdr(color, 1.6));
    const mesh = new THREE.Mesh(planeFloor, mat);
    mesh.position.set(x, 0.03, z);
    mesh.scale.set(r * 2, 1, r * 2);
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    return { mesh, mat, done: false };
  }

  endRing(r: Ring): void {
    r.done = true;
    r.mesh.removeFromParent();
    r.mat.dispose();
  }

  /** Dark scorch mark that fades out. */
  scorch(x: number, z: number, r: number): void {
    const mat = new THREE.MeshBasicMaterial({ map: FX.blob, transparent: true, depthWrite: false, opacity: 0.8 });
    const mesh = new THREE.Mesh(planeFloor, mat);
    mesh.position.set(x, 0.02, z);
    mesh.scale.set(r * 2.2, 1, r * 2.2);
    this.scene.add(mesh);
    this.timed.push({ obj: mesh, life: 3, max: 3, update: (k) => (mat.opacity = 0.8 * k) });
  }

  lightning(x: number, z: number): void {
    const mat = new THREE.MeshBasicMaterial({ map: FX.lightning, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    mat.color.copy(hdr(0xc8d8ff, 5));
    const mesh = new THREE.Mesh(planeV, mat);
    mesh.position.set(x, 6, z);
    mesh.scale.set(1.6, 12, 1);
    this.scene.add(mesh);
    this.timed.push({
      obj: mesh,
      life: 0.28,
      max: 0.28,
      update: (k) => {
        mat.opacity = k;
        mesh.scale.x = 1.6 * (0.6 + k * 0.6);
      },
    });
    this.light(x, 2.5, z + 0.5, 0xc0d4ff, 60, 0.35, 16);
    this.burst(x, 0.2, z, 0xbcd0ff, 40, 5, 3, 3);
  }

  slash(x: number, y: number, z: number, angle: number, color: number, size = 1.6): void {
    const mat = new THREE.MeshBasicMaterial({ map: FX.slash, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    mat.color.copy(hdr(color, 2.2));
    const mesh = new THREE.Mesh(planeV, mat);
    mesh.position.set(x, y, z + 0.3);
    mesh.scale.set(size, size * V_STRETCH, 1);
    mesh.rotation.z = angle;
    mesh.renderOrder = 3;
    this.scene.add(mesh);
    this.timed.push({ obj: mesh, life: 0.14, max: 0.14, update: (k) => (mat.opacity = k) });
  }

  /** A fading copy of a sprite (dash afterimages). */
  ghost(src: THREE.Mesh, parentPos: THREE.Vector3, color: number): void {
    const srcMat = src.material as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshBasicMaterial({ map: srcMat.map, transparent: true, alphaTest: 0.3, depthWrite: false, blending: THREE.AdditiveBlending });
    mat.color.copy(hdr(color, 1.2));
    const mesh = new THREE.Mesh(src.geometry, mat);
    mesh.position.copy(parentPos).add(src.position);
    mesh.scale.copy(src.scale);
    this.scene.add(mesh);
    this.timed.push({ obj: mesh, life: 0.3, max: 0.3, update: (k) => (mat.opacity = k * 0.7) });
  }

  /** Expanding shock ring on the floor. */
  shock(x: number, z: number, r: number, color: number): void {
    const mat = new THREE.MeshBasicMaterial({ map: FX.ring, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    mat.color.copy(hdr(color, 2));
    const mesh = new THREE.Mesh(planeFloor, mat);
    mesh.position.set(x, 0.04, z);
    this.scene.add(mesh);
    this.timed.push({
      obj: mesh,
      life: 0.35,
      max: 0.35,
      update: (k) => {
        const s = r * 2 * (1.2 - k * 0.8);
        mesh.scale.set(s, 1, s);
        mat.opacity = k;
      },
    });
  }

  update(dt: number): void {
    for (const f of this.flashes) {
      if (f.life <= 0) {
        f.light.intensity = 0;
        continue;
      }
      f.life -= dt;
      const k = Math.max(0, f.life / f.max);
      f.light.intensity = f.peak * k * k;
    }
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const t = this.timed[i];
      t.life -= dt;
      const k = Math.max(0, t.life / t.max);
      t.update?.(k, dt);
      if (t.life <= 0) {
        t.obj.removeFromParent();
        const m = (t.obj as THREE.Mesh).material as THREE.Material | undefined;
        m?.dispose();
        this.timed.splice(i, 1);
      }
    }
    for (let i = 0; i < SPARKS; i++) {
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt;
      if (this.sparkLife[i] <= 0) {
        this.sparkPos[i * 3 + 1] = -100;
        continue;
      }
      this.sparkVel[i * 3 + 1] -= 9 * dt;
      this.sparkPos[i * 3] += this.sparkVel[i * 3] * dt;
      this.sparkPos[i * 3 + 1] = Math.max(0.02, this.sparkPos[i * 3 + 1] + this.sparkVel[i * 3 + 1] * dt);
      this.sparkPos[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
      const fade = Math.min(1, this.sparkLife[i] * 3);
      this.sparkCol[i * 3] *= 0.98 + 0.02 * fade;
      this.sparkCol[i * 3 + 1] *= 0.96 + 0.04 * fade;
      this.sparkCol[i * 3 + 2] *= 0.96 + 0.04 * fade;
    }
    (this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.sparks.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** A glowing projectile: bright core, soft halo, a shadow on the floor. */
export class Orb {
  readonly group = new THREE.Group();
  private core: THREE.Mesh;
  private halo: THREE.Mesh;
  private shadow: THREE.Mesh;

  constructor(scene: THREE.Scene, tex: THREE.Texture, color: number, size: number, readonly height = 0.7) {
    const cm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.2, depthWrite: false });
    cm.color.copy(hdr(color, 3));
    this.core = new THREE.Mesh(planeV, cm);
    this.core.scale.set(size, size * V_STRETCH, 1);
    const hm = new THREE.MeshBasicMaterial({ map: FX.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 });
    hm.color.copy(hdr(color, 1.5));
    this.halo = new THREE.Mesh(planeV, hm);
    this.halo.scale.set(size * 4, size * 4 * V_STRETCH, 1);
    const sm = new THREE.MeshBasicMaterial({ map: FX.blob, transparent: true, depthWrite: false, opacity: 0.6 });
    this.shadow = new THREE.Mesh(planeFloor, sm);
    this.shadow.scale.set(size * 1.4, 1, size * 0.9);
    this.core.position.y = height;
    this.halo.position.y = height;
    this.shadow.position.y = 0.02;
    this.group.add(this.halo, this.core, this.shadow);
    scene.add(this.group);
  }

  set(x: number, z: number, spin = 0): void {
    this.group.position.set(x, 0, z);
    this.core.rotation.z = spin;
  }

  destroy(): void {
    this.group.removeFromParent();
    for (const m of [this.core, this.halo, this.shadow]) (m.material as THREE.Material).dispose();
  }
}
