// XV · The Devil, built from primitives: goat legs, a red giant's chest, a goat skull with
// tapered spiral horns, bat wings, a trident, broken chains. About 5 m tall.
import * as THREE from 'three';
import { glowMat, std } from './models';
import { glowSprite, hdr } from './fx';
import { TEX } from './textures';

/** Tube along a curve, tapering from r0 to r1. */
function taperedTube(curve: THREE.Curve<THREE.Vector3>, seg: number, r0: number, r1: number): THREE.BufferGeometry {
  const g = new THREE.TubeGeometry(curve, seg, 1, 7, false);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const radial = 8;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, c);
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j < radial; j++) {
      const k = i * radial + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

function wingShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.6, 0.9);
  s.lineTo(1.8, 1.9);
  s.lineTo(3.2, 2.2);
  // Scalloped trailing edge between the finger tips.
  s.quadraticCurveTo(2.9, 1.2, 3.3, 0.4);
  s.quadraticCurveTo(2.6, 0.2, 2.6, -0.8);
  s.quadraticCurveTo(1.9, -0.6, 1.6, -1.5);
  s.quadraticCurveTo(1.0, -0.8, 0.3, -1.0);
  s.lineTo(0, 0);
  return s;
}

export class DevilModel {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  readonly armL = new THREE.Group();
  readonly armR = new THREE.Group();
  readonly foreL = new THREE.Group();
  readonly foreR = new THREE.Group();
  readonly legL = new THREE.Group();
  readonly legR = new THREE.Group();
  readonly wingL = new THREE.Group();
  readonly wingR = new THREE.Group();
  readonly hand = new THREE.Group();
  readonly mats: THREE.MeshStandardMaterial[] = [];
  private eyes: THREE.MeshBasicMaterial;
  private fireOrb: THREE.Mesh;
  private orbGlow: THREE.Sprite;
  private crown: THREE.Sprite[] = [];
  readonly light: THREE.PointLight;
  private t = 0;

