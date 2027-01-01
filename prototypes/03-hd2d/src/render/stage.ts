// Owns the renderer, camera, lights and atmosphere. The game tells it where the Fool is;
// the stage follows with a tilted perspective camera and keeps the nearest torches lit.
import * as THREE from 'three';
import { Dungeon } from '../gen/dungeon';
import { Level, WALL_H } from './level';
import { FX } from './pixel';
import { Post } from './post';
import { Sprite3D } from './sprite';

const POOL = 12; // point lights reused for the torches nearest the camera
const CAM_OFFSET = new THREE.Vector3(0, 14.5, 17.5);

export interface Look {
  ambient: number;
  ambientIntensity: number;
  moon: number;
  moonIntensity: number;
  torch: number;
  fog: number;
  fogDensity: number;
}

export const KEEP_LOOK: Look = {
  ambient: 0x6c6a98,
  ambientIntensity: 1.5,
  moon: 0xa9bcff,
  moonIntensity: 3.0,
  torch: 0xff9a45,
  fog: 0x0b0914,
  fogDensity: 0.022,
};

export const WORLD_LOOK: Look = {
  ambient: 0x587a70,
  ambientIntensity: 1.4,
  moon: 0xb8ffd8,
  moonIntensity: 2.6,
  torch: 0xffa860,
  fog: 0x07100e,
  fogDensity: 0.02,
};

