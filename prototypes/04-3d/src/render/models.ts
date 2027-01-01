// Low-poly characters, each with a simple joint rig the game animates by hand: hips, spine,
// head, shoulders, elbows, legs. Forward is local +z; feet sit at y = 0.
// Shapes are lofted from cross-sections (see lowpoly.ts) so they read as continuous, chunky
// forms made of flat facets, not stacked boxes.
import * as THREE from 'three';
import { TEX } from './textures';
import { hdr } from './fx';
import { chamferBox, curve, domeGeo, jitter, limbGeo, loft, Ring, rockGeo, taperTube } from './lowpoly';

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

/** Scale every ring of a loft description. */
function sc(rings: Ring[], s: number): Ring[] {
  return rings.map((r) => ({
    y: r.y * s,
    r: r.r !== undefined ? r.r * s : undefined,
    rx: r.rx !== undefined ? r.rx * s : undefined,
    rz: r.rz !== undefined ? r.rz * s : undefined,
    x: r.x !== undefined ? r.x * s : undefined,
    z: r.z !== undefined ? r.z * s : undefined,
  }));
}

// ---------- shared low-poly parts ----------
const dome7 = domeGeo(7, 3);
const dome6 = domeGeo(6, 2);
const ico0 = new THREE.IcosahedronGeometry(1, 0);
const ico1 = new THREE.IcosahedronGeometry(1, 1);
const spike4 = loft([{ y: 0, r: 1 }, { y: 1, r: 0 }], 4, { rot: Math.PI / 4 });
const spike5 = loft([{ y: 0, r: 1 }, { y: 1, r: 0 }], 5);

/** A chunky fist at the end of a forearm (y = -len). */
function fist(mat: THREE.Material, parent: THREE.Object3D, y: number, s = 1): THREE.Mesh {
  const g = loft(sc([{ y: -0.055, rx: 0.045, rz: 0.04, z: 0.005 }, { y: -0.02, rx: 0.062, rz: 0.058 }, { y: 0.03, rx: 0.058, rz: 0.055 }, { y: 0.05, rx: 0.04, rz: 0.04 }], s), 6, { rot: Math.PI / 6 });
  return mesh(g, mat, parent, 0, y, 0);
}