  constructor() {
    const skin = std(0x7a1c14, 0.75);
    const skinDark = std(0x3e0e0a, 0.8);
    const fur = std(0x2a1a14, 1);
    const horn = std(0xd8caa8, 0.6);
    const hoof = std(0x151012, 0.4, 0.3);
    const iron = std(0x2e2a2c, 0.45, 0.8);
    const gold = std(0xc89a3a, 0.35, 0.8);
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x4a0c0a, roughness: 0.7, side: THREE.DoubleSide, emissive: 0x200202, flatShading: true });
    this.mats.push(skin, skinDark, fur, horn, hoof, iron, gold, wingMat);
    for (const m of this.mats) m.userData.baseEmissive = m.emissive.clone();

    const box = new THREE.BoxGeometry(1, 1, 1);
    const ico = new THREE.IcosahedronGeometry(1, 1);
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
    const cone = new THREE.ConeGeometry(1, 1, 7);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = !(m instanceof THREE.MeshBasicMaterial);
      parent.add(mesh);
      return mesh;
    };

    this.root.add(this.body);
    this.body.position.y = 2.3;
    // Goat legs: thigh forward, shin back, hoof.
    for (const [leg, sx] of [[this.legL, 1], [this.legR, -1]] as const) {
      leg.position.set(0.55 * sx, 0, 0);
      this.body.add(leg);
      add(cyl, fur, leg, 0, -0.5, 0.25, 0.32, 1.1, 0.34, 0.5);
      add(cyl, skinDark, leg, 0, -1.35, 0.2, 0.17, 0.95, 0.17, -0.45);
      add(cyl, hoof, leg, 0, -2.18, 0.06, 0.2, 0.25, 0.24);
    }
    add(ico, fur, this.body, 0, 0.0, 0, 0.8, 0.5, 0.55);
    this.body.add(this.torso);
    add(ico, skin, this.torso, 0, 0.8, 0, 0.95, 0.9, 0.62);
    add(box, skin, this.torso, 0, 1.45, 0.05, 1.7, 0.8, 0.9);
    add(ico, skinDark, this.torso, 0, 0.55, 0.32, 0.5, 0.45, 0.3);
    add(box, gold, this.torso, 0, 0.28, 0, 1.2, 0.14, 0.7);
    for (const sx of [1, -1]) {
      add(ico, skin, this.torso, 0.95 * sx, 1.7, 0, 0.42, 0.38, 0.42);
      // Pectorals.
      add(ico, skin, this.torso, 0.38 * sx, 1.4, 0.38, 0.42, 0.3, 0.2);
    }
    // Head.
    this.head.position.set(0, 2.05, 0.2);
    this.torso.add(this.head);
    add(ico, skinDark, this.head, 0, 0.25, 0, 0.42, 0.45, 0.45);
    add(box, skinDark, this.head, 0, 0.1, 0.42, 0.32, 0.28, 0.5, 0.25);
    add(box, skinDark, this.head, 0, -0.1, 0.36, 0.26, 0.12, 0.4, 0.1);
    add(cone, fur, this.head, 0, -0.38, 0.38, 0.12, 0.5, 0.12, Math.PI + 0.2);
    this.eyes = glowMat(0xffd040, 7);
    for (const sx of [1, -1]) {
      add(ico, this.eyes, this.head, 0.17 * sx, 0.3, 0.38, 0.06, 0.045, 0.04);
      // Ears.
      add(cone, skinDark, this.head, 0.42 * sx, 0.3, 0, 0.08, 0.3, 0.05, 0, 0, -1.6 * sx);
      // Horns: a rising spiral that curls back.
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12;
        const a = t * Math.PI * 1.35;
        pts.push(new THREE.Vector3(sx * (0.25 + t * 0.9 + Math.sin(a) * 0.2), 0.5 + Math.sin(a) * 0.9, -Math.cos(a) * 0.5 + 0.4 - t * 0.2));
      }
      const geo = taperedTube(new THREE.CatmullRomCurve3(pts), 24, 0.17, 0.02);
      const h = new THREE.Mesh(geo, horn);
      h.castShadow = true;
      this.head.add(h);
    }
    // Arms.
    for (const [arm, fore, sx] of [[this.armL, this.foreL, 1], [this.armR, this.foreR, -1]] as const) {
      arm.position.set(1.05 * sx, 1.7, 0);
      this.torso.add(arm);
      add(cyl, skin, arm, 0, -0.5, 0, 0.24, 1.0, 0.24);
      fore.position.y = -1.0;
      arm.add(fore);
      add(cyl, skin, fore, 0, -0.5, 0, 0.21, 1.0, 0.21);
      add(cyl, iron, fore, 0, -0.75, 0, 0.26, 0.3, 0.26);
      add(ico, skinDark, fore, 0, -1.1, 0, 0.22, 0.2, 0.24);
      for (let k = -1; k <= 1; k++) add(cone, horn, fore, k * 0.1, -1.3, 0.1, 0.04, 0.22, 0.04, 0.5);
      // A broken chain hanging from the shackle.
      const link = new THREE.TorusGeometry(0.1, 0.03, 4, 8);
      for (let k = 0; k < 4; k++) add(link, iron, fore, 0, -0.95 - k * 0.17, -0.25 - k * 0.04, 1, 1, 1, 0, k % 2 ? Math.PI / 2 : 0, 0);
    }
    this.armL.rotation.z = 0.25;
    this.armR.rotation.z = -0.25;
    // Fire held in the left hand.
    this.hand.position.set(0, -1.25, 0.3);
    this.foreL.add(this.hand);
    this.fireOrb = add(ico, glowMat(0xff6a1a, 4), this.hand, 0, 0, 0, 0.26, 0.26, 0.26);
    this.orbGlow = glowSprite(0xff5a1a, 1.6, 2.2);
    this.hand.add(this.orbGlow);
    // Trident in the right hand.
    const tri = new THREE.Group();
    tri.position.set(0, -1.2, 0);
    tri.rotation.x = 0.15;
    this.foreR.add(tri);
    add(cyl, iron, tri, 0, 0.4, 0, 0.06, 4.2, 0.06);
    add(box, gold, tri, 0, 2.5, 0, 0.7, 0.1, 0.1);
    for (const x of [-0.32, 0, 0.32]) add(cone, gold, tri, x, 2.85, 0, 0.07, x ? 0.6 : 0.8, 0.07);
    // Wings.
    const wgeo = new THREE.ShapeGeometry(wingShape(), 6);
    for (const [wing, sx] of [[this.wingL, 1], [this.wingR, -1]] as const) {
      wing.position.set(0.4 * sx, 1.6, -0.45);
      this.torso.add(wing);
      const m = new THREE.Mesh(wgeo, wingMat);
      m.scale.set(1.25 * sx, 1.25, 1.25);
      m.rotation.y = sx > 0 ? -0.5 : 0.5;
      m.castShadow = true;
      wing.add(m);
      // Finger bones.
      for (const [x, y] of [[3.2, 2.2], [3.3, 0.4], [2.6, -0.8], [1.6, -1.5]]) {
        const len = Math.hypot(x, y) * 1.25;
        const b = add(cyl, skinDark, m, (x / 2), (y / 2), 0, 0.04 / 1.25, len / 1.25, 0.04 / 1.25, 0, 0, Math.atan2(y, x) - Math.PI / 2);
        b.castShadow = false;
      }
    }
    // A crown of flame that lights in the second phase.
    for (let k = 0; k < 5; k++) {
      const s = glowSprite(0xff7a2a, 2.5, 0.9, TEX.flame);
      s.center.set(0.5, 0.2);
      const a = (k / 5) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.55, 0.9, Math.sin(a) * 0.55);
      s.visible = false;
      this.head.add(s);
      this.crown.push(s);
    }
    this.light = new THREE.PointLight(0xff5a2a, 20, 14, 1.4);
    this.light.position.set(0, 3.5, 1.5);
    this.root.add(this.light);
  }

  setFlash(k: number): void {
    for (const m of this.mats) {
      if (k <= 0) {
        m.emissive.copy(m.userData.baseEmissive as THREE.Color);
        m.emissiveIntensity = 1;
      } else {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = k;
      }
    }
  }

  /**
   * pose: 0 idle, 1 cast (left hand up), 2 stomp (leg up), 3 thrust (trident forward), 4 roar.
   * w is the wind-up progress 0..1; walk is walk speed 0..1.
   */
  update(dt: number, pose: number, w: number, walk: number, phase2: boolean): void {
    this.t += dt;
    const t = this.t;
    const breathe = Math.sin(t * 1.6) * 0.04;
    this.body.position.y = 2.3 + breathe + Math.abs(Math.sin(t * 3)) * 0.12 * walk;
    const step = Math.sin(t * 3) * 0.45 * walk;
    this.legL.rotation.x = step;
    this.legR.rotation.x = -step;
    this.torso.rotation.x = 0.08 + breathe;
    this.wingL.rotation.y = 0.2 + Math.sin(t * 1.3) * 0.15;
    this.wingR.rotation.y = -0.2 - Math.sin(t * 1.3) * 0.15;
    let aL = -0.2 + Math.sin(t * 1.2) * 0.08;
    let fL = -0.5;
    let aR = -0.35;
    let fR = -0.4;
    this.head.rotation.x = 0;
    if (pose === 1) {
      aL = -0.2 - w * 2.6;
      fL = -0.5 + w * 0.3;
    } else if (pose === 2) {
      this.legL.rotation.x = -w * 1.0;
      this.body.position.y += w * 0.3;
      this.torso.rotation.x = 0.08 - w * 0.2;
    } else if (pose === 3) {
      aR = -0.35 - w * 1.2;
      fR = -0.4 - w * 0.6;
      this.torso.rotation.y = -w * 0.35;
    } else if (pose === 4) {
      this.head.rotation.x = -w * 0.6;
      aL = aR = -w * 1.6;
      this.wingL.rotation.y = 0.2 + w * 0.8;
      this.wingR.rotation.y = -0.2 - w * 0.8;
    }
    if (pose !== 3) this.torso.rotation.y *= 0.9;
    this.armL.rotation.x = aL;
    this.foreL.rotation.x = fL;
    this.armR.rotation.x = aR;
    this.foreR.rotation.x = fR;
    const orb = pose === 1 ? 1 + w * 1.5 : 1;
    this.fireOrb.scale.setScalar(0.26 * orb * (1 + Math.sin(t * 20) * 0.05));
    this.orbGlow.scale.setScalar(2.2 * orb);
    for (const [k, s] of this.crown.entries()) {
      s.visible = phase2;
      s.scale.set(0.5 + Math.sin(t * 13 + k) * 0.05, 0.9 + Math.sin(t * 17 + k * 2) * 0.12, 1);
    }
    this.eyes.color.copy(hdr(phase2 ? 0xff4020 : 0xffd040, 7 + Math.sin(t * 6) * 1.5));
    this.light.intensity = (phase2 ? 30 : 20) * (1 + Math.sin(t * 9) * 0.08);
  }
}
