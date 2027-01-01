// XV · The Devil, low-poly and lofted: goat legs, a red giant's chest, a goat skull with
// tapered spiral horns, bat wings, a trident, broken chains. About 5 m tall.
import * as THREE from 'three';
import { glowMat, std } from './models';
import { glowSprite, hdr } from './fx';
import { TEX } from './textures';
import { chamferBox, curve, domeGeo, jitter, limbGeo, loft, taperTube } from './lowpoly';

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
    const skin = std(0x8a2216, 0.75);
    const skinDark = std(0x461008, 0.8);
    const fur = std(0x2e1c16, 1);
    const horn = std(0xd8caa8, 0.6);
    const hoof = std(0x171214, 0.5, 0.2);
    const iron = std(0x34302f, 0.55, 0.4);
    const gold = std(0xc89a3a, 0.4, 0.5);
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x4e0e0a, roughness: 0.7, side: THREE.DoubleSide, emissive: 0x200202, flatShading: true });
    this.mats.push(skin, skinDark, fur, horn, hoof, iron, gold, wingMat);
    for (const m of this.mats) m.userData.baseEmissive = m.emissive.clone();

    const add = (geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = !(m instanceof THREE.MeshBasicMaterial);
      parent.add(mesh);
      return mesh;
    };
    const ico0 = new THREE.IcosahedronGeometry(1, 0);
    const spike = loft([{ y: 0, r: 1 }, { y: 1, r: 0 }], 4, { rot: Math.PI / 4 });
    const dome = domeGeo(8, 3);

    this.root.add(this.body);
    this.body.position.y = 2.3;
    // Goat legs: thigh forward to the knee, shin back to the hock, cannon, hoof.
    for (const [leg, sx] of [[this.legL, 1], [this.legR, -1]] as const) {
      leg.position.set(0.55 * sx, 0, 0);
      this.body.add(leg);
      add(jitter(limbGeo([0.38, 0.36, 0.22], 1.0, 7), 0.04, 3 + sx), fur, leg, 0, 0.05, 0.05, 1, 1, 1, -0.45);
      add(jitter(new THREE.IcosahedronGeometry(1, 0), 0.2, 8), fur, leg, 0, -0.88, 0.5, 0.26, 0.2, 0.26);
      add(limbGeo([0.2, 0.16, 0.12], 1.0, 6), skinDark, leg, 0, -0.9, 0.48, 1, 1, 1, 0.5);
      add(limbGeo([0.12, 0.11], 0.38, 6), skinDark, leg, 0, -1.78, 0.0);
      add(loft([{ y: -2.3, rx: 0.2, rz: 0.27, z: 0.06 }, { y: -2.2, rx: 0.19, rz: 0.24, z: 0.04 }, { y: -2.12, rx: 0.14, rz: 0.15 }], 6), hoof, leg);
    }
    // Shaggy hips and a gold belt.
    add(jitter(loft([{ y: -0.4, rx: 0.62, rz: 0.44 }, { y: -0.05, rx: 0.84, rz: 0.58 }, { y: 0.28, rx: 0.78, rz: 0.52 }], 9), 0.06, 12), fur, this.body);
    this.body.add(this.torso);
    // A V-shaped giant's chest.
    add(loft([
      { y: 0.2, rx: 0.7, rz: 0.48 },
      { y: 0.6, rx: 0.78, rz: 0.52, z: 0.04 },
      { y: 1.1, rx: 1.0, rz: 0.62, z: 0.08 },
      { y: 1.5, rx: 1.2, rz: 0.66, z: 0.06 },
      { y: 1.82, rx: 1.08, rz: 0.56 },
      { y: 2.02, rx: 0.5, rz: 0.38, z: 0.06 },
    ], 8, { rot: Math.PI / 8 }), skin, this.torso);
    add(loft([{ y: 0.2, rx: 0.73, rz: 0.51 }, { y: 0.36, rx: 0.75, rz: 0.52 }], 8, { rot: Math.PI / 8 }), gold, this.torso);
    // Pectorals and a ridge of abdominals.
    for (const sx of [1, -1]) {
      add(dome, skin, this.torso, 0.38 * sx, 1.38, 0.5, 0.44, 0.2, 0.34, Math.PI / 2 - 0.15, 0, 0);
      for (let k = 0; k < 3; k++) add(dome, skinDark, this.torso, 0.17 * sx, 0.55 + k * 0.22, 0.45, 0.15, 0.08, 0.1, Math.PI / 2, 0, 0);
    }
    for (const sx of [1, -1]) add(dome, skin, this.torso, 0.98 * sx, 1.62, 0, 0.5, 0.42, 0.5, 0, 0, -0.3 * sx);
    // Head: a goat skull with a long snout, jaw, goatee, ears and spiral horns.
    this.head.position.set(0, 2.05, 0.2);
    this.torso.add(this.head);
    add(loft([{ y: 0, rx: 0.3, rz: 0.32 }, { y: 0.25, rx: 0.42, rz: 0.43 }, { y: 0.5, rx: 0.34, rz: 0.37, z: -0.02 }, { y: 0.64, r: 0, z: -0.06 }], 8, { rot: Math.PI / 8 }), skinDark, this.head);
    add(loft([{ y: 0, rx: 0.27, rz: 0.24 }, { y: 0.35, rx: 0.21, rz: 0.18 }, { y: 0.6, rx: 0.15, rz: 0.12 }, { y: 0.68, rx: 0.1, rz: 0.08 }], 6), skinDark, this.head, 0, 0.2, 0.15, 1, 1, 1, Math.PI / 2 + 0.35);
    add(loft([{ y: 0, rx: 0.2, rz: 0.1 }, { y: 0.5, rx: 0.12, rz: 0.07 }], 6), skin, this.head, 0, 0.0, 0.18, 1, 1, 1, Math.PI / 2 + 0.75);
    add(jitter(loft([{ y: -0.5, r: 0 }, { y: 0, rx: 0.12, rz: 0.1 }], 5), 0.03, 4), fur, this.head, 0, -0.25, 0.55, 1, 1, 1, 0.3);
    this.eyes = glowMat(0xffd040, 7);
    for (const sx of [1, -1]) {
      add(ico0, this.eyes, this.head, 0.19 * sx, 0.3, 0.37, 0.07, 0.045, 0.04, 0, 0.3 * sx, 0);
      add(spike, skinDark, this.head, 0.38 * sx, 0.3, 0, 0.09, 0.32, 0.05, 0, 0, -1.7 * sx);
      const pts: [number, number, number][] = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const a = t * Math.PI * 1.35;
        pts.push([sx * (0.25 + t * 0.9 + Math.sin(a) * 0.2), 0.5 + Math.sin(a) * 0.9, -Math.cos(a) * 0.5 + 0.4 - t * 0.2]);
      }
      add(taperTube(curve(pts), 14, 0.17, 0.02, 6), horn, this.head);
    }
    // Arms: bulging upper arm, forearm, iron shackle, fist with claws, broken chain.
    const link = (() => {
      const g = new THREE.TorusGeometry(0.1, 0.035, 3, 6).toNonIndexed();
      g.computeVertexNormals();
      return g;
    })();
    for (const [arm, fore, sx] of [[this.armL, this.foreL, 1], [this.armR, this.foreR, -1]] as const) {
      arm.position.set(1.05 * sx, 1.7, 0);
      this.torso.add(arm);
      add(limbGeo([0.27, 0.31, 0.22], 1.0, 7), skin, arm);
      fore.position.y = -1.0;
      arm.add(fore);
      add(limbGeo([0.22, 0.26, 0.19], 1.0, 7), skin, fore);
      add(loft([{ y: -0.9, r: 0.27 }, { y: -0.62, r: 0.29 }], 7), iron, fore);
      add(loft([{ y: -0.32, rx: 0.2, rz: 0.18, z: 0.02 }, { y: -0.12, rx: 0.27, rz: 0.26 }, { y: 0.06, rx: 0.24, rz: 0.24 }, { y: 0.14, rx: 0.19, rz: 0.19 }], 6), skinDark, fore, 0, -1.1, 0);
      for (let k = -1; k <= 1; k++) add(spike, horn, fore, k * 0.1, -1.36, 0.1, 0.04, 0.24, 0.04, Math.PI - 0.5, 0, 0);
      for (let k = 0; k < 4; k++) add(link, iron, fore, 0, -0.95 - k * 0.17, -0.27 - k * 0.04, 1, 1, 1, 0, k % 2 ? Math.PI / 2 : 0, 0);
    }
    this.armL.rotation.z = 0.25;
    this.armR.rotation.z = -0.25;
    // Fire held in the left hand.
    this.hand.position.set(0, -1.25, 0.3);
    this.foreL.add(this.hand);
    this.fireOrb = add(new THREE.IcosahedronGeometry(1, 1), glowMat(0xff6a1a, 4), this.hand, 0, 0, 0, 0.26, 0.26, 0.26);
    this.orbGlow = glowSprite(0xff5a1a, 1.6, 2.2);
    this.hand.add(this.orbGlow);
    // Trident in the right hand.
    const tri = new THREE.Group();
    tri.position.set(0, -1.2, 0);
    tri.rotation.x = 0.15;
    this.foreR.add(tri);
    add(limbGeo([0.065, 0.06, 0.07], 4.2, 6), iron, tri, 0, 2.5, 0);
    add(chamferBox(0.78, 0.12, 0.12, 0.03), gold, tri, 0, 2.5, 0);
    for (const x of [-0.34, 0, 0.34]) {
      const h = x ? 0.6 : 0.8;
      add(loft([{ y: 0, rx: 0.06, rz: 0.04 }, { y: h * 0.75, rx: 0.05, rz: 0.035 }, { y: h, r: 0 }], 4), gold, tri, x, 2.55, 0);
      add(spike, gold, tri, x + (x >= 0 ? 0.05 : -0.05), 2.55 + h * 0.62, 0, 0.04, 0.16, 0.03, 0, 0, x >= 0 ? 2.5 : -2.5);
    }
    // Wings: a faceted membrane between finger bones.
    const wgeo = new THREE.ShapeGeometry(wingShape(), 2);
    for (const [wing, sx] of [[this.wingL, 1], [this.wingR, -1]] as const) {
      wing.position.set(0.4 * sx, 1.6, -0.45);
      this.torso.add(wing);
      const m = new THREE.Mesh(wgeo, wingMat);
      m.scale.set(1.25 * sx, 1.25, 1.25);
      m.rotation.y = sx > 0 ? -0.5 : 0.5;
      m.castShadow = true;
      wing.add(m);
      for (const [x, y] of [[3.2, 2.2], [3.3, 0.4], [2.6, -0.8], [1.6, -1.5]]) {
        const len = Math.hypot(x, y);
        const b = add(limbGeo([0.05, 0.035, 0.015], len, 5), skinDark, m, 0, 0, 0.01, 1, 1, 1, 0, 0, Math.atan2(y, x) + Math.PI / 2);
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