// ---------- the hero ----------
export function buildHero(): Rig {
  const root = new THREE.Group();
  const steel = std(0x8c909a, 0.55, 0.2);
  const darkSteel = std(0x5e616c, 0.55, 0.25);
  const leather = std(0x6a4a34, 0.9);
  const trousers = std(0x3e3430, 0.95);
  const cloth = std(0x9a2a26, 0.95);
  const cloak = std(0x3c2a34, 0.95);
  const skin = std(0xd0a486, 0.8);
  const hair = std(0x3a2a20, 0.9);
  const gold = std(0xd2a444, 0.45, 0.5);
  const wood = std(0x5a3c22, 0.9);
  const dark = std(0x1a1416, 0.9);

  const r = skeletonRig(root, 0.9);
  // Legs: thigh, knee cop, greave, boot.
  for (const leg of [r.legL, r.legR]) {
    mesh(limbGeo([0.1, 0.1, 0.078], 0.44, 7), trousers, leg);
    const knee = mesh(dome6, steel, leg, 0, -0.44, 0.045, Math.PI / 2 + 0.2);
    knee.scale.set(0.07, 0.05, 0.075);
    mesh(limbGeo([0.076, 0.088, 0.078, 0.07], 0.36, 7), darkSteel, leg, 0, -0.44, 0);
    const boot = mesh(loft([{ y: -0.055, rx: 0.08, rz: 0.15, z: 0.035 }, { y: 0.02, rx: 0.08, rz: 0.14, z: 0.03 }, { y: 0.06, rx: 0.07, rz: 0.09 }], 6, { rot: Math.PI / 6 }), darkSteel, leg, 0, -0.84, 0.02);
    boot.castShadow = true;
  }
  // Hips and belt.
  mesh(loft([{ y: -0.12, rx: 0.2, rz: 0.14 }, { y: 0.0, rx: 0.215, rz: 0.155 }, { y: 0.13, rx: 0.2, rz: 0.145 }], 8, { rot: Math.PI / 8 }), leather, r.torso);
  mesh(loft([{ y: 0.0, rx: 0.225, rz: 0.163 }, { y: 0.06, rx: 0.225, rz: 0.163 }], 8, { rot: Math.PI / 8 }), dark, r.torso);
  mesh(chamferBox(0.08, 0.07, 0.03, 0.012), gold, r.torso, 0, 0.03, 0.165);
  // Tabard front and back: tapered cloth panels.
  const tabard = loft([{ y: -0.5, rx: 0.19, rz: 0.03 }, { y: 0.0, rx: 0.16, rz: 0.03 }], 4, { rot: Math.PI / 4 });
  mesh(tabard, cloth, r.torso, 0, 0.02, 0.15, -0.1);
  mesh(tabard, cloth, r.torso, 0, 0.02, -0.15, 0.1);
  // Breastplate: a V-shaped chest, flat front face.
  mesh(loft([
    { y: 0.1, rx: 0.19, rz: 0.135 },
    { y: 0.28, rx: 0.235, rz: 0.16, z: 0.012 },
    { y: 0.46, rx: 0.275, rz: 0.175, z: 0.018 },
    { y: 0.58, rx: 0.25, rz: 0.155 },
    { y: 0.65, rx: 0.14, rz: 0.1 },
  ], 8, { rot: Math.PI / 8 }), steel, r.torso);
  // Gold trim across the chest and a mantle of the cloak around the neck.
  mesh(loft([{ y: 0.43, rx: 0.285, rz: 0.183, z: 0.018 }, { y: 0.47, rx: 0.283, rz: 0.183, z: 0.018 }], 8, { rot: Math.PI / 8 }), gold, r.torso);
  mesh(loft([{ y: 0.5, rx: 0.27, rz: 0.19, z: -0.01 }, { y: 0.6, rx: 0.25, rz: 0.18, z: -0.01 }, { y: 0.69, rx: 0.15, rz: 0.12, z: -0.02 }], 8, { rot: Math.PI / 8 }), cloak, r.torso);
  // Cape: an open, flaring half-shell down the back.
  const capeMat = std(0x3c2a34, 0.95);
  capeMat.side = THREE.DoubleSide;
  const cape = mesh(loft([
    { y: -0.55, rx: 0.36, rz: 0.27, z: -0.05 },
    { y: -0.1, rx: 0.31, rz: 0.23, z: -0.02 },
    { y: 0.35, rx: 0.28, rz: 0.2 },
    { y: 0.62, rx: 0.24, rz: 0.17 },
  ], 7, { arc: [Math.PI + 0.35, Math.PI * 2 - 0.35] }), capeMat, r.torso);
  // Pauldrons, two layered plates each.
  for (const s of [1, -1]) {
    const p = mesh(dome7, steel, r.torso, 0.3 * s, 0.53, 0, 0, 0, -0.35 * s);
    p.scale.set(0.17, 0.14, 0.19);
    const p2 = mesh(dome7, darkSteel, r.torso, 0.34 * s, 0.45, 0, 0, 0, -0.55 * s);
    p2.scale.set(0.15, 0.1, 0.17);
  }
  // Head: face under a hood.
  mesh(loft([{ y: 0.56, r: 0.06 }, { y: 0.72, r: 0.065 }], 6), skin, r.torso);
  mesh(loft([
    { y: -0.03, rx: 0.05, rz: 0.045, z: 0.06 },
    { y: 0.02, rx: 0.1, rz: 0.095, z: 0.035 },
    { y: 0.1, rx: 0.122, rz: 0.125, z: 0.012 },
    { y: 0.19, rx: 0.124, rz: 0.128 },
    { y: 0.26, rx: 0.09, rz: 0.1, z: -0.01 },
    { y: 0.3, r: 0, z: -0.01 },
  ], 8, { rot: Math.PI / 8 }), skin, r.head);
  // Beard, nose, eyes.
  mesh(loft([{ y: -0.05, rx: 0.045, rz: 0.03, z: 0.085 }, { y: 0.03, rx: 0.1, rz: 0.06, z: 0.08 }, { y: 0.07, rx: 0.1, rz: 0.04, z: 0.1 }], 6), hair, r.head);
  const nose = mesh(spike4, skin, r.head, 0, 0.1, 0.13, Math.PI / 2);
  nose.scale.set(0.022, 0.05, 0.03);
  for (const s of [1, -1]) mesh(chamferBox(0.03, 0.022, 0.01, 0.004), dark, r.head, 0.045 * s, 0.135, 0.128);
  mesh(chamferBox(0.13, 0.025, 0.02, 0.006), hair, r.head, 0, 0.16, 0.124);
  mesh(loft([
    { y: -0.02, rx: 0.155, rz: 0.15, z: -0.065 },
    { y: 0.12, rx: 0.172, rz: 0.172, z: -0.055 },
    { y: 0.25, rx: 0.16, rz: 0.168, z: -0.05 },
    { y: 0.34, rx: 0.1, rz: 0.11, z: -0.07 },
    { y: 0.38, r: 0, z: -0.12 },
  ], 8, { rot: Math.PI / 8 }), cloak, r.head);
  // Arms: sleeve, elbow cop, gauntlet, fist.
  for (const [arm, fore, s] of [[r.armL, r.foreL, 1], [r.armR, r.foreR, -1]] as const) {
    mesh(limbGeo([0.078, 0.086, 0.068], 0.3, 6), cloth, arm);
    const cop = mesh(dome6, steel, fore, 0.02 * s, 0.0, -0.02, -Math.PI / 2);
    cop.scale.set(0.07, 0.05, 0.07);
    mesh(limbGeo([0.062, 0.07, 0.082], 0.26, 6), steel, fore);
    fist(leather, fore, -0.31);
  }
  // Sword in the right hand, pointing forward.
  const sword = group(r.foreR, 0, -0.31, 0);
  sword.rotation.x = Math.PI / 2;
  const bladeMat = std(0xd0d6e0, 0.3, 0.6);
  bladeMat.emissive = new THREE.Color(0x1a2230);
  const blade = mesh(loft([{ y: 0.11, rx: 0.04, rz: 0.013 }, { y: 0.86, rx: 0.034, rz: 0.011 }, { y: 1.02, r: 0 }], 4), bladeMat, sword);
  mesh(loft([{ y: 0.09, rx: 0.16, rz: 0.03 }, { y: 0.12, rx: 0.12, rz: 0.028 }], 6), gold, sword);
  mesh(limbGeo([0.024, 0.027, 0.024], 0.2, 5), leather, sword, 0, 0.1, 0);
  const pommel = mesh(ico0, gold, sword, 0, -0.12, 0);
  pommel.scale.setScalar(0.042);
  // Torch in the left hand.
  const torch = group(r.foreL, 0, -0.31, 0);
  torch.rotation.x = 0.5;
  mesh(limbGeo([0.036, 0.03, 0.024], 0.62, 5), wood, torch, 0, 0.46, 0);
  const wrap = mesh(jitter(new THREE.IcosahedronGeometry(1, 0), 0.15, 3), std(0x2a2018, 1), torch, 0, 0.5, 0);
  wrap.scale.set(0.06, 0.09, 0.06);
  const torchTip = group(torch, 0, 0.58, 0);

  const rig: Rig = { ...r, mats: [], shadow: contactShadow(root, 1.1), height: 1.85, extra: { sword, torch, torchTip, cape, blade } };
  rig.mats = ownMaterials(root);
  return rig;
}

