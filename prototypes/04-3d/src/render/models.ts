// Characters built from primitives, each with a simple joint rig the game animates by hand:
// hips, spine, head, shoulders, legs. Forward is local +z; feet sit at y = 0.
import * as THREE from 'three';
import { TEX } from './textures';
import { hdr } from './fx';

export interface Rig {
  root: THREE.Group;
  /** Hips pivot: bob and lean. */
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  /** Elbows, children of the arms. */
  foreL: THREE.Group;
  foreR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  /** Per-instance materials, so hits can flash just this one. */
  mats: THREE.MeshStandardMaterial[];
  shadow: THREE.Mesh;
  height: number;
  /** Extra named parts (torch tip, weapon, orb...). */
  extra: Record<string, THREE.Object3D>;
}

export function std(color: number, rough = 0.85, metal = 0, flat = true): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: flat });
}

export function glowMat(color: number, k: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: hdr(color, k) });
  m.toneMapped = true;
  return m;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = !(mat instanceof THREE.MeshBasicMaterial);
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function group(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

const shadowGeo = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
})();

function contactShadow(root: THREE.Group, size: number): THREE.Mesh {
  const m = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, depthWrite: false, opacity: 0.75 }));
  m.scale.set(size, 1, size);
  m.position.y = 0.015;
  m.renderOrder = 1;
  root.add(m);
  return m;
}

/** Clone every standard material under root, so this instance can flash on its own. */
function ownMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const map = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !(m.material instanceof THREE.MeshStandardMaterial)) return;
    let c = map.get(m.material);
    if (!c) {
      c = m.material.clone();
      c.userData.baseEmissive = c.emissive.clone();
      map.set(m.material, c);
    }
    m.material = c;
  });
  return [...map.values()];
}

function skeletonRig(root: THREE.Group, hipY: number): Omit<Rig, 'mats' | 'shadow' | 'height' | 'extra'> {
  const body = group(root, 0, hipY, 0);
  const torso = group(body, 0, 0, 0);
  const legL = group(body, 0.13, 0, 0);
  const legR = group(body, -0.13, 0, 0);
  const head = group(torso, 0, 0.7, 0);
  const armL = group(torso, 0.3, 0.55, 0);
  const armR = group(torso, -0.3, 0.55, 0);
  const foreL = group(armL, 0, -0.3, 0);
  const foreR = group(armR, 0, -0.3, 0);
  return { root, body, torso, head, armL, armR, foreL, foreR, legL, legR };
}

// ---------- shared geometry ----------
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.IcosahedronGeometry(1, 1),
  sphereSmooth: new THREE.SphereGeometry(1, 12, 8),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  cone6: new THREE.ConeGeometry(1, 1, 6),
  cone8: new THREE.ConeGeometry(1, 1, 8),
  halfSphere: new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2),
};

function boxMesh(mat: THREE.Material, parent: THREE.Object3D, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = mesh(G.box, mat, parent, x, y, z, rx, ry, rz);
  m.scale.set(sx, sy, sz);
  return m;
}

function limb(mat: THREE.Material, parent: THREE.Object3D, r: number, len: number, y0 = 0, geo = G.cyl6): THREE.Mesh {
  const m = mesh(geo, mat, parent, 0, y0 - len / 2, 0);
  m.scale.set(r, len, r);
  return m;
}

