// Enemy bodies for big crowds. Each kind is built once, its parts merged into one mesh per joint
// (about 10 draw calls instead of 40), then cloned. Bodies go back to a pool when an enemy is
// cleared, so a long run does not keep building models.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hdr } from './fx';
import { Rig, buildBrute, buildCultist, buildGhoul, buildSkeleton, initRig } from './models';

export type BodyKey = 'skeleton0' | 'skeleton1' | 'skeleton2' | 'skeleton3' | 'ghoul' | 'imp' | 'cultist' | 'brute' | 'elite';

export interface Body {
  key: BodyKey;
  rig: Rig;
  baseScale: number;
  baseHeight: number;
  hpBar: THREE.Group;
  hpFill: THREE.Sprite;
}

const JOINTS = ['body', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR'] as const;

const BUILD: Record<BodyKey, () => Rig> = {
  skeleton0: () => buildSkeleton(0),
  skeleton1: () => buildSkeleton(1),
  skeleton2: () => buildSkeleton(2),
  skeleton3: () => buildSkeleton(3),
  ghoul: () => buildGhoul(),
  imp: () => buildGhoul(true),
  cultist: buildCultist,
  brute: buildBrute,
  elite: buildBrute,
};
export const BODY_KEYS = Object.keys(BUILD) as BodyKey[];

/** Merges a rig's meshes per joint. Colours move into vertex colours. */
function bake(rig: Rig): void {
  rig.root.updateMatrixWorld(true);
  const keep = new Map<THREE.Object3D, string>([[rig.root, 'root'], [rig.shadow, 'shadow']]);
  for (const j of JOINTS) keep.set(rig[j], j);
  if (rig.extra.orb) keep.set(rig.extra.orb, 'orb');
  const lit = new Map<THREE.Object3D, THREE.BufferGeometry[]>();
  const glow = new Map<THREE.Object3D, THREE.BufferGeometry[]>();
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || keep.has(m)) return;
    let owner = m.parent!;
    while (!keep.has(owner)) owner = owner.parent!;
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const pos = src.getAttribute('position').clone();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', pos);
    g.applyMatrix4(new THREE.Matrix4().copy(owner.matrixWorld).invert().multiply(m.matrixWorld));
    const mat = m.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) mat.color.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const into = mat instanceof THREE.MeshBasicMaterial ? glow : lit;
    into.set(owner, [...(into.get(owner) ?? []), g]);
  });
  for (const o of keep.keys()) for (const ch of [...o.children]) if (!keep.has(ch)) ch.removeFromParent();
  const add = (owner: THREE.Object3D, list: THREE.BufferGeometry[], mat: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(mergeGeometries(list), mat);
    mesh.name = name;
    owner.add(mesh);
  };
  for (const [o, list] of lit) add(o, list, litMat, 'lit');
  for (const [o, list] of glow) add(o, list, glowMat, 'glow');
  for (const [o, name] of keep) o.name = name;
}

const litMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05, flatShading: true, side: THREE.DoubleSide });
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });

export class Crowd {
  private templates = new Map<BodyKey, Rig>();
  private free = new Map<BodyKey, Body[]>();

  constructor(private scene: THREE.Scene) {
    // Build every kind up front, so the first of each does not cause a hitch mid-fight.
    for (const k of BODY_KEYS) this.template(k);
  }

  private template(key: BodyKey): Rig {
    let t = this.templates.get(key);
    if (!t) {
      t = BUILD[key]();
      bake(t);
      this.templates.set(key, t);
    }
    return t;
  }

  take(key: BodyKey): Body {
    const body = this.free.get(key)?.pop() ?? this.make(key);
    const root = body.rig.root;
    root.visible = true;
    root.rotation.set(0, 0, 0);
    root.scale.setScalar(body.baseScale);
    body.rig.height = body.baseHeight;
    body.rig.shadow.visible = true;
    body.hpBar.visible = false;
    this.scene.add(root, body.hpBar);
    return body;
  }

  give(body: Body): void {
    body.rig.root.removeFromParent();
    body.hpBar.removeFromParent();
    const list = this.free.get(body.key);
    if (list) list.push(body);
    else this.free.set(body.key, [body]);
  }

  private make(key: BodyKey): Body {
    const t = this.template(key);
    const root = t.root.clone(true);
    const part = (n: string) => root.getObjectByName(n) as THREE.Group;
    const mat = litMat.clone();
    mat.userData.baseEmissive = new THREE.Color(0);
    root.traverse((o) => {
      if (o.name !== 'lit') return;
      (o as THREE.Mesh).material = mat;
      // Only the torso and head throw a moving shadow; elites throw a full one.
      o.castShadow = key === 'elite' || o.parent!.name === 'torso' || o.parent!.name === 'head';
    });
    const rig = {
      root,
      ...Object.fromEntries(JOINTS.map((j) => [j, part(j)])),
      mats: [mat],
      shadow: root.getObjectByName('shadow') as THREE.Mesh,
      height: t.height,
      extra: t.extra.orb ? { orb: root.getObjectByName('orb')! } : {},
    } as Rig;
    initRig(rig);
    // Health bar: two billboards.
    const hpBar = new THREE.Group();
    const bg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x000000, opacity: 0.7, transparent: true, depthTest: false }));
    bg.scale.set(1.0, 0.1, 1);
    const hpFill = new THREE.Sprite(new THREE.SpriteMaterial({ color: hdr(0xd8302a, 1.4), depthTest: false }));
    hpFill.center.set(0, 0.5);
    hpFill.position.x = -0.48;
    hpFill.scale.set(0.96, 0.06, 1);
    bg.renderOrder = hpFill.renderOrder = 10;
    hpBar.add(bg, hpFill);
    return { key, rig, baseScale: root.scale.x, baseHeight: t.height, hpBar, hpFill };
  }
}