// ---------- undead parts ----------
const bone = std(0xd2c6a6, 0.85);
const boneDark = std(0x8e8268, 0.9);
const rust = std(0x7b4a2a, 0.75, 0.2);
const ironDark = std(0x46444c, 0.6, 0.25);
const socket = new THREE.MeshBasicMaterial({ color: 0x050304 });

/** A bone from y = 0 down to -len, knobby at both ends. */
const boneCache = new Map<string, THREE.BufferGeometry>();
function boneGeo(len: number, r: number): THREE.BufferGeometry {
  const key = `${len.toFixed(3)}:${r.toFixed(3)}`;
  let g = boneCache.get(key);
  if (!g) {
    g = loft([
      { y: -len, r: r * 1.6 },
      { y: -len + r * 1.4, r: r * 1.5 },
      { y: -len + r * 3.2, r },
      { y: -r * 3.2, r },
      { y: -r * 1.4, r: r * 1.5 },
      { y: 0, r: r * 1.5 },
    ], 5);
    boneCache.set(key, g);
  }
  return g;
}

/** Skull in a head group (y = 0 is the neck top). */
function skull(parent: THREE.Object3D, eyeColor: number, s = 1): void {
  mesh(loft(sc([
    { y: -0.01, rx: 0.085, rz: 0.09, z: 0.03 },
    { y: 0.05, rx: 0.125, rz: 0.135, z: 0.01 },
    { y: 0.15, rx: 0.13, rz: 0.142 },
    { y: 0.22, rx: 0.095, rz: 0.11, z: -0.01 },
    { y: 0.26, r: 0, z: -0.02 },
  ], s), 7, { rot: Math.PI / 14 }), bone, parent);
  // Cheekbones and the upper teeth.
  mesh(loft(sc([{ y: -0.05, rx: 0.08, rz: 0.05, z: 0.08 }, { y: 0.03, rx: 0.115, rz: 0.07, z: 0.07 }], s), 6), bone, parent);
  // Jaw.
  mesh(loft(sc([{ y: -0.1, rx: 0.06, rz: 0.04, z: 0.085 }, { y: -0.05, rx: 0.085, rz: 0.065, z: 0.06 }, { y: -0.02, rx: 0.085, rz: 0.06, z: 0.05 }], s), 6), boneDark, parent);
  const eye = glowMat(eyeColor, 5);
  for (const sx of [1, -1]) {
    const so = mesh(ico0, socket, parent, 0.05 * sx * s, 0.075 * s, 0.11 * s);
    so.scale.set(0.042 * s, 0.038 * s, 0.03 * s);
    const e = mesh(ico0, eye, parent, 0.05 * sx * s, 0.075 * s, 0.128 * s);
    e.scale.setScalar(0.018 * s);
  }
  const nose = mesh(spike4, socket, parent, 0, 0.02 * s, 0.135 * s, Math.PI / 2);
  nose.scale.set(0.018 * s, 0.01 * s, 0.03 * s);
}

