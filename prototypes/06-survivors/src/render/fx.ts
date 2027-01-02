// Spell and hit effects: flash lights, spark bursts, floor telegraphs, lightning, swing arcs,
// afterimages. Bright things use HDR colours (> 1) so the bloom pass makes them glow.
import * as THREE from 'three';
import { TEX } from './textures';

const FLASH_POOL = 4;
const SPARKS = 900;

export function hdr(hex: number, k: number): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(k);
}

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
  keepMat?: boolean;
}

export interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  done: boolean;
}

export const floorPlane = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
})();

const arcCache = new Map<string, THREE.BufferGeometry>();

/**
 * Flat arc in the XZ plane around local +z (angle 0 = forward). u runs along the angle,
 * v across the width, so a texture can fade the trailing end.
 */
export function arcGeometry(r0: number, r1: number, half: number, seg = 24): THREE.BufferGeometry {
  const key = `${r0}|${r1}|${half}|${seg}`;
  const hit = arcCache.get(key);
  if (hit) return hit;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const a = -half + u * half * 2;
    const s = Math.sin(a);
    const c = Math.cos(a);
    pos.push(s * r0, 0, c * r0, s * r1, 0, c * r1);
    uv.push(u, 0, u, 1);
    if (i < seg) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  arcCache.set(key, g);
  return g;
}

export function additive(color: THREE.Color | number, map: THREE.Texture | null, opacity = 1): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    opacity,
  });
  m.color.copy(typeof color === 'number' ? new THREE.Color(color) : color);
  return m;
}