interface TorchVis {
  x: number;
  y: number;
  z: number;
  phase: number;
  flame: THREE.Mesh;
  halo: THREE.Mesh;
  base: number;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly post: Post;
  level!: Level;
  readonly fx = new THREE.Group();
  private lights: THREE.PointLight[] = [];
  private torchVis: TorchVis[] = [];
  private moon: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  readonly playerLight: THREE.PointLight;
  private embers!: THREE.Points;
  private emberVel!: Float32Array;
  private dust!: THREE.Points;
  private shafts: THREE.Mesh[] = [];
  private propSprites: Sprite3D[] = [];
  private time = 0;
  private focusTarget = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private shake = 0;
  private look: Look = KEEP_LOOK;
  readonly aim = new THREE.Vector3();

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.5;
    host.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 120);
    this.post = new Post(this.renderer, this.scene, this.camera);

    this.hemi = new THREE.HemisphereLight(0x8080c0, 0x20141c, 0.5);
    this.scene.add(this.hemi);

    // Cold moonlight from the upper left: it is the one light that casts crisp shadows.
    this.moon = new THREE.DirectionalLight(0x9fb4ff, 1.0);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const sc = this.moon.shadow.camera;
    sc.left = -22;
    sc.right = 22;
    sc.top = 22;
    sc.bottom = -22;
    sc.near = 1;
    sc.far = 80;
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.02;
    this.moon.shadow.radius = 3;
    this.scene.add(this.moon, this.moon.target);

    for (let i = 0; i < POOL; i++) {
      const l = new THREE.PointLight(0xff9a45, 0, 9, 1.6);
      this.lights.push(l);
      this.scene.add(l);
    }
    this.playerLight = new THREE.PointLight(0xffd9a8, 2.2, 7, 1.5);
    this.scene.add(this.playerLight);
    this.scene.add(this.fx);

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h);
  }

  build(d: Dungeon, seed: number, look: Look = KEEP_LOOK): Level {
    if (this.level) this.scene.remove(this.level.group);
    for (const t of this.torchVis) {
      t.flame.removeFromParent();
      t.halo.removeFromParent();
    }
    this.torchVis = [];
    for (const s of this.shafts) s.removeFromParent();
    this.shafts = [];
    this.look = look;
    this.level = new Level(d, seed);
    this.scene.add(this.level.group);

    this.scene.background = new THREE.Color(look.fog);
    this.scene.fog = new THREE.FogExp2(look.fog, look.fogDensity);
    this.hemi.color.set(look.ambient);
    this.hemi.intensity = look.ambientIntensity;
    this.moon.color.set(look.moon);
    this.moon.intensity = look.moonIntensity;

    const flameGeo = new THREE.PlaneGeometry(0.5, 0.75);
    flameGeo.translate(0, 0.375, 0);
    const haloGeo = new THREE.PlaneGeometry(1, 1);
    const sconceMat = new THREE.MeshStandardMaterial({ map: FX.sconce, alphaTest: 0.5, roughness: 0.6, metalness: 0.4 });
    const sconceGeo = new THREE.PlaneGeometry(0.5, 0.5);
    sconceGeo.translate(0, -0.25, 0);
    const addFlame = (x: number, y: number, z: number, phase: number, scale: number, sconce: boolean) => {
      const mat = new THREE.MeshBasicMaterial({ map: FX.flame[0], transparent: true, alphaTest: 0.1, depthWrite: false, fog: false });
      mat.color.setRGB(4.5, 3.2, 2.0);
      const flame = new THREE.Mesh(flameGeo, mat);
      flame.position.set(x, y, z);
      flame.scale.setScalar(scale);
      const halo = new THREE.Mesh(
        haloGeo,
        new THREE.MeshBasicMaterial({ map: FX.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.45, fog: false }),
      );
      (halo.material as THREE.MeshBasicMaterial).color.set(this.look.torch);
      halo.position.set(x, y + 0.3 * scale, z + 0.05);
      halo.scale.setScalar(2.6 * scale);
      this.level.group.add(flame, halo);
      if (sconce) {
        const s = new THREE.Mesh(sconceGeo, sconceMat);
        s.position.set(x, y + 0.02, z - 0.04);
        this.level.group.add(s);
      }
      this.torchVis.push({ x, y, z, phase, flame, halo, base: scale });
    };
    for (const t of this.level.torches) addFlame(t.x, t.y, t.z, t.phase, 1, true);
    for (const b of this.level.braziers) {
      // A stone bowl on a short pillar, with a bigger fire.
      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.28, 0.35, 10),
        new THREE.MeshStandardMaterial({ color: 0x3a3036, roughness: 0.7, metalness: 0.3 }),
      );
      bowl.position.set(b.x, 0.75, b.z);
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.26, 0.6, 8),
        new THREE.MeshStandardMaterial({ color: 0x2a2228, roughness: 0.9 }),
      );
      pillar.position.set(b.x, 0.3, b.z);
      for (const m of [bowl, pillar]) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      this.level.group.add(bowl, pillar);
      addFlame(b.x, 0.9, b.z, Math.random() * 10, 1.6, false);
    }

    for (const p of this.propSprites) p.destroy();
    this.propSprites = [];
    const propFrame = { crate: 'crate', skull: 'skull', flask: 'flask_big_red' } as const;
    for (const p of this.level.props) {
      const sp = new Sprite3D(this.level.group, propFrame[p.kind], { blob: p.kind === 'crate' ? 1.1 : 0.6, emissive: p.kind === 'flask' ? 0.5 : 0.02 });
      sp.root.position.set(p.x, 0, p.z);
      sp.flip = Math.random() < 0.5;
      sp.update(0);
      this.propSprites.push(sp);
    }

    this.buildAtmosphere(d);
    return this.level;
  }

  private buildAtmosphere(d: Dungeon): void {
    const w = d.cols;
    const h = d.rows;
    // Embers rising from every flame.
    const n = 260;
    const pos = new Float32Array(n * 3);
    this.emberVel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.respawnEmber(pos, i, true);
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const em = new THREE.PointsMaterial({ map: FX.dot, size: 0.09, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    em.color.setRGB(3.2, 1.4, 0.5);
    if (this.embers) this.embers.removeFromParent();
    this.embers = new THREE.Points(eg, em);
    this.embers.frustumCulled = false;
    this.scene.add(this.embers);

    // Dust motes drifting in the moonlight.
    const m = 700;
    const dp = new Float32Array(m * 3);
    for (let i = 0; i < m; i++) {
      dp[i * 3] = Math.random() * w;
      dp[i * 3 + 1] = Math.random() * WALL_H * 1.4;
      dp[i * 3 + 2] = Math.random() * h;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    const dm = new THREE.PointsMaterial({ map: FX.dot, size: 0.05, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    dm.color.setRGB(0.9, 0.95, 1.3);
    if (this.dust) this.dust.removeFromParent();
    this.dust = new THREE.Points(dg, dm);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    // Light shafts: slanted additive planes where moonlight falls through the broken roof.
    const shaftMat = new THREE.MeshBasicMaterial({ map: FX.shaft, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.16, side: THREE.DoubleSide, fog: false });
    shaftMat.color.set(0xa8bcff);
    const spots: [number, number][] = [];
    for (let cy = 3; cy < h - 3; cy++)
      for (let cx = 3; cx < w - 3; cx++) if (d.isFloorCell(cx, cy) && d.isFloorCell(cx + 1, cy) && d.isFloorCell(cx, cy + 1)) spots.push([cx, cy]);
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    const chosen: [number, number][] = [];
    for (const s of spots) {
      if (chosen.length >= 9) break;
      if (chosen.some((c) => Math.hypot(c[0] - s[0], c[1] - s[1]) < 9)) continue;
      chosen.push(s);
    }
    for (const [cx, cy] of chosen) {
      const g = new THREE.PlaneGeometry(1.8, 9);
      const shaft = new THREE.Mesh(g, shaftMat.clone());
      shaft.position.set(cx + 0.5 + 2.2, 4.4, cy + 0.5 - 1.2);
      shaft.rotation.set(-0.25, 0, 0.45);
      (shaft.material as THREE.MeshBasicMaterial).opacity = 0.1 + Math.random() * 0.08;
      shaft.userData.phase = Math.random() * 10;
      this.scene.add(shaft);
      this.shafts.push(shaft);
    }
  }

  private respawnEmber(pos: Float32Array, i: number, initial: boolean): void {
    const src = this.torchVis.length ? this.torchVis[Math.floor(Math.random() * this.torchVis.length)] : null;
    if (!src) {
      pos[i * 3 + 1] = -100;
      return;
    }
    pos[i * 3] = src.x + (Math.random() - 0.5) * 0.3;
    pos[i * 3 + 1] = src.y + 0.4 + (initial ? Math.random() * 2 : 0);
    pos[i * 3 + 2] = src.z + (Math.random() - 0.5) * 0.3;
    this.emberVel[i * 3] = (Math.random() - 0.5) * 0.3;
    this.emberVel[i * 3 + 1] = 0.5 + Math.random() * 0.7;
    this.emberVel[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
  }

  addShake(s: number): void {
    this.shake = Math.max(this.shake, s);
  }

  /** Point on the ground (y=0) under a screen position in NDC. */
  groundAt(ndcX: number, ndcY: number, out: THREE.Vector3): THREE.Vector3 {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const dy = ray.ray.direction.y;
    if (dy > -1e-4) return out.copy(this.focusTarget);
    const t = -ray.ray.origin.y / dy;
    return out.copy(ray.ray.origin).addScaledVector(ray.ray.direction, t);
  }

  snap(x: number, z: number): void {
    this.focusTarget.set(x, 0, z);
    this.camPos.copy(this.focusTarget).add(CAM_OFFSET);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(x, 0.6, z);
    this.camera.updateMatrixWorld();
  }

  update(dt: number, fx: number, fz: number, lookAhead: THREE.Vector3, px = fx, pz = fz): void {
    this.time += dt;
    const t = this.time;

    // Camera: follow with a little look-ahead toward the aim point.
    const goal = new THREE.Vector3(fx + lookAhead.x * 0.18, 0, fz + lookAhead.z * 0.18);
    this.focusTarget.lerp(goal, 1 - Math.exp(-dt * 6));
    const want = this.focusTarget.clone().add(CAM_OFFSET);
    this.camPos.lerp(want, 1 - Math.exp(-dt * 8));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(this.focusTarget.x, 0.6, this.focusTarget.z);

    // Moon shadow box follows the camera focus.
    this.moon.position.set(this.focusTarget.x - 12, 24, this.focusTarget.z + 7);
    this.moon.target.position.copy(this.focusTarget);

    this.playerLight.position.set(px, 2.2, pz + 1.0);

    // Torches: flicker, and hand the light pool to the ones nearest the focus.
    for (const tv of this.torchVis) {
      const fl = 0.82 + Math.sin(t * 9 + tv.phase) * 0.08 + Math.sin(t * 23 + tv.phase * 3) * 0.06 + (Math.random() - 0.5) * 0.06;
      (tv.flame.material as THREE.MeshBasicMaterial).map = FX.flame[Math.floor(t * 9 + tv.phase) % 4];
      tv.flame.scale.set(tv.base * (0.95 + fl * 0.08), tv.base * (0.9 + fl * 0.15), 1);
      tv.halo.scale.setScalar(2.6 * tv.base * (0.9 + fl * 0.15));
      (tv.halo.material as THREE.MeshBasicMaterial).opacity = 0.32 + fl * 0.14;
      (tv as TorchVis & { fl: number }).fl = fl;
    }
    const sorted = this.torchVis
      .map((tv) => ({ tv, d: (tv.x - fx) ** 2 + (tv.z - fz) ** 2 }))
      .sort((a, b) => a.d - b.d);
    for (let i = 0; i < POOL; i++) {
      const l = this.lights[i];
      const s = sorted[i];
      if (!s || s.d > 30 * 30) {
        l.intensity = 0;
        continue;
      }
      const fl = (s.tv as TorchVis & { fl: number }).fl ?? 1;
      l.color.set(this.look.torch);
      l.position.set(s.tv.x, s.tv.y + 0.35 * s.tv.base, s.tv.z + 0.5);
      l.intensity = 9 * s.tv.base * fl;
      l.distance = 8.5 * s.tv.base;
    }

    // Embers.
    const ep = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = ep.array as Float32Array;
    for (let i = 0; i < ep.count; i++) {
      arr[i * 3] += (this.emberVel[i * 3] + Math.sin(t * 2 + i) * 0.15) * dt;
      arr[i * 3 + 1] += this.emberVel[i * 3 + 1] * dt;
      arr[i * 3 + 2] += this.emberVel[i * 3 + 2] * dt;
      if (arr[i * 3 + 1] > 5.2 || Math.random() < dt * 0.25) this.respawnEmber(arr, i, false);
    }
    ep.needsUpdate = true;

    const dp = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute;
    const da = dp.array as Float32Array;
    for (let i = 0; i < dp.count; i++) {
      da[i * 3] += Math.sin(t * 0.3 + i * 1.7) * 0.08 * dt;
      da[i * 3 + 1] += Math.sin(t * 0.5 + i) * 0.05 * dt;
      da[i * 3 + 2] += Math.cos(t * 0.27 + i * 0.9) * 0.08 * dt;
    }
    dp.needsUpdate = true;

    for (const s of this.shafts) {
      const m = s.material as THREE.MeshBasicMaterial;
      m.opacity = 0.11 + Math.sin(t * 0.6 + s.userData.phase) * 0.04;
    }

    // Walls that hide the Fool get dithered away; DOF band sits on the Fool.
    const p = new THREE.Vector3(px, 1.0, pz).project(this.camera);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const sx = (p.x * 0.5 + 0.5) * size.x;
    const sy = (p.y * 0.5 + 0.5) * size.y;
    const depth = new THREE.Vector3(px, 0.5, pz).applyMatrix4(this.camera.matrixWorldInverse).z * -1;
    this.level.setSeeThrough(sx, sy, size.y * 0.16, depth);
    this.post.setFocus(p.y * 0.5 + 0.5 - 0.02);
    this.post.render(dt);
  }
}