const ribGeo = (() => {
  const g = new THREE.TorusGeometry(1, 0.13, 3, 6, Math.PI * 1.45).toNonIndexed();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
})();

function boneBody(r: ReturnType<typeof skeletonRig>, s = 1): void {
  // Spine of stacked vertebrae.
  for (let k = 0; k < 7; k++) {
    const v = mesh(chamferBox(0.06, 0.06, 0.06, 0.015), boneDark, r.torso, 0, (0.06 + k * 0.085) * s, -0.09 * s, 0, k * 0.3);
    v.scale.setScalar(s);
  }
  for (let k = 0; k < 4; k++) {
    const rib = mesh(ribGeo, bone, r.torso, 0, (0.3 + k * 0.085) * s, -0.02 * s, Math.PI / 2, 0, Math.PI * 0.775 + Math.PI);
    const rr = (0.17 - Math.abs(k - 1.6) * 0.022) * s;
    rib.scale.set(rr, rr * 0.82, 0.14 * s);
  }
  // Sternum, collar bones, pelvis.
  mesh(loft(sc([{ y: 0.28, rx: 0.025, rz: 0.012 }, { y: 0.56, rx: 0.03, rz: 0.012 }], s), 4, { rot: Math.PI / 4 }), bone, r.torso, 0, 0, 0.13 * s);
  for (const sx of [1, -1]) {
    const c = mesh(boneGeo(0.26 * s, 0.018 * s), bone, r.torso, 0.02 * sx * s, 0.6 * s, 0.04 * s, 0, 0, (Math.PI / 2 - 0.15) * sx);
    c.castShadow = true;
  }
  mesh(loft(sc([{ y: -0.07, rx: 0.09, rz: 0.06 }, { y: 0.03, rx: 0.17, rz: 0.1 }, { y: 0.08, rx: 0.15, rz: 0.08, z: -0.02 }], s), 6), bone, r.torso);
  for (const leg of [r.legL, r.legR]) {
    mesh(boneGeo(0.42 * s, 0.026 * s), bone, leg);
    const knee = mesh(ico0, bone, leg, 0, -0.44 * s, 0.01 * s);
    knee.scale.setScalar(0.048 * s);
    mesh(boneGeo(0.38 * s, 0.022 * s), bone, leg, 0, -0.46 * s, 0);
    mesh(loft(sc([{ y: -0.04, rx: 0.05, rz: 0.1, z: 0.04 }, { y: 0.02, rx: 0.04, rz: 0.06, z: 0.01 }], s), 5), bone, leg, 0, -0.86 * s, 0.02 * s);
  }
  for (const [arm, fore] of [[r.armL, r.foreL], [r.armR, r.foreR]] as const) {
    mesh(boneGeo(0.3 * s, 0.022 * s), bone, arm);
    mesh(boneGeo(0.28 * s, 0.019 * s), bone, fore);
    const h = mesh(jitter(new THREE.IcosahedronGeometry(1, 0), 0.2, 11), bone, fore, 0, -0.31 * s, 0.01 * s);
    h.scale.set(0.045 * s, 0.06 * s, 0.035 * s);
  }
}

/** A tattered strip of cloth hanging at the hips. */
function loincloth(mat: THREE.Material, parent: THREE.Object3D, s = 1): void {
  const m = mat.clone() as THREE.MeshStandardMaterial;
  m.side = THREE.DoubleSide;
  for (const [z, rot] of [[0.1, -0.12], [-0.1, 0.12]] as const) {
    const g = jitter(loft([{ y: -0.42, rx: 0.13, rz: 0.02 }, { y: -0.2, rx: 0.14, rz: 0.02 }, { y: 0.02, rx: 0.15, rz: 0.02 }], 4, { rot: Math.PI / 4 }), 0.03, 5, 0.04);
    const l = mesh(g, m, parent, 0, 0, z * s, rot);
    l.scale.setScalar(s);
  }
}

