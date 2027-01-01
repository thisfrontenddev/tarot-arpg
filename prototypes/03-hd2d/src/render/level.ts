// Turns a generated Dungeon into real 3D geometry: a tiled floor, tall brick walls with
// stone tops, torches on the walls, and a shader trick that dithers away walls hiding the Fool.
import * as THREE from 'three';
import { frame, sheetNormal, sheetTex } from '../assets';
import { Dungeon } from '../gen/dungeon';
import { RNG } from '../gen/rng';
import { QuadBuilder } from './geo';

export const WALL_H = 3;
export const LOW_H = 1;

export interface TorchSpot {
  x: number;
  y: number;
  z: number;
  phase: number;
}

export interface SeeThrough {
  center: THREE.Vector2; // player position in drawing-buffer pixels
  radius: number;
  depth: number; // player view-space depth
}

export interface Prop {
  kind: 'crate' | 'skull' | 'flask';
  x: number;
  z: number;
}

export class Level {
  readonly group = new THREE.Group();
  readonly props: Prop[] = [];
  readonly pillars = new Set<number>();
  heights!: Int8Array;
  readonly torches: TorchSpot[] = [];
  readonly braziers: { x: number; z: number }[] = [];
  readonly see: SeeThrough = { center: new THREE.Vector2(-9999, -9999), radius: 0, depth: 0 };
  readonly floorGeo: THREE.BufferGeometry;
  private floorQuad = new Map<number, number>();
  private wallUniforms: { uSee: { value: THREE.Vector3 }; uSeeDepth: { value: number } } = {
    uSee: { value: new THREE.Vector3(-9999, -9999, 0) },
    uSeeDepth: { value: 0 },
  };

  constructor(readonly d: Dungeon, seed: number) {
    const rng = new RNG(seed ^ 0x51ed);
    const { cols, rows } = d;
    const floor = (cx: number, cy: number) => d.isFloorCell(cx, cy);
    const wall = (cx: number, cy: number) => !floor(cx, cy);

    // Distance (in cells) from each wall cell to the nearest floor, so we only build what can be seen.
    const near = (cx: number, cy: number, r: number) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (floor(cx + dx, cy + dy)) return true;
      return false;
    };

    // ---------- pillars ----------
    // Lone pillars in open floor. They become wall cells, so collision and sight treat them as solid.
    {
      const sx = Math.floor(d.start.x / 16);
      const sy = Math.floor(d.start.y / 16);
      const ex = Math.floor(d.exit.x / 16);
      const ey = Math.floor(d.exit.y / 16);
      const open2 = (cx: number, cy: number) => {
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (!floor(cx + dx, cy + dy)) return false;
        return true;
      };
      const cand: number[] = [];
      for (let cy = 0; cy < rows; cy++)
        for (let cx = 0; cx < cols; cx++)
          if (open2(cx, cy) && Math.hypot(cx - sx, cy - sy) > 4 && Math.hypot(cx - ex, cy - ey) > 4) cand.push(cy * cols + cx);
      rng.shuffle(cand);
      for (const i of cand) {
        if (this.pillars.size >= 16) break;
        const cx = i % cols;
        const cy = (i / cols) | 0;
        if (!open2(cx, cy)) continue;
        let close = false;
        for (const j of this.pillars) if (Math.hypot((j % cols) - cx, ((j / cols) | 0) - cy) < 5) close = true;
        if (close) continue;
        this.pillars.add(i);
        (d.walk as Uint8Array)[i] = 0;
      }
    }

