// A pixel sprite standing upright in the 3D world: lit by real lights, casting a real shadow,
// with a soft contact blob under its feet. One texture clone per sprite (shares the GPU image).
import * as THREE from 'three';
import { animFrames, frame, sheetTex, SHEET_SIZE } from '../assets';
import { FX } from './pixel';

/** Sprites are stretched vertically so they keep their pixel proportions under the tilted camera. */
export const SPRITE_STRETCH = 1.25;
const PX = 1 / 16;

const planeGeo = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0, 0.5, 0);
  // Normals lean up and toward the camera, so a torch behind a sprite still lights it (soft wrap).
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const v = new THREE.Vector3(0, 0.75, 0.66).normalize();
  for (let i = 0; i < n.count; i++) n.setXYZ(i, v.x, v.y, v.z);
  return g;
})();

const blobGeo = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
})();
const blobMat = new THREE.MeshBasicMaterial({ map: null, transparent: true, depthWrite: false, opacity: 0.55, color: 0x000000 });

export class Sprite3D {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.MeshStandardMaterial;
  private tex: THREE.Texture;
  private depthMat: THREE.MeshDepthMaterial;
  private blob: THREE.Mesh;
  private anim: string[] = [];
  private animKey = '';
  private animT = 0;
  private fps = 8;
  private curFrame = '';
  flip = false;
  lift = 0; // height above the ground (jumps, dashes)
  private fw = 16;
  private fh = 16;

  constructor(scene: THREE.Object3D, first: string, opts: { blob?: number; emissive?: number } = {}) {
    this.tex = sheetTex.clone();
    this.tex.needsUpdate = true;
    this.mat = new THREE.MeshStandardMaterial({
      map: this.tex,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.tex,
      emissiveIntensity: opts.emissive ?? 0.08,
    });
    this.mesh = new THREE.Mesh(planeGeo, this.mat);
    this.mesh.castShadow = true;
    this.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    this.mesh.customDepthMaterial = this.depthMat;
    if (!blobMat.map) blobMat.map = FX.blob;
    this.blob = new THREE.Mesh(blobGeo, blobMat);
    this.blob.position.y = 0.015;
    this.blob.renderOrder = 1;
    const bs = opts.blob ?? 0.9;
    this.blob.scale.set(bs, 1, bs * 0.55);
    this.root.add(this.mesh, this.blob);
    scene.add(this.root);
    this.setFrame(first);
  }

  setFrame(name: string): void {
    if (name === this.curFrame) return;
    this.curFrame = name;
    const f = frame(name);
    this.fw = f.w;
    this.fh = f.h;
    this.tex.repeat.set(f.w / SHEET_SIZE, f.h / SHEET_SIZE);
    this.tex.offset.set(f.x / SHEET_SIZE, 1 - (f.y + f.h) / SHEET_SIZE);
    this.applyScale();
  }

  private applyScale(): void {
    this.mesh.scale.set(this.fw * PX * (this.flip ? -1 : 1), this.fh * PX * SPRITE_STRETCH, 1);
  }

  /** Play `${base}_f*` frames. */
  play(base: string, fps = 8): void {
    if (base === this.animKey) return;
    this.animKey = base;
    this.anim = animFrames(base);
    this.animT = 0;
    this.fps = fps;
    if (this.anim.length) this.setFrame(this.anim[0]);
  }

  update(dt: number): void {
    if (this.anim.length > 1) {
      this.animT += dt;
      this.setFrame(this.anim[Math.floor(this.animT * this.fps) % this.anim.length]);
    }
    this.applyScale();
    this.mesh.position.y = this.lift;
  }

  /** Dungeon pixel coordinates -> world. */
  setPos(px: number, py: number): void {
    this.root.position.set(px * PX, 0, py * PX);
  }

  set visible(v: boolean) {
    this.root.visible = v;
  }

  flash(amount: number): void {
    this.mat.emissiveIntensity = amount;
  }

  destroy(): void {
    this.root.removeFromParent();
    this.tex.dispose();
    this.mat.dispose();
    this.depthMat.dispose();
  }
}