// ---------- skeleton warrior ----------
export function buildSkeleton(variant: number): Rig {
  const root = new THREE.Group();
  const r = skeletonRig(root, 0.88);
  boneBody(r);
  skull(r.head, 0xff3a1a);
  loincloth(std(0x3a2a20, 1), r.torso);
  // Rusty pauldron and a belt.
  const p = mesh(dome7, rust, r.torso, 0.3, 0.56, 0, 0, 0, -0.35);
  p.scale.set(0.15, 0.12, 0.17);
  mesh(loft([{ y: 0.0, rx: 0.18, rz: 0.11 }, { y: 0.05, rx: 0.18, rz: 0.11 }], 7), std(0x2a2018, 0.9), r.torso);
  // A chipped, notched blade.
  const sword = group(r.foreR, 0, -0.31, 0);
  sword.rotation.x = Math.PI / 2;
  mesh(jitter(loft([{ y: 0.1, rx: 0.045, rz: 0.012 }, { y: 0.45, rx: 0.05, rz: 0.012 }, { y: 0.78, rx: 0.04, rz: 0.01 }, { y: 0.86, r: 0 }], 4), 0.012, variant + 2, 0.02), rust, sword);
  mesh(loft([{ y: 0.07, rx: 0.11, rz: 0.03 }, { y: 0.1, rx: 0.09, rz: 0.025 }], 5), ironDark, sword);
  mesh(limbGeo([0.02, 0.022], 0.16, 5), std(0x3a2818, 0.9), sword, 0, 0.08, 0);
  if (variant % 2 === 0) {
    // Round shield: planks, iron rim, boss.
    const sh = group(r.foreL, 0.07, -0.2, 0.05);
    sh.rotation.z = Math.PI / 2;
    mesh(loft([{ y: -0.025, r: 0.27 }, { y: 0.025, r: 0.27 }], 8, { rot: Math.PI / 8 }), std(0x5a3e26, 0.9), sh);
    mesh(loft([{ y: -0.03, r: 0.285 }, { y: 0.0, r: 0.285 }], 8, { rot: Math.PI / 8 }), ironDark, sh);
    const boss = mesh(dome6, ironDark, sh, 0, 0.025, 0);
    boss.scale.set(0.08, 0.06, 0.08);
  }
  const rig: Rig = { ...r, mats: [], shadow: contactShadow(root, 0.9), height: 1.7, extra: { weapon: sword } };
  rig.mats = ownMaterials(root);
  return rig;
}

