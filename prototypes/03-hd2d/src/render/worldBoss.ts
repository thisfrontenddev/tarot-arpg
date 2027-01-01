// The World, reversed: a giant upside-down tarot card floating over the arena, wrapped in a
// spinning ring with little continents in orbit. Lit by the scene and lighting it back in green.
import * as THREE from 'three';
import { hdr } from './effects';
import { FX } from './pixel';

const CARD_W = 3.1;
const CARD_H = CARD_W * (104 / 64);

function worldCardTexture(): THREE.CanvasTexture {
  const W = 64;
  const H = 104;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2b134';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#10161a';
  g.fillRect(2, 2, W - 4, H - 4);
  g.fillStyle = '#18262a';
  g.fillRect(5, 14, W - 10, H - 30);
  g.strokeStyle = '#f2b134';
  g.strokeRect(5.5, 14.5, W - 11, H - 31);
  // Laurel wreath.
  const cx = W / 2;
  const cy = 50;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const x = cx + Math.cos(a) * 19;
    const y = cy + Math.sin(a) * 26;
    g.fillStyle = i % 2 ? '#5fae6a' : '#3f8a4c';
    g.fillRect(Math.round(x) - 2, Math.round(y) - 1, 4, 3);
  }
  // The globe.
  g.fillStyle = '#2a5a9a';
  g.beginPath();
  g.arc(cx, cy, 13, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7fdc8a';
  const blobs = [
    [-6, -5, 6, 4],
    [3, -8, 5, 3],
    [-2, 2, 8, 4],
    [5, 5, 4, 5],
    [-9, 6, 3, 3],
  ];
  for (const [x, y, w, h] of blobs) g.fillRect(cx + x, cy + y, w, h);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(cx - 8, cy - 10, 4, 2);
  // Corner beasts as little gold marks.
  g.fillStyle = '#f2b134';
  for (const [x, y] of [
    [9, 18],
    [W - 13, 18],
    [9, H - 26],
    [W - 13, H - 26],
  ])
    g.fillRect(x, y, 4, 4);
  g.font = '700 9px "Pixelify Sans", monospace';
  g.textAlign = 'center';
  g.fillStyle = '#f2b134';
  g.fillText('XXI', cx, 11);
  g.font = '700 8px "Pixelify Sans", monospace';
  g.fillText('THE WORLD', cx, H - 6, W - 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

export class WorldBoss {
  readonly group = new THREE.Group();
  private card: THREE.Mesh;
  private cardMat: THREE.MeshStandardMaterial;
  private ring: THREE.Mesh;
  private ringMat: THREE.MeshBasicMaterial;
  private halo: THREE.Mesh;
  private moons: THREE.Mesh[] = [];
  private blob: THREE.Mesh;
  readonly light: THREE.PointLight;
  private t = 0;
  private spinT = 0;
  dying = 0;

  constructor(scene: THREE.Scene) {
    const tex = worldCardTexture();
    this.cardMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: 0.55,
      roughness: 0.6,
      side: THREE.DoubleSide,
      transparent: true,
    });
    const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
    this.card = new THREE.Mesh(geo, this.cardMat);
    this.card.rotation.z = Math.PI; // reversed
    this.card.castShadow = true;
    this.card.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });

    this.ringMat = new THREE.MeshBasicMaterial({ color: hdr(0x9fffb0, 2.6), transparent: true });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.05, 6, 72), this.ringMat);
    this.ring.rotation.x = Math.PI / 2 - 0.35;

    const hm = new THREE.MeshBasicMaterial({ map: FX.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.32 });
    hm.color.copy(hdr(0x7fdc8a, 1.2));
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hm);
    this.halo.scale.set(6, 7, 1);
    this.halo.position.z = -0.2;

    for (let i = 0; i < 5; i++) {
      const mm = new THREE.MeshBasicMaterial({ map: FX.orb, transparent: true, alphaTest: 0.2 });
      mm.color.copy(hdr(i % 2 ? 0x7fdc8a : 0x6fa8ff, 2.5));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.4), mm);
      this.moons.push(m);
    }

    const bm = new THREE.MeshBasicMaterial({ map: FX.blob, transparent: true, depthWrite: false, opacity: 0.7, color: 0x000000 });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), bm);
    this.blob.scale.set(3.2, 1, 1.6);
    this.blob.position.y = 0.02;

    this.light = new THREE.PointLight(0x8fffa8, 18, 14, 1.4);
    this.light.position.set(0, 3.2, 1.2);

    const float = new THREE.Group();
    float.name = 'float';
    float.add(this.halo, this.card, this.ring, ...this.moons);
    this.group.add(float, this.blob, this.light);
    scene.add(this.group);
  }

  setPos(x: number, z: number): void {
    this.group.position.set(x, 0, z);
  }

  /** windup: 0..1 charge of the current attack. phase2 speeds everything up and reddens the glow. */
  update(dt: number, windup: number, phase2: boolean, flash: number, immune: boolean): void {
    this.t += dt;
    this.spinT += dt * (phase2 ? 2.4 : 1);
    const float = this.group.getObjectByName('float')!;
    const bob = Math.sin(this.t * 2) * 0.18;
    float.position.y = CARD_H / 2 + 0.9 + bob;
    const sway = Math.sin(this.t * (phase2 ? 3 : 1.2)) * 0.1;
    this.card.rotation.z = Math.PI + sway;
    const pulse = 1 + windup * 0.08;
    this.card.scale.set(pulse, pulse, 1);
    this.ring.rotation.z = this.spinT * 1.4;
    this.ring.scale.setScalar(1 + windup * 0.25);
    this.moons.forEach((m, i) => {
      const a = this.spinT * 1.6 + (i / this.moons.length) * Math.PI * 2;
      m.position.set(Math.cos(a) * 2.5, Math.sin(a) * 2.5 * Math.cos(Math.PI / 2 - 0.35) * 0.9, Math.sin(a) * 0.9);
    });
    const col = phase2 ? 0xff9a7a : 0x9fffb0;
    this.ringMat.color.copy(hdr(col, 2.2 + windup * 2));
    (this.halo.material as THREE.MeshBasicMaterial).color.copy(hdr(phase2 ? 0xff7a5a : 0x7fdc8a, 1 + windup));
    this.light.color.set(phase2 ? 0xffa080 : 0x8fffa8);
    this.light.intensity = (18 + windup * 20) * (this.dying > 0 ? 1 + this.dying * 3 : 1);
    this.cardMat.emissiveIntensity = flash > 0 ? 2.5 : immune ? 1.2 + Math.sin(this.t * 20) * 0.5 : 0.55 + windup * 0.6;
    if (this.dying > 0) {
      float.rotation.y += dt * (2 + this.dying * 10);
      float.position.y += this.dying * 3;
      this.cardMat.opacity = Math.max(0, 1 - this.dying * 0.8);
    }
  }

  destroy(): void {
    this.group.removeFromParent();
  }
}
