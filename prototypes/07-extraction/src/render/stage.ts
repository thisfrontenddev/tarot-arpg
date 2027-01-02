// Renderer, high three-quarter camera, lights. The dungeon is nearly black: the hero's torch
// (a shadow-casting point light) and the nearest braziers and sconces do all the work.
import * as THREE from 'three';
import { Crypt } from '../gen/crypt';
import { Level, LightSource } from './level';
import { Post } from './post';
import { TEX } from './textures';

const POOL = 8;
export const CAM_OFFSET = new THREE.Vector3(0, 13, 8.6);

export interface Look {
  ambient: number;
  ambientK: number;
  moon: number;
  moonK: number;
  fog: number;
  fogDensity: number;
}

export const CRYPT_LOOK: Look = { ambient: 0x3a3450, ambientK: 0.55, moon: 0x7a8cc8, moonK: 0.35, fog: 0x050407, fogDensity: 0.018 };
export const HELL_LOOK: Look = { ambient: 0x4a2a2a, ambientK: 0.6, moon: 0xff6a4a, moonK: 0.3, fog: 0x0a0304, fogDensity: 0.016 };

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly post: Post;
  level: Level | null = null;
  readonly torch: THREE.PointLight;
  private hemi: THREE.HemisphereLight;
  private moon: THREE.DirectionalLight;
  private pool: THREE.PointLight[] = [];
  private focus = new THREE.Vector3();
  private focusTarget = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private shake = 0;
  private time = 0;
  private dust: THREE.Points;
  private dustVel: Float32Array;
  torchBoost = 1;
  /** Torch reach multiplier (the dungeon's Moon shrinks it). */
  torchRange = 1;
  private torchRangeNow = 1;
  /** Camera distance multiplier (the boss fight pulls back). */
  zoom = 1;
  private zoomNow = 1;
  private fill: THREE.PointLight;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    this.renderer.setClearColor(0x000000);
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 120);
    this.camera.position.copy(CAM_OFFSET);
    this.camera.lookAt(0, 0, 0);

    this.hemi = new THREE.HemisphereLight(0x3a3450, 0x080608, 0.55);
    this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x7a8cc8, 0.35);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const sc = this.moon.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 1;
    sc.far = 60;
    this.moon.shadow.bias = -0.0008;
    this.scene.add(this.moon, this.moon.target);

    // The hero's torch: the one light that casts real shadows from every pillar and enemy.
    this.torch = new THREE.PointLight(0xff9a4a, 42, 17, 1.45);
    this.torch.castShadow = true;
    this.torch.shadow.mapSize.set(1024, 1024);
    this.torch.shadow.bias = -0.004;
    this.torch.shadow.camera.near = 0.2;
    this.torch.shadow.camera.far = 16;
    this.scene.add(this.torch);

    // Soft warm fill from the camera side so the hero never turns into a silhouette.
    this.fill = new THREE.PointLight(0xffc89a, 9, 8, 1.4);
    this.scene.add(this.fill);

    for (let i = 0; i < POOL; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 12, 1.6);
      this.scene.add(l);
      this.pool.push(l);
    }

    // Floating dust motes catching the light.
    const N = 260;
    const pos = new Float32Array(N * 3);
    this.dustVel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30;
      pos[i * 3 + 1] = Math.random() * 4;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 24;
      this.dustVel[i * 3] = (Math.random() - 0.5) * 0.2;
      this.dustVel[i * 3 + 1] = (Math.random() - 0.3) * 0.15;
      this.dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.2;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(
      dg,
      new THREE.PointsMaterial({ map: TEX.dot, size: 0.07, color: 0xffd8a0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    this.post = new Post(this.renderer, this.scene, this.camera);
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

  build(c: Crypt, seed: number, look: Look): Level {
    this.level?.dispose();
    this.level = new Level(c, seed);
    this.scene.add(this.level.group);
    this.hemi.color.setHex(look.ambient);
    this.hemi.intensity = look.ambientK;
    this.moon.color.setHex(look.moon);
    this.moon.intensity = look.moonK;
    this.scene.fog = new THREE.FogExp2(look.fog, look.fogDensity);
    return this.level;
  }

  addShake(k: number): void {
    this.shake = Math.min(1.2, this.shake + k);
  }

  snap(x: number, z: number): void {
    this.focusTarget.set(x, 0, z);
    this.focus.copy(this.focusTarget);
    this.zoomNow = this.zoom;
    this.camPos.copy(this.focus).addScaledVector(CAM_OFFSET, this.zoomNow);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.focus);
  }

  /** World point under a screen position, on the floor plane. */
  groundAt(ndcX: number, ndcY: number, out: THREE.Vector3): THREE.Vector3 {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const dy = ray.ray.direction.y;
    if (dy > -1e-4) return out.copy(this.focusTarget);
    const t = -ray.ray.origin.y / dy;
    return out.copy(ray.ray.origin).addScaledVector(ray.ray.direction, t);
  }

  /** Screen pixel position (drawing buffer) and view depth of a world point. */
  project(p: THREE.Vector3): { x: number; y: number; depth: number } {
    const v = p.clone().project(this.camera);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const view = p.clone().applyMatrix4(this.camera.matrixWorldInverse);
    return { x: (v.x * 0.5 + 0.5) * size.x, y: (v.y * 0.5 + 0.5) * size.y, depth: -view.z };
  }

  update(dt: number, fx: number, fz: number, torchPos: THREE.Vector3, heroPos: THREE.Vector3): void {
    this.time += dt;
    const t = this.time;
    this.focusTarget.set(fx, 0, fz);
    this.focus.lerp(this.focusTarget, 1 - Math.exp(-dt * 6));
    this.zoomNow += (this.zoom - this.zoomNow) * (1 - Math.exp(-dt * 2));
    this.camPos.copy(this.focus).addScaledVector(CAM_OFFSET, this.zoomNow);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const s = this.shake * this.shake * 0.5;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * s, this.camPos.y + (Math.random() - 0.5) * s, this.camPos.z + (Math.random() - 0.5) * s);
    this.camera.lookAt(this.focus);
    this.camera.updateMatrixWorld();

    this.moon.position.set(this.focus.x - 8, 20, this.focus.z - 6);
    this.moon.target.position.copy(this.focus);

    const flick = 1 + Math.sin(t * 11) * 0.05 + Math.sin(t * 23.7) * 0.04 + Math.sin(t * 5.3) * 0.03;
    this.torch.position.copy(torchPos);
    this.torchRangeNow += (this.torchRange - this.torchRangeNow) * (1 - Math.exp(-dt * 3));
    this.torch.intensity = 42 * flick * this.torchBoost * this.torchRangeNow;
    this.torch.distance = 17 * this.torchRangeNow;
    this.fill.position.set(heroPos.x, 2.6, heroPos.z + 2.2);

    // Nearest lit sources get the pool lights.
    const lv = this.level;
    if (lv) {
      const lit = lv.lights.filter((l) => l.lit && l.intensity > 0);
      lit.sort((a, b) => dist2(a, fx, fz) - dist2(b, fx, fz));
    for (let i = 0; i < POOL; i++) {
        const pl = this.pool[i];
        const src = lit[i];
        if (!src) {
          pl.intensity = 0;
          continue;
        }
        const f = 1 + (Math.sin(t * 9 + src.phase) * 0.6 + Math.sin(t * 21 + src.phase * 3) * 0.4) * src.flicker * 0.5;
        pl.position.copy(src.pos);
        pl.color.setHex(src.color);
        pl.distance = src.distance;
        pl.intensity = src.intensity * f;
      }
      lv.update(dt);
      // Walls and pillars between the camera and the hero dither away.
      const p = this.project(heroPos.clone().setY(1));
      lv.setSeeThrough(p.x, p.y, 110 * this.renderer.getPixelRatio(), p.depth);
    }

    const dp = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = dp.array as Float32Array;
    for (let i = 0; i < arr.length / 3; i++) {
      arr[i * 3] += this.dustVel[i * 3] * dt + Math.sin(t * 0.5 + i) * 0.002;
      arr[i * 3 + 1] += this.dustVel[i * 3 + 1] * dt;
      arr[i * 3 + 2] += this.dustVel[i * 3 + 2] * dt;
      const dx = arr[i * 3] - this.focus.x;
      const dz = arr[i * 3 + 2] - this.focus.z;
      if (Math.abs(dx) > 15) arr[i * 3] = this.focus.x - Math.sign(dx) * 14.9;
      if (Math.abs(dz) > 12) arr[i * 3 + 2] = this.focus.z - Math.sign(dz) * 11.9;
      if (arr[i * 3 + 1] > 4.5) arr[i * 3 + 1] = 0.1;
      if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = 4.4;
    }
    dp.needsUpdate = true;
  }

  render(dt: number): void {
    this.post.render(dt);
  }
}

function dist2(l: LightSource, x: number, z: number): number {
  return (l.pos.x - x) ** 2 + (l.pos.z - z) ** 2;
}