// ---------- cultist caster ----------
export function buildCultist(): Rig {
  const root = new THREE.Group();
  const robe = std(0x4a141a, 0.95);
  const robeDark = std(0x1c0a0e, 0.95);
  const trim = std(0xb08432, 0.5, 0.4);
  const flesh = std(0x8a9a80, 0.8);
  const r = skeletonRig(root, 0.2);
  // Skirt of the robe, with uneven folds.
  mesh(jitter(loft([
    { y: -0.18, rx: 0.44, rz: 0.4 },
    { y: 0.15, rx: 0.36, rz: 0.32 },
    { y: 0.62, rx: 0.26, rz: 0.21 },
  ], 9), 0.03, 21, 0.0), robe, r.body);
  mesh(loft([{ y: -0.19, rx: 0.445, rz: 0.405 }, { y: -0.12, rx: 0.42, rz: 0.38 }], 9), trim, r.body);
  r.torso.position.y = 0.75;
  // Upper robe and a rope belt.
  mesh(loft([
    { y: -0.22, rx: 0.26, rz: 0.21 },
    { y: 0.2, rx: 0.25, rz: 0.18 },
    { y: 0.44, rx: 0.29, rz: 0.19 },
    { y: 0.56, rx: 0.15, rz: 0.12 },
  ], 8, { rot: Math.PI / 8 }), robe, r.torso);
  mesh(loft([{ y: -0.12, rx: 0.27, rz: 0.22 }, { y: -0.07, rx: 0.27, rz: 0.22 }], 8, { rot: Math.PI / 8 }), trim, r.torso);
  // Mantle across the shoulders.
  mesh(loft([{ y: 0.3, rx: 0.32, rz: 0.23 }, { y: 0.46, rx: 0.31, rz: 0.22 }, { y: 0.6, rx: 0.16, rz: 0.13 }], 8, { rot: Math.PI / 8 }), robeDark, r.torso);
  // Hood, pointed and hanging back, with a void where the face should be.
  r.head.position.y = 0.66;
  mesh(loft([
    { y: -0.06, rx: 0.17, rz: 0.16, z: -0.01 },
    { y: 0.08, rx: 0.19, rz: 0.19, z: -0.02 },
    { y: 0.2, rx: 0.16, rz: 0.17, z: -0.05 },
    { y: 0.27, rx: 0.09, rz: 0.1, z: -0.12 },
    { y: 0.26, rx: 0.03, rz: 0.03, z: -0.24 },
    { y: 0.2, r: 0, z: -0.3 },
  ], 7), robeDark, r.head);
  const voidFace = mesh(loft([{ y: -0.04, rx: 0.1, rz: 0.03 }, { y: 0.08, rx: 0.12, rz: 0.035 }, { y: 0.16, rx: 0.08, rz: 0.03 }], 6), new THREE.MeshBasicMaterial({ color: 0x000000 }), r.head, 0, 0, 0.15);
  voidFace.castShadow = false;
  const eye = glowMat(0xff8a2a, 6);
  for (const sx of [1, -1]) {
    const e = mesh(ico0, eye, r.head, 0.045 * sx, 0.05, 0.18);
    e.scale.set(0.024, 0.016, 0.01);
  }
  r.armL.position.set(0.27, 0.52, 0);
  r.armR.position.set(-0.27, 0.52, 0);
  for (const [arm, fore] of [[r.armL, r.foreL], [r.armR, r.foreR]] as const) {
    mesh(limbGeo([0.085, 0.095, 0.11], 0.32, 6), robe, arm);
    fore.position.y = -0.3;
    mesh(limbGeo([0.1, 0.12, 0.15], 0.28, 6), robe, fore);
    mesh(loft([{ y: -0.29, r: 0.152 }, { y: -0.25, r: 0.142 }], 6), trim, fore);
    fist(flesh, fore, -0.32, 0.85);
  }
  // The fire it channels, held between the hands.
  const orb = mesh(ico1, glowMat(0xff7a2a, 4), r.torso, 0, 0.2, 0.42);
  orb.scale.setScalar(0.09);
  const rig: Rig = { ...r, mats: [], shadow: contactShadow(root, 0.9), height: 1.8, extra: { orb } };
  rig.mats = ownMaterials(root);
  return rig;
}