export function glowSprite(color: number, k: number, size: number, map = TEX.glow): THREE.Sprite {
  const m = new THREE.SpriteMaterial({ map, color: hdr(color, k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const s = new THREE.Sprite(m);
  s.scale.set(size, size, 1);
  return s;
}

export class Effects {
  private flashes: Flash[] = [];
  private timed: Timed[] = [];
  private sparkPos = new Float32Array(SPARKS * 3);
  private sparkCol = new Float32Array(SPARKS * 3);
  private sparkVel = new Float32Array(SPARKS * 3);
  private sparkLife = new Float32Array(SPARKS);
  private sparkGrav = new Float32Array(SPARKS);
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
      map: TEX.dot,
      size: 0.16,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparks = new THREE.Points(g, m);
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
  }

  /** A short burst of real light. */
  light(x: number, y: number, z: number, color: number, peak: number, dur: number, dist = 10): void {
    let f = this.flashes.find((q) => q.life <= 0);
    if (!f) f = this.flashes.reduce((a, b) => (a.life < b.life ? a : b));
    f.light.position.set(x, y, z);
    f.light.color.set(color);
    f.light.distance = dist;
    f.life = f.max = dur;
    f.peak = peak;
  }

  burst(x: number, y: number, z: number, color: number, n: number, speed = 3, up = 2, bright = 2.5, grav = 9): void {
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
      this.sparkLife[i] = 0.35 + Math.random() * 0.5;
      this.sparkGrav[i] = grav;
    }
  }

  /** Floor telegraph ring. */
  ring(x: number, z: number, r: number, color: number, opacity = 0.85): Ring {
    const mat = additive(hdr(color, 1.8), TEX.ring, opacity);
    const mesh = new THREE.Mesh(floorPlane, mat);
    mesh.position.set(x, 0.04, z);
    mesh.scale.set(r * 2, 1, r * 2);
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    return { mesh, mat, done: false };
  }

  endRing(r: Ring): void {
    if (r.done) return;
    r.done = true;
    r.mesh.removeFromParent();
    r.mat.dispose();
  }

  /** Dark scorch mark that fades out. */
  scorch(x: number, z: number, r: number): void {
    const mat = new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, depthWrite: false, opacity: 0.8 });
    const mesh = new THREE.Mesh(floorPlane, mat);
    mesh.position.set(x, 0.02, z);
    mesh.scale.set(r * 2.2, 1, r * 2.2);
    this.scene.add(mesh);
    this.timed.push({ obj: mesh, life: 4, max: 4, update: (k) => (mat.opacity = 0.8 * Math.min(1, k * 2)) });
  }

  lightning(x: number, z: number, color = 0xc8d8ff): void {
    for (let k = 0; k < 2; k++) {
      const mat = new THREE.SpriteMaterial({ map: TEX.lightning, color: hdr(color, 6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(mat);
      s.center.set(0.5, 0);
      s.position.set(x + (k ? 0.3 : 0), 0, z);
      s.scale.set(k ? 1.4 : 2.2, 16, 1);
      if (k) mat.rotation = 0.05;
      this.scene.add(s);
      this.timed.push({ obj: s, life: 0.3, max: 0.3, update: (q) => (mat.opacity = q * (Math.random() > 0.3 ? 1 : 0.3)) });
    }
    this.light(x, 3, z, color, 90, 0.4, 18);
    this.burst(x, 0.2, z, color, 50, 6, 4, 3);
  }

  /** Sword swing: an arc around (x, z) facing `angle`, mirrored for backhand swings. */
  slash(x: number, y: number, z: number, angle: number, radius: number, half: number, color: number, mirror: boolean, width = 0.7): void {
    const mat = additive(hdr(color, 2.4), TEX.arc);
    const mesh = new THREE.Mesh(arcGeometry(radius - width, radius, half), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = angle;
    if (mirror) mesh.scale.x = -1;
    mesh.renderOrder = 3;
    this.scene.add(mesh);
    this.timed.push({
      obj: mesh,
      life: 0.18,
      max: 0.18,
      update: (k) => {
        mat.opacity = k;
        mesh.position.y = y + (1 - k) * 0.1;
      },
    });
  }

  /** A fading additive copy of a whole character, placed anywhere (the hero's shade). */
  ghost(root: THREE.Object3D, color: number, x: number, y: number, z: number, face: number): void {
    const copy = root.clone(true);
    copy.position.set(x, y, z);
    copy.rotation.set(0, face, 0);
    const mat = additive(hdr(color, 0.8), null, 0.6);
    mat.side = THREE.FrontSide;
    copy.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.material = mat;
        m.castShadow = false;
      }
      if ((o as THREE.Light).isLight) o.visible = false;
      if ((o as THREE.Sprite).isSprite) o.visible = false;
    });
    this.scene.add(copy);
    this.timed.push({ obj: copy, life: 0.35, max: 0.35, update: (k) => (mat.opacity = k * 0.6), keepMat: true });
    setTimeout(() => mat.dispose(), 400);
  }

  /** Expanding shock ring on the floor. */
  shock(x: number, z: number, r: number, color: number, dur = 0.4): void {
    const mat = additive(hdr(color, 2.2), TEX.ring);
    const mesh = new THREE.Mesh(floorPlane, mat);
    mesh.position.set(x, 0.05, z);
    this.scene.add(mesh);
    this.timed.push({
      obj: mesh,
      life: dur,
      max: dur,
      update: (k) => {
        const s = r * 2 * (1.1 - k * 0.9);
        mesh.scale.set(s, 1, s);
        mat.opacity = k;
      },
    });
  }

  /** Any object that fades with a callback, then is removed. */
  add(obj: THREE.Object3D, life: number, update?: (k: number, dt: number) => void): void {
    this.scene.add(obj);
    this.timed.push({ obj, life, max: life, update });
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
        if (!t.keepMat) {
          const m = (t.obj as THREE.Mesh).material as THREE.Material | undefined;
          m?.dispose();
        }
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
      this.sparkVel[i * 3 + 1] -= this.sparkGrav[i] * dt;
      this.sparkPos[i * 3] += this.sparkVel[i * 3] * dt;
      this.sparkPos[i * 3 + 1] = Math.max(0.03, this.sparkPos[i * 3 + 1] + this.sparkVel[i * 3 + 1] * dt);
      this.sparkPos[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
      const fade = Math.min(1, this.sparkLife[i] * 3);
      this.sparkCol[i * 3] *= 0.985 + 0.015 * fade;
      this.sparkCol[i * 3 + 1] *= 0.96 + 0.04 * fade;
      this.sparkCol[i * 3 + 2] *= 0.95 + 0.05 * fade;
    }
    (this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.sparks.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    for (const t of this.timed) t.obj.removeFromParent();
    this.timed.length = 0;
    this.sparkLife.fill(0);
    for (let i = 0; i < SPARKS; i++) this.sparkPos[i * 3 + 1] = -100;
    for (const f of this.flashes) f.life = 0;
  }
}

const orbGeo = new THREE.IcosahedronGeometry(1, 2);

/** A glowing projectile: a bright core, a soft halo sprite, a contact glow on the floor. */
export class Orb {
  readonly group = new THREE.Group();
  private core: THREE.Mesh;
  private halo: THREE.Sprite;
  private floorGlow: THREE.Mesh;

  constructor(scene: THREE.Scene, color: number, size: number, readonly height = 1.0, map: THREE.Texture | null = null) {
    const cm = new THREE.MeshBasicMaterial({ color: hdr(color, 4) });
    this.core = new THREE.Mesh(orbGeo, cm);
    this.core.scale.setScalar(size);
    this.halo = glowSprite(color, 1.6, size * 5, map ?? TEX.glow);
    this.floorGlow = new THREE.Mesh(floorPlane, additive(hdr(color, 0.5), TEX.glow, 0.45));
    this.floorGlow.scale.set(size * 5, 1, size * 5);
    this.core.position.y = height;
    this.halo.position.y = height;
    this.floorGlow.position.y = 0.03;
    this.group.add(this.halo, this.core, this.floorGlow);
    scene.add(this.group);
  }

  set(x: number, z: number, spin = 0): void {
    this.group.position.set(x, 0, z);
    (this.halo.material as THREE.SpriteMaterial).rotation = spin;
  }

  destroy(): void {
    this.group.removeFromParent();
    (this.core.material as THREE.Material).dispose();
    (this.halo.material as THREE.Material).dispose();
    (this.floorGlow.material as THREE.Material).dispose();
  }
}