    // ---------- floor ----------
    const fb = new QuadBuilder();
    const floorNames = ['floor_1', 'floor_1', 'floor_1', 'floor_1', 'floor_2', 'floor_3', 'floor_4', 'floor_5', 'floor_6', 'floor_7', 'floor_8'];
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!floor(cx, cy)) continue;
        // Baked AO: corners next to walls are darker.
        const ao = (dx: number, dy: number) => {
          let n = 0;
          if (wall(cx + dx, cy)) n++;
          if (wall(cx, cy + dy)) n++;
          if (wall(cx + dx, cy + dy)) n++;
          return 1 - n * 0.16;
        };
        const q = fb.add(
          [cx, 0, cy],
          [cx + 1, 0, cy],
          [cx + 1, 0, cy + 1],
          [cx, 0, cy + 1],
          [0, 1, 0],
          frame(rng.pick(floorNames)),
          [ao(-1, -1), ao(1, -1), ao(1, 1), ao(-1, 1)],
          [1.0, 0.9, 0.82],
          rng.chance(0.5),
        );
        this.floorQuad.set(cy * cols + cx, q);
      }
    }
    this.floorGeo = fb.build();
    const floorMat = new THREE.MeshStandardMaterial({
      map: sheetTex,
      normalMap: sheetNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.0,
    });
    const floorMesh = new THREE.Mesh(this.floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);

    // ---------- walls ----------
    const wb = new QuadBuilder();
    const tb = new QuadBuilder();
    const H = WALL_H;
    const brick = frame('wall_mid');
    const holes = [frame('wall_hole_1'), frame('wall_hole_2')];
    const banners = [frame('wall_banner_red'), frame('wall_banner_blue')];
    const lip = frame('wall_top_mid');
    const lastTorchX = new Map<number, number>();
    const col = frame('column');
    const colPart = (k: number) => ({ x: col.x, y: col.y + (H - 1 - k) * 16, w: 16, h: 16 });

    // Cutaway: walls with floor just north of them stand between the camera and a room, so they
    // are built low. Back walls (floor to the south) stay tall.
    const heightOf = (cx: number, cy: number): number => {
      if (floor(cx, cy)) return 0;
      if (!near(cx, cy, 5)) return -1;
      if (this.pillars.has(cy * cols + cx)) return H;
      for (let k = 1; k <= 4; k++) if (floor(cx, cy - k)) return LOW_H;
      return H;
    };
    const heights = new Int8Array(cols * rows);
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) heights[cy * cols + cx] = heightOf(cx, cy);
    const hAt = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= cols || cy >= rows ? -1 : heights[cy * cols + cx]);
    this.heights = heights;

    const DIRS: [number, number, [number, number, number]][] = [
      [0, 1, [0, 0, 1]],
      [1, 0, [1, 0, 0]],
      [-1, 0, [-1, 0, 0]],
      [0, -1, [0, 0, -1]],
    ];
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const h = hAt(cx, cy);
        if (h <= 0) continue;
        const isPillar = this.pillars.has(cy * cols + cx);
        const southLower = hAt(cx, cy + 1) >= 0 && hAt(cx, cy + 1) < h;
        const far = near(cx, cy, 1) ? 1 : near(cx, cy, 3) ? 0.7 : 0.45;
        const edge = southLower && !isPillar;
        tb.add(
          [cx, h, cy],
          [cx + 1, h, cy],
          [cx + 1, h, cy + 1],
          [cx, h, cy + 1],
          [0, 1, 0],
          edge ? lip : brick,
          [far, far, far, far],
          edge ? (h === H ? [0.8, 0.74, 0.8] : [0.6, 0.55, 0.6]) : [0.3, 0.27, 0.32],
        );

        const bannerRow = h === H && rng.chance(0.06);
        for (const [dx, dy, n] of DIRS) {
          const nh = hAt(cx + dx, cy + dy);
          if (nh < 0 || nh >= h) continue;
          const side = dx !== 0;
          for (let k = nh; k < h; k++) {
            let f = isPillar ? colPart(k) : brick;
            if (!isPillar && !side && dy > 0 && k === 0 && rng.chance(0.08)) f = rng.pick(holes);
            if (!isPillar && !side && dy > 0 && k === 1 && bannerRow) f = rng.pick(banners);
            const lo = side ? 0.45 : 0.68;
            const s0 = lo + (1 - lo) * (k / H);
            const s1 = lo + (1 - lo) * ((k + 1) / H);
            const sh: [number, number, number, number] = [s1, s1, s0, s0];
            if (dy > 0) {
              const z = cy + 1;
              wb.add([cx, k + 1, z], [cx + 1, k + 1, z], [cx + 1, k, z], [cx, k, z], n, f, sh);
            } else if (dx > 0) {
              const x = cx + 1;
              wb.add([x, k + 1, cy], [x, k + 1, cy + 1], [x, k, cy + 1], [x, k, cy], n, f, sh);
            } else if (dx < 0) {
              const x = cx;
              wb.add([x, k + 1, cy + 1], [x, k + 1, cy], [x, k, cy], [x, k, cy + 1], n, f, sh);
            } else {
              const z = cy;
              wb.add([cx + 1, k + 1, z], [cx, k + 1, z], [cx, k, z], [cx + 1, k, z], n, f, sh);
            }
          }
        }

        // Torches on tall back walls, spaced along each row.
        if (h === H && !isPillar && !bannerRow && floor(cx, cy + 1)) {
          const last = lastTorchX.get(cy) ?? -99;
          if (cx - last > 5 && hAt(cx - 1, cy) === H && hAt(cx + 1, cy) === H && rng.chance(0.5)) {
            lastTorchX.set(cy, cx);
            this.torches.push({ x: cx + 0.5, y: 2.05, z: cy + 1 + 0.12, phase: rng.range(0, 10) });
          }
        }
      }
    }

    const wallMat = new THREE.MeshStandardMaterial({
      map: sheetTex,
      normalMap: sheetNormal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      vertexColors: true,
      roughness: 0.88,
      metalness: 0,
    });
    const topMat = wallMat.clone();
    for (const m of [wallMat, topMat]) this.addSeeThrough(m);
    const wallMesh = new THREE.Mesh(wb.build(), wallMat);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    const topMesh = new THREE.Mesh(tb.build(), topMat);
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    this.group.add(wallMesh, topMesh);

    // Braziers in the middle of open floor, away from walls.
    const spots: { x: number; z: number; d: number }[] = [];
    for (let cy = 2; cy < rows - 2; cy++)
      for (let cx = 2; cx < cols - 2; cx++) {
        if (!floor(cx, cy) || near2Wall(cx, cy)) continue;
        spots.push({ x: cx + 0.5, z: cy + 0.5, d: 0 });
      }
    function near2Wall(cx: number, cy: number) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (wall(cx + dx, cy + dy)) return true;
      return false;
    }
    // Clutter along the walls: crates, skulls, the odd flask.
    for (let cy = 1; cy < rows - 1; cy++)
      for (let cx = 1; cx < cols - 1; cx++) {
        if (!floor(cx, cy) || this.pillars.has(cy * cols + cx)) continue;
        const byWall = wall(cx, cy - 1) || wall(cx - 1, cy) || wall(cx + 1, cy);
        if (!byWall || !rng.chance(0.06)) continue;
        if (Math.hypot(cx * 16 - d.start.x, cy * 16 - d.start.y) < 48) continue;
        const kind = rng.chance(0.5) ? 'crate' : rng.chance(0.75) ? 'skull' : 'flask';
        this.props.push({ kind, x: cx + 0.5 + rng.range(-0.2, 0.2), z: cy + 0.45 + rng.range(-0.1, 0.2) });
      }
    rng.shuffle(spots);
    for (const s of spots) {
      if (this.braziers.length >= 16) break;
      if (this.braziers.some((b) => Math.hypot(b.x - s.x, b.z - s.z) < 8)) continue;
      if (this.torches.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < 4)) continue;
      this.braziers.push({ x: s.x, z: s.z });
    }
  }

  private addSeeThrough(m: THREE.MeshStandardMaterial): void {
    const u = this.wallUniforms;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSee = u.uSee;
      shader.uniforms.uSeeDepth = u.uSeeDepth;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'void main() {',
          `uniform vec3 uSee;
uniform float uSeeDepth;
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0)); int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  return (m[i] + 0.5) / 16.0;
}
void main() {`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
{
  float dist = length(gl_FragCoord.xy - uSee.xy);
  float inCircle = 1.0 - smoothstep(uSee.z * 0.55, uSee.z, dist);
  float inFront = step(vViewPosition.z, uSeeDepth - 0.6);
  float fade = inCircle * inFront * 0.82;
  if (fade > 0.0 && bayer4(floor(gl_FragCoord.xy / 2.0)) < fade) discard;
}`,
        );
    };
    m.customProgramCacheKey = () => 'wall-see-through';
  }

  setSeeThrough(px: number, py: number, radius: number, depth: number): void {
    this.wallUniforms.uSee.value.set(px, py, radius);
    this.wallUniforms.uSeeDepth.value = depth;
  }

  /** Remove one floor tile from the mesh (the Tower collapse). */
  dropFloor(cx: number, cy: number): void {
    const q = this.floorQuad.get(cy * this.d.cols + cx);
    if (q === undefined) return;
    const pos = this.floorGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < 4; i++) pos.setY(q * 4 + i, -200);
    pos.needsUpdate = true;
    this.floorQuad.delete(cy * this.d.cols + cx);
  }
}