// ---------- ghoul / imp ----------
export function buildGhoul(imp = false): Rig {
  const root = new THREE.Group();
  const flesh = std(imp ? 0x9a2a1a : 0x76826a, 0.8);
  const fleshDark = std(imp ? 0x521410 : 0x48523f, 0.85);
  const claw = std(0x1e1a16, 0.6);
  const rag = std(0x2e2420, 1);
  const r = skeletonRig(root, 0.62);
  r.torso.rotation.x = 0.75;
  // Lumpy hunched torso with a ridge of bone spurs.
  mesh(jitter(loft([
    { y: -0.06, rx: 0.17, rz: 0.13 },
    { y: 0.14, rx: 0.2, rz: 0.15, z: 0.01 },
    { y: 0.34, rx: 0.27, rz: 0.2, z: 0.0 },
    { y: 0.5, rx: 0.25, rz: 0.19, z: -0.02 },
    { y: 0.62, rx: 0.12, rz: 0.1, z: 0.03 },
  ], 7), 0.02, imp ? 4 : 9), flesh, r.torso);
  mesh(loft([{ y: -0.08, rx: 0.19, rz: 0.15 }, { y: 0.06, rx: 0.2, rz: 0.16 }], 7), rag, r.torso);
  for (let k = 0; k < 4; k++) {
    const sp = mesh(spike4, imp ? claw : std(0xcfc2a0, 0.8), r.torso, 0, 0.2 + k * 0.11, -0.17 - Math.sin(k * 0.9) * 0.04, -0.5);
    sp.scale.set(0.03, 0.1 + (k % 2) * 0.04, 0.03);
  }
  // Long head with an open jaw full of teeth.
  r.head.position.set(0, 0.6, 0.08);
  r.head.rotation.x = -0.6;
  mesh(loft([
    { y: -0.04, rx: 0.08, rz: 0.07, z: 0.1 },
    { y: 0.02, rx: 0.12, rz: 0.12, z: 0.06 },
    { y: 0.1, rx: 0.14, rz: 0.15, z: 0.02 },
    { y: 0.18, rx: 0.1, rz: 0.11 },
    { y: 0.22, r: 0, z: -0.02 },
  ], 7), flesh, r.head);
  mesh(loft([{ y: -0.11, rx: 0.06, rz: 0.05, z: 0.13 }, { y: -0.05, rx: 0.1, rz: 0.08, z: 0.08 }, { y: -0.01, rx: 0.1, rz: 0.07, z: 0.05 }], 6), fleshDark, r.head);
  const toothMat = std(0xe0d6b8, 0.6);
  for (let k = -2; k <= 2; k++) {
    const t = mesh(spike4, toothMat, r.head, k * 0.03, -0.045, 0.17 - Math.abs(k) * 0.02, Math.PI);
    t.scale.set(0.012, 0.035, 0.012);
  }
  const eye = glowMat(imp ? 0xffd23a : 0xe8ff5a, 6);
  for (const sx of [1, -1]) {
    const e = mesh(ico0, eye, r.head, 0.06 * sx, 0.08, 0.17);
    e.scale.set(0.026, 0.018, 0.015);
  }
  if (imp) {
    for (const sx of [1, -1]) {
      const h = mesh(taperTube(curve([[0, 0, 0], [0.04 * sx, 0.1, -0.03], [0.1 * sx, 0.17, -0.1], [0.12 * sx, 0.18, -0.18]]), 5, 0.035, 0.004, 4), claw, r.head, 0.07 * sx, 0.14, 0.02);
      h.castShadow = true;
    }
    // Small bat wings on the back.
    const wingMat = std(0x3a0c0a, 0.8);
    wingMat.side = THREE.DoubleSide;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0.35, 0.3);
    shape.lineTo(0.55, 0.15);
    shape.lineTo(0.42, 0.0);
    shape.lineTo(0.5, -0.15);
    shape.lineTo(0.3, -0.12);
    shape.lineTo(0.22, -0.25);
    shape.lineTo(0, 0);
    const wg = new THREE.ShapeGeometry(shape);
    for (const sx of [1, -1]) {
      const w = mesh(wg, wingMat, r.torso, 0.1 * sx, 0.45, -0.15, 0.3, sx > 0 ? -0.6 : Math.PI + 0.6, 0);
      w.scale.setScalar(1.1);
    }
  } else {
    for (const sx of [1, -1]) {
      const ear = mesh(spike4, fleshDark, r.head, 0.12 * sx, 0.12, -0.02, -0.3, 0, -1.1 * sx);
      ear.scale.set(0.03, 0.1, 0.015);
    }
  }
  // Long arms ending in big claws.
  r.armL.position.set(0.27, 0.5, 0);
  r.armR.position.set(-0.27, 0.5, 0);
  for (const [arm, fore] of [[r.armL, r.foreL], [r.armR, r.foreR]] as const) {
    mesh(limbGeo([0.075, 0.08, 0.052], 0.4, 6), flesh, arm);
    fore.position.y = -0.4;
    mesh(limbGeo([0.052, 0.062, 0.05], 0.36, 6), flesh, fore);
    const hand = mesh(jitter(new THREE.IcosahedronGeometry(1, 0), 0.15, 17), fleshDark, fore, 0, -0.4, 0.01);
    hand.scale.set(0.07, 0.06, 0.08);
    for (let k = -1; k <= 1; k++) {
      const c = mesh(spike4, claw, fore, k * 0.04, -0.43, 0.04, Math.PI - 0.5);
      c.scale.set(0.016, 0.13, 0.016);
    }
  }
  // Digitigrade legs.
  for (const leg of [r.legL, r.legR]) {
    const th = mesh(limbGeo([0.09, 0.08, 0.05], 0.36, 6), fleshDark, leg, 0, 0.02, 0, -0.6);
    th.castShadow = true;
    const sh = mesh(limbGeo([0.05, 0.045, 0.035], 0.34, 5), fleshDark, leg, 0, -0.27, 0.19, 0.5);
    sh.castShadow = true;
    mesh(loft([{ y: -0.03, rx: 0.05, rz: 0.09, z: 0.04 }, { y: 0.02, rx: 0.04, rz: 0.05 }], 5), claw, leg, 0, -0.58, 0.1);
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
  r.armL.position.set(0.32 * s, 0.56 * s, 0);
  r.armR.position.set(-0.32 * s, 0.56 * s, 0);
  r.foreL.position.y = -0.3 * s;
  r.foreR.position.y = -0.3 * s;
  r.legL.position.x = 0.13 * s;
  r.legR.position.x = -0.13 * s;
  boneBody(r, s);
  const armor = std(0x33333c, 0.55, 0.45);
  const armorEdge = std(0x7a6438, 0.5, 0.4);
  const cloth = std(0x2a1a22, 1);
  // Breastplate over the ribs, banded faulds below.
  mesh(loft(sc([
    { y: 0.24, rx: 0.24, rz: 0.17 },
    { y: 0.48, rx: 0.31, rz: 0.22, z: 0.02 },
    { y: 0.68, rx: 0.33, rz: 0.22, z: 0.01 },
    { y: 0.78, rx: 0.2, rz: 0.14 },
  ], s), 8, { rot: Math.PI / 8 }), armor, r.torso);
  mesh(loft(sc([{ y: 0.22, rx: 0.25, rz: 0.18 }, { y: 0.27, rx: 0.25, rz: 0.18 }], s), 8, { rot: Math.PI / 8 }), armorEdge, r.torso);
  for (let k = 0; k < 2; k++) {
    mesh(loft(sc([{ y: -0.12 - k * 0.12, rx: 0.25 + k * 0.02, rz: 0.19 + k * 0.02 }, { y: 0.02 - k * 0.12, rx: 0.2 + k * 0.02, rz: 0.15 + k * 0.02 }], s), 8, { rot: Math.PI / 8 }), armor, r.torso);
  }
  loincloth(cloth, r.torso, s * 1.1);
  // Pauldrons with spikes.
  for (const sx of [1, -1]) {
    const p = mesh(dome7, armor, r.torso, 0.42 * sx * s, 0.74 * s, 0, 0, 0, -0.35 * sx);
    p.scale.set(0.26 * s, 0.2 * s, 0.28 * s);
    const rim = mesh(dome7, armorEdge, r.torso, 0.45 * sx * s, 0.66 * s, 0, 0, 0, -0.5 * sx);
    rim.scale.set(0.24 * s, 0.1 * s, 0.26 * s);
    for (const dz of [-0.08, 0.08]) {
      const sp = mesh(spike5, armorEdge, r.torso, 0.5 * sx * s, 0.86 * s, dz * s, 0, 0, -0.55 * sx);
      sp.scale.set(0.045 * s, 0.22 * s, 0.045 * s);
    }
  }
  // Skull under a bucket helm with an eye slit and curling horns.
  skull(r.head, 0x5ab8ff, s);
  mesh(loft(sc([
    { y: 0.0, rx: 0.15, rz: 0.16, z: 0.01 },
    { y: 0.2, rx: 0.16, rz: 0.17, z: 0.0 },
    { y: 0.28, rx: 0.12, rz: 0.13 },
    { y: 0.31, rx: 0.0, rz: 0.0 },
  ], s), 8, { rot: Math.PI / 8 }), armor, r.head, 0, 0.02 * s, 0);
  const slit = mesh(chamferBox(0.2, 0.035, 0.04, 0.008), socket, r.head, 0, 0.1 * s, 0.16 * s);
  slit.scale.setScalar(s);
  const glow = glowMat(0x5ab8ff, 6);
  for (const sx of [1, -1]) {
    const e = mesh(ico0, glow, r.head, 0.05 * sx * s, 0.1 * s, 0.19 * s);
    e.scale.setScalar(0.02 * s);
    const h = mesh(taperTube(curve([[0, 0, 0], [0.12 * sx, 0.06, 0], [0.22 * sx, 0.2, -0.04], [0.22 * sx, 0.36, -0.1]]), 6, 0.06, 0.006, 5), bone, r.head, 0.16 * sx * s, 0.2 * s, 0);
    h.scale.setScalar(s);
  }
  // Great axe held in both hands.
  const axe = group(r.foreR, 0, -0.3 * s, 0);
  axe.rotation.x = Math.PI / 2;
  mesh(limbGeo([0.035, 0.04, 0.035], 1.6, 6), std(0x3a2818, 0.9), axe, 0, 1.3, 0);
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.14);
  bladeShape.lineTo(0.18, -0.24);
  bladeShape.quadraticCurveTo(0.42, 0, 0.18, 0.26);
  bladeShape.lineTo(0, 0.16);
  bladeShape.lineTo(0, -0.14);
  const head = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.02, bevelSegments: 1, curveSegments: 4 });
  head.deleteAttribute('uv');
  head.computeVertexNormals();
  mesh(head, ironDark, axe, 0.03, 1.1, -0.015);
  const back = mesh(spike4, ironDark, axe, -0.03, 1.1, 0, 0, 0, Math.PI / 2);
  back.scale.set(0.05, 0.16, 0.03);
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

/** Shared bits the level uses for props. */
export const PARTS = { boneGeo, rockGeo, dome7, ico0 };