// ---------- the hero ----------
export function buildHero(): Rig {
  const root = new THREE.Group();
  const steel = std(0xb8bcc6, 0.45, 0.35);
  const darkSteel = std(0x6a6c76, 0.5, 0.35);
  const leather = std(0x6a4a34, 0.9);
  const cloth = std(0x8a2424, 0.95);
  const cloak = std(0x3a2430, 0.95);
  const skin = std(0xc9a185, 0.8);
  const gold = std(0xc89a3a, 0.4, 0.7);
  const wood = std(0x5a3c22, 0.9);

  const r = skeletonRig(root, 0.9);
  // Legs: thigh, boot.
  for (const leg of [r.legL, r.legR]) {
    boxMesh(leather, leg, 0.17, 0.46, 0.19, 0, -0.23, 0);
    boxMesh(darkSteel, leg, 0.19, 0.42, 0.22, 0, -0.66, 0.01);
    boxMesh(darkSteel, leg, 0.18, 0.08, 0.3, 0, -0.86, 0.05);
  }
  // Torso.
  boxMesh(steel, r.torso, 0.5, 0.42, 0.3, 0, 0.42, 0);
  boxMesh(leather, r.torso, 0.44, 0.22, 0.27, 0, 0.14, 0);
  boxMesh(gold, r.torso, 0.5, 0.07, 0.31, 0, 0.02, 0);
  boxMesh(cloth, r.torso, 0.3, 0.46, 0.03, 0, -0.2, 0.15, -0.08);
  boxMesh(cloth, r.torso, 0.3, 0.42, 0.03, 0, -0.18, -0.15, 0.08);
  const cape = boxMesh(cloak, r.torso, 0.56, 1.05, 0.05, 0, 0.05, -0.2, 0.12);
  for (const s of [1, -1]) {
    const p = mesh(G.halfSphere, steel, r.torso, 0.3 * s, 0.6, 0);
    p.scale.set(0.17, 0.13, 0.19);
  }
  // Head: face and hood.
  const face = mesh(G.sphere, skin, r.head, 0, 0.02, 0.02);
  face.scale.setScalar(0.12);
  const hood = mesh(G.sphere, cloak, r.head, 0, 0.06, -0.03);
  hood.scale.set(0.165, 0.17, 0.18);
  const tip = mesh(G.cone6, cloak, r.head, 0, 0.1, -0.16, -1.2);
  tip.scale.set(0.09, 0.2, 0.09);
  // Arms.
  for (const [arm, fore] of [[r.armL, r.foreL], [r.armR, r.foreR]] as const) {
    boxMesh(cloth, arm, 0.13, 0.32, 0.13, 0, -0.15, 0);
    boxMesh(steel, fore, 0.14, 0.28, 0.15, 0, -0.14, 0);
    const hand = mesh(G.sphere, leather, fore, 0, -0.31, 0);
    hand.scale.setScalar(0.07);
  }
  // Sword in the right hand, pointing forward.
  const sword = group(r.foreR, 0, -0.31, 0);
  sword.rotation.x = Math.PI / 2;
  const blade = boxMesh(std(0xc6ccd6, 0.3, 0.8), sword, 0.07, 0.95, 0.018, 0, 0.6, 0);
  (blade.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(0x1a2230);
  boxMesh(gold, sword, 0.28, 0.05, 0.06, 0, 0.11, 0);
  const grip = mesh(G.cyl6, leather, sword, 0, 0, 0);
  grip.scale.set(0.025, 0.2, 0.025);
  const pommel = mesh(G.sphere, gold, sword, 0, -0.11, 0);
  pommel.scale.setScalar(0.04);
  // Torch in the left hand.
  const torch = group(r.foreL, 0, -0.31, 0);
  torch.rotation.x = 0.5;
  const stick = mesh(G.cyl6, wood, torch, 0, 0.18, 0);
  stick.scale.set(0.028, 0.55, 0.028);
  const wrap = mesh(G.cyl6, std(0x2a2018, 1), torch, 0, 0.47, 0);
  wrap.scale.set(0.05, 0.12, 0.05);
  const torchTip = group(torch, 0, 0.58, 0);

  const rig: Rig = { ...r, mats: [], shadow: contactShadow(root, 1.1), height: 1.85, extra: { sword, torch, torchTip, cape, blade } };
  rig.mats = ownMaterials(root);
  return rig;
}

// ---------- skeleton warrior ----------
const bone = std(0xcfc3a6, 0.85);
const rust = std(0x7b4a2a, 0.7, 0.3);
const ironDark = std(0x4a484e, 0.55, 0.3);
const ribGeo = new THREE.TorusGeometry(1, 0.11, 4, 10, Math.PI * 1.5);

function skull(parent: THREE.Object3D, eyeColor: number, scale = 1): void {
  const s = mesh(G.sphere, bone, parent, 0, 0.06 * scale, 0.02 * scale);
  s.scale.set(0.13 * scale, 0.14 * scale, 0.15 * scale);
  boxMesh(bone, parent, 0.15 * scale, 0.06 * scale, 0.12 * scale, 0, -0.06 * scale, 0.05 * scale);
  const eye = glowMat(eyeColor, 5);
  for (const sx of [1, -1]) {
    const e = mesh(G.sphere, eye, parent, 0.05 * sx * scale, 0.07 * scale, 0.13 * scale);
    e.scale.setScalar(0.028 * scale);
  }
}

function boneBody(r: ReturnType<typeof skeletonRig>, scale = 1): void {
  const spine = mesh(G.cyl6, bone, r.torso, 0, 0.32 * scale, -0.02);
  spine.scale.set(0.035 * scale, 0.65 * scale, 0.035 * scale);
  for (let k = 0; k < 4; k++) {
    const rib = mesh(ribGeo, bone, r.torso, 0, (0.28 + k * 0.09) * scale, 0.0, Math.PI / 2, 0, Math.PI * 0.75 + Math.PI);
    const rr = (0.17 - Math.abs(k - 1.8) * 0.02) * scale;
    rib.scale.set(rr, rr * 0.8, 0.14);
  }
  boxMesh(bone, r.torso, 0.3 * scale, 0.1 * scale, 0.15 * scale, 0, 0, 0);
  for (const leg of [r.legL, r.legR]) {
    limb(bone, leg, 0.035 * scale, 0.42 * scale, 0);
    const knee = mesh(G.sphere, bone, leg, 0, -0.44 * scale, 0);
    knee.scale.setScalar(0.05 * scale);
    limb(bone, leg, 0.03 * scale, 0.38 * scale, -0.46 * scale);
    boxMesh(bone, leg, 0.08 * scale, 0.05 * scale, 0.16 * scale, 0, -0.86 * scale, 0.04 * scale);
  }
  for (const [arm, fore] of [[r.armL, r.foreL], [r.armR, r.foreR]] as const) {
    limb(bone, arm, 0.03 * scale, 0.3 * scale, 0);
    limb(bone, fore, 0.026 * scale, 0.28 * scale, 0);
    const h = mesh(G.sphere, bone, fore, 0, -0.3 * scale, 0);
    h.scale.setScalar(0.05 * scale);
  }
}

export function buildSkeleton(variant: number): Rig {
  const root = new THREE.Group();
  const r = skeletonRig(root, 0.88);
  boneBody(r);
  skull(r.head, 0xff3a1a);
  // Rusty shoulder plate and a notched blade.
  const p = mesh(G.halfSphere, rust, r.torso, 0.3, 0.58, 0, 0, 0, -0.3);
  p.scale.set(0.15, 0.12, 0.17);
  const sword = group(r.foreR, 0, -0.3, 0);
  sword.rotation.x = Math.PI / 2;
  boxMesh(rust, sword, 0.08, 0.75, 0.02, 0, 0.45, 0);
  boxMesh(ironDark, sword, 0.2, 0.04, 0.05, 0, 0.07, 0);
  if (variant % 2 === 0) {
    const shield = mesh(G.cyl8, std(0x4a3524, 0.9), r.foreL, 0.06, -0.2, 0.05, 0, 0, Math.PI / 2);
    shield.scale.set(0.26, 0.04, 0.26);
    const boss = mesh(G.sphere, ironDark, r.foreL, 0.09, -0.2, 0.05);
    boss.scale.setScalar(0.06);
  }
  const rig: Rig = { ...r, mats: [], shadow: contactShadow(root, 0.9), height: 1.7, extra: { weapon: sword } };
  rig.mats = ownMaterials(root);
  return rig;
}

// ---------- cultist caster ----------
export function buildCultist(): Rig {
  const root = new THREE.Group();
  const robe = std(0x3a0f14, 0.95);
  const robeDark = std(0x16090c, 0.95);
  const trim = std(0xa8782a, 0.5, 0.6);
  const r = skeletonRig(root, 0.2);
  const skirt = mesh(G.cone8, robe, r.body, 0, 0.55, 0);
  skirt.scale.set(0.42, 1.2, 0.42);
  const hem = mesh(G.cyl8, trim, r.body, 0, -0.03, 0);
  hem.scale.set(0.38, 0.05, 0.38);
  r.torso.position.y = 0.75;
  boxMesh(robe, r.torso, 0.42, 0.42, 0.28, 0, 0.35, 0);
  r.head.position.y = 0.72;
  const hood = mesh(G.cone6, robeDark, r.head, 0, 0.12, -0.02);
  hood.scale.set(0.2, 0.46, 0.2);
  const cowl = mesh(G.sphere, robeDark, r.head, 0, 0.0, 0);
  cowl.scale.set(0.17, 0.15, 0.17);
  const voidFace = mesh(G.sphere, new THREE.MeshBasicMaterial({ color: 0x000000 }), r.head, 0, 0.0, 0.08);
  voidFace.scale.set(0.11, 0.11, 0.08);
  const eye = glowMat(0xff8a2a, 6);
  for (const sx of [1, -1]) {
    const e = mesh(G.sphere, eye, r.head, 0.045 * sx, 0.01, 0.15);
    e.scale.setScalar(0.022);
  }
  r.armL.position.set(0.26, 0.55, 0);
  r.armR.position.set(-0.26, 0.55, 0);
  for (const [arm, fore] of [[r.armL, r.foreL], [r.armR, r.foreR]] as const) {
    const s = mesh(G.cone6, robe, arm, 0, -0.16, 0, Math.PI);
    s.scale.set(0.1, 0.34, 0.1);
    fore.position.y = -0.3;
    const sl = mesh(G.cone6, robe, fore, 0, -0.14, 0, Math.PI);
    sl.scale.set(0.11, 0.3, 0.11);
    const h = mesh(G.sphere, std(0x8a9a80, 0.8), fore, 0, -0.3, 0);
    h.scale.setScalar(0.05);
  }
  // The fire it channels, held between the hands.
  const orb = mesh(G.sphereSmooth, glowMat(0xff7a2a, 4), r.torso, 0, 0.2, 0.42);
  orb.scale.setScalar(0.09);
  const rig: Rig = { ...r, mats: [], shadow: contactShadow(root, 0.9), height: 1.8, extra: { orb } };
  rig.mats = ownMaterials(root);
  return rig;
}

// ---------- ghoul ----------
export function buildGhoul(imp = false): Rig {
  const root = new THREE.Group();
  const flesh = std(imp ? 0x8a2418 : 0x6e7a66, 0.8);
  const fleshDark = std(imp ? 0x4a120c : 0x3e463a, 0.85);
  const claw = std(0x1a1614, 0.5);
  const r = skeletonRig(root, 0.62);
  r.torso.rotation.x = 0.75;
  boxMesh(flesh, r.torso, 0.42, 0.5, 0.3, 0, 0.3, 0);
  boxMesh(fleshDark, r.torso, 0.36, 0.2, 0.26, 0, 0.02, 0);
  const hump = mesh(G.sphere, flesh, r.torso, 0, 0.45, -0.12);
  hump.scale.set(0.24, 0.2, 0.2);
  r.head.position.set(0, 0.6, 0.08);
  r.head.rotation.x = -0.6;
  const h = mesh(G.sphere, flesh, r.head, 0, 0.05, 0.05);
  h.scale.set(0.15, 0.13, 0.18);
  boxMesh(fleshDark, r.head, 0.18, 0.06, 0.16, 0, -0.06, 0.1);
  const eye = glowMat(imp ? 0xffd23a : 0xe8ff5a, 6);
  for (const sx of [1, -1]) {
    const e = mesh(G.sphere, eye, r.head, 0.06 * sx, 0.08, 0.19);
    e.scale.setScalar(0.024);
  }
  if (imp) {
    for (const sx of [1, -1]) {
      const horn = mesh(G.cone6, claw, r.head, 0.09 * sx, 0.18, 0.0, -0.4, 0, -0.4 * sx);
      horn.scale.set(0.035, 0.18, 0.035);
    }
  }
  r.armL.position.set(0.27, 0.5, 0);
  r.armR.position.set(-0.27, 0.5, 0);
  for (const [arm, fore] of [[r.armL, r.foreL], [r.armR, r.foreR]] as const) {
    limb(flesh, arm, 0.055, 0.4, 0);
    fore.position.y = -0.4;
    limb(flesh, fore, 0.05, 0.38, 0);
    for (let k = -1; k <= 1; k++) {
      const c = mesh(G.cone6, claw, fore, k * 0.035, -0.44, 0.02, 0.3);
      c.scale.set(0.018, 0.12, 0.018);
    }
  }
  for (const leg of [r.legL, r.legR]) {
    const th = mesh(G.cyl6, fleshDark, leg, 0, -0.16, 0.08, -0.6);
    th.scale.set(0.07, 0.36, 0.07);
    const sh = mesh(G.cyl6, fleshDark, leg, 0, -0.44, 0.08, 0.5);
    sh.scale.set(0.05, 0.36, 0.05);
    boxMesh(claw, leg, 0.09, 0.04, 0.16, 0, -0.6, 0.12);
  }
  const rig: Rig = { ...r, mats: [], shadow: contactShadow(root, 0.9), height: 1.2, extra: {} };
  rig.mats = ownMaterials(root);
  if (imp) root.scale.setScalar(0.8);
  return rig;
}

// ---------- bone knight (brute) ----------
export function buildBrute(): Rig {
  const root = new THREE.Group();
  const s = 1.35;
  const r = skeletonRig(root, 0.88 * s);
  r.head.position.y = 0.7 * s;
  r.armL.position.set(0.3 * s, 0.55 * s, 0);
  r.armR.position.set(-0.3 * s, 0.55 * s, 0);
  r.foreL.position.y = -0.3 * s;
  r.foreR.position.y = -0.3 * s;
  r.legL.position.x = 0.13 * s;
  r.legR.position.x = -0.13 * s;
  boneBody(r, s);
  skull(r.head, 0x5ab8ff, s);
  const armor = std(0x2a2a30, 0.5, 0.75);
  const armorEdge = std(0x6a5a3a, 0.5, 0.6);
  boxMesh(armor, r.torso, 0.6, 0.5, 0.4, 0, 0.5, 0.02);
  boxMesh(armorEdge, r.torso, 0.62, 0.06, 0.42, 0, 0.26, 0.02);
  for (const sx of [1, -1]) {
    const p = mesh(G.halfSphere, armor, r.torso, 0.42 * sx, 0.78, 0, 0, 0, -0.3 * sx);
    p.scale.set(0.24, 0.18, 0.26);
    const spike = mesh(G.cone6, armorEdge, r.torso, 0.5 * sx, 0.92, 0, 0, 0, -0.5 * sx);
    spike.scale.set(0.05, 0.2, 0.05);
  }
  const helm = mesh(G.cyl8, armor, r.head, 0, 0.14, 0.01);
  helm.scale.set(0.2, 0.18, 0.21);
  for (const sx of [1, -1]) {
    const horn = mesh(G.cone6, bone, r.head, 0.2 * sx, 0.3, 0, 0, 0, -0.7 * sx);
    horn.scale.set(0.05, 0.3, 0.05);
  }
  // Great axe held in both hands.
  const axe = group(r.foreR, 0, -0.3 * s, 0);
  axe.rotation.x = Math.PI / 2;
  const haft = mesh(G.cyl6, std(0x3a2818, 0.9), axe, 0, 0.5, 0);
  haft.scale.set(0.035, 1.5, 0.035);
  const head = mesh(G.cyl8, ironDark, axe, 0.18, 1.1, 0, 0, 0, Math.PI / 2);
  head.scale.set(0.32, 0.36, 0.04);
  head.geometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false, 0, Math.PI);
  const rig: Rig = { ...r, mats: [], shadow: contactShadow(root, 1.6), height: 2.4, extra: { weapon: axe } };
  rig.mats = ownMaterials(root);
  return rig;
}

/** Walk cycle plus idle breathing, shared by the humanoids. */
export function animateWalk(r: Rig, phase: number, amount: number, t: number): void {
  const sw = Math.sin(phase) * 0.7 * amount;
  r.legL.rotation.x = sw;
  r.legR.rotation.x = -sw;
  r.armL.rotation.x = -sw * 0.7;
  r.armR.rotation.x = sw * 0.7;
  r.body.position.y = r.body.userData.baseY + Math.abs(Math.cos(phase)) * 0.05 * amount + Math.sin(t * 2) * 0.01;
  r.torso.rotation.z = Math.sin(phase) * 0.05 * amount;
}

export function initRig(r: Rig): void {
  r.body.userData.baseY = r.body.position.y;
  r.torso.userData.baseRX = r.torso.rotation.x;
}

export function setFlash(r: Rig, k: number, color = 0xffffff): void {
  for (const m of r.mats) {
    if (k <= 0) {
      m.emissive.copy(m.userData.baseEmissive as THREE.Color);
      m.emissiveIntensity = 1;
    } else {
      m.emissive.setHex(color);
      m.emissiveIntensity = k * 1.5;
    }
  }
}
