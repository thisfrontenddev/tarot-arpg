/**
 * 2.5D world renderer.
 *
 * Every wall cell is a block WALL_H px tall standing on its grid cell. Seen from the
 * 3/4 camera its top is drawn WALL_H px higher than its footprint, and its south face
 * (2 brick tiles) shows when the cell south of it is floor. Tops and faces are images
 * sorted by the block's ground line, the same key as entities (their feet), so the
 * Fool walks behind south walls and in front of north walls. Tops that hide the
 * player fade out. Everything uses Light2D with a normal map generated from the sheet.
 */
import Phaser from 'phaser';
import { Dungeon, TILE } from '../gen/dungeon';
import { RNG } from '../gen/rng';
import { SHEET } from '../assets';

export const WALL_H = 32;

export interface WorldLook {
  floorTint: number;
  wallTint: number;
  topTint: number;
  ambient: number;
  torchColor: number;
  /** 0..1, share of north faces that get a torch. */
  torchRate: number;
  /** Extra face decorations. */
  banners: string[];
}

export const DEFAULT_LOOK: WorldLook = {
  floorTint: 0xffffff,
  wallTint: 0xffffff,
  topTint: 0xffffff,
  ambient: 0x3a3346,
  torchColor: 0xff9a40,
  torchRate: 0.22,
  banners: ['wall_banner_red', 'wall_banner_blue'],
};

/** Depth bands. Entities use DEPTH_SORT + feet y. */
export const DEPTH_FLOOR = 0;
export const DEPTH_FLOOR_DECO = 10;
export const DEPTH_SORT = 1000;
export const DEPTH_FX_TOP = 200000;
export const DEPTH_FG = 300000;

interface Torch {
  x: number;
  y: number;
  light: Phaser.GameObjects.Light;
  base: number;
  rad: number;
  phase: number;
}

export class World {
  readonly floor: Phaser.Tilemaps.TilemapLayer;
  /** Wall images indexed by cell row, for culling. */
  private rows: Phaser.GameObjects.Image[][] = [];
  /** Per cell: images that make up the block (top and faces). */
  private cellImgs = new Map<number, Phaser.GameObjects.Image[]>();
  private faded = new Set<Phaser.GameObjects.Image>();
  private torches: Torch[] = [];
  private t = 0;

  constructor(
    private scene: Phaser.Scene,
    readonly d: Dungeon,
    readonly look: WorldLook,
    rng: RNG,
  ) {
    scene.lights.enable().setAmbientColor(look.ambient);
    scene.cameras.main.setBackgroundColor(0x0b090e);
    this.floor = this.buildFloor(rng);
    this.buildWalls(rng);
  }

  /** Floor cell helpers that treat out-of-range as wall. */
  private isFloor(cx: number, cy: number): boolean {
    return this.d.isFloorCell(cx, cy);
  }

  private isWall(cx: number, cy: number): boolean {
    return !this.d.isFloorCell(cx, cy);
  }

  private buildFloor(rng: RNG): Phaser.Tilemaps.TilemapLayer {
    const { cols, rows } = this.d;
    const data: number[][] = [];
    // sheet.png is a 32 x 32 grid of 16 px tiles: index = (y/16) * 32 + x/16.
    const idx = (x: number, y: number) => (y / 16) * 32 + x / 16;
    const plain = idx(16, 64);
    const variants = [idx(32, 64), idx(48, 64), idx(16, 80), idx(32, 80), idx(48, 80), idx(16, 96), idx(32, 96)];
    for (let y = 0; y < rows; y++) {
      const row: number[] = [];
      for (let x = 0; x < cols; x++) {
        // Floor also under wall faces so gaps never show black.
        const show = this.isFloor(x, y) || this.isFloor(x, y + 1) || this.isFloor(x, y + 2);
        row.push(show ? (rng.chance(0.7) ? plain : rng.pick(variants)) : -1);
      }
      data.push(row);
    }
    const map = this.scene.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const ts = map.addTilesetImage(SHEET, SHEET, 16, 16, 0, 0)!;
    const layer = map.createLayer(0, ts, 0, 0)!;
    layer.setPipeline('Light2D').setDepth(DEPTH_FLOOR);
    layer.setTint(this.look.floorTint);
    return layer;
  }

  private img(x: number, y: number, frame: string, depth: number, tint: number, cy: number): Phaser.GameObjects.Image {
    const im = this.scene.add.image(x, y, SHEET, frame).setOrigin(0, 0).setDepth(depth).setPipeline('Light2D').setTint(tint);
    (this.rows[cy] ??= []).push(im);
    return im;
  }

  private buildWalls(rng: RNG): void {
    const { cols, rows } = this.d;
    // Distance (in cells) from any floor, so deep wall interiors are skipped.
    const near = (cx: number, cy: number) => {
      for (let dy = -3; dy <= 3; dy++) for (let dx = -1; dx <= 1; dx++) if (this.isFloor(cx + dx, cy + dy)) return true;
      return false;
    };
    let lastTorchX = -99;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!this.isWall(cx, cy) || !near(cx, cy)) continue;
        const x = cx * TILE;
        const groundY = (cy + 1) * TILE; // block's south edge: the sort key
        const depth = DEPTH_SORT + groundY;
        const imgs: Phaser.GameObjects.Image[] = [];

        // Top, drawn WALL_H higher than the footprint.
        const topY = cy * TILE - WALL_H;
        const faceBelow = this.isFloor(cx, cy + 1);
        const wallW = this.isWall(cx - 1, cy);
        const wallE = this.isWall(cx + 1, cy);
        const wallN = this.isWall(cx, cy - 1);
        // Roof slab, then stone rims on every exposed edge; the south edge above a face gets the pack's lip.
        imgs.push(this.img(x, topY, 'roof', depth, this.look.topTint, cy));
        if (faceBelow) imgs.push(this.img(x, topY, 'wall_top_mid', depth + 0.1, this.look.topTint, cy));
        if (!wallN) imgs.push(this.img(x, topY, 'rim_n', depth + 0.1, this.look.topTint, cy));
        if (!wallW) imgs.push(this.img(x, topY, 'rim_w', depth + 0.1, this.look.topTint, cy));
        if (!wallE) imgs.push(this.img(x, topY, 'rim_e', depth + 0.1, this.look.topTint, cy));
        if (!wallN && !wallW) imgs.push(this.img(x, topY, 'roof_nw', depth + 0.15, this.look.topTint, cy));
        if (!wallN && !wallE) imgs.push(this.img(x, topY, 'roof_ne', depth + 0.15, this.look.topTint, cy));

        // South face: 2 brick tiles from topY+16 to groundY.
        if (faceBelow) {
          const lower = !wallW ? 'wall_left' : !wallE ? 'wall_right' : 'wall_mid';
          const faceUpper = this.img(x, topY + TILE, lower, depth, this.look.wallTint, cy);
          const faceLower = this.img(x, topY + 2 * TILE, lower, depth, this.look.wallTint, cy);
          imgs.push(faceUpper, faceLower);
          const canDeco = wallW && wallE && !this.isFloor(cx - 1, cy) && !this.isFloor(cx + 1, cy);
          if (canDeco) {
            const r = rng.next();
            if (r < this.look.torchRate && cx - lastTorchX > 4) {
              lastTorchX = cx;
              this.addTorch(x + 8, topY + TILE + 2, depth + 0.2, cy);
            } else if (r < this.look.torchRate + 0.06 && this.look.banners.length) {
              imgs.push(this.img(x, topY + TILE, rng.pick(this.look.banners), depth + 0.1, this.look.wallTint, cy));
            } else if (r < this.look.torchRate + 0.1) {
              faceLower.setFrame(rng.pick(['wall_hole_1', 'wall_hole_2']));
            } else if (r < this.look.torchRate + 0.12) {
              faceUpper.setFrame('wall_goo');
              faceLower.setFrame('wall_goo_base');
            }
          }
          // Ambient occlusion on the floor at the foot of the face.
          this.scene.add.image(x, groundY, 'ao').setOrigin(0, 0).setDepth(DEPTH_FLOOR_DECO).setAlpha(0.9);
        }
        this.cellImgs.set(cy * cols + cx, imgs);
      }
    }
  }

  private addTorch(x: number, y: number, depth: number, cy: number): void {
    const s = this.scene.add.sprite(x, y, 'torch_0').setOrigin(0.5, 0).setDepth(depth).play({ key: 'torch', startFrame: Math.floor(Math.random() * 3) });
    (this.rows[cy] ??= []).push(s as unknown as Phaser.GameObjects.Image);
    const glow = this.scene.add.image(x, y + 3, 'glow').setDepth(depth + 0.05).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.55).setScale(0.6).setTint(this.look.torchColor);
    (this.rows[cy] ??= []).push(glow);
    const light = this.scene.lights.addLight(x, y + 14, 110, this.look.torchColor, 1.6);
    this.torches.push({ x, y, light, base: 1.6, rad: 110, phase: Math.random() * 10 });
  }

  /** Standing brazier on the floor: a light source that also sorts with entities. */
  addBrazier(x: number, y: number): void {
    const s = this.scene.add.sprite(x, y, 'brazier_0').setOrigin(0.5, 1).setDepth(DEPTH_SORT + y).play({ key: 'brazier', startFrame: Math.floor(Math.random() * 3) });
    const sh = this.scene.add.image(x, y, 'shadow').setDepth(DEPTH_SORT + y - 0.5);
    const glow = this.scene.add.image(x, y - 9, 'glow').setDepth(DEPTH_SORT + y + 0.1).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6).setScale(0.7).setTint(this.look.torchColor);
    const cy = Math.floor(y / TILE);
    (this.rows[cy] ??= []).push(s as unknown as Phaser.GameObjects.Image, sh, glow);
    const light = this.scene.lights.addLight(x, y - 10, 130, this.look.torchColor, 1.8);
    this.torches.push({ x, y, light, base: 1.8, rad: 130, phase: Math.random() * 10 });
  }

  /** Torch flicker, culling by row, fade of wall blocks hiding the given point. */
  update(dt: number, cam: Phaser.Cameras.Scene2D.Camera, focus?: { x: number; y: number }): void {
    this.t += dt;
    for (const tr of this.torches) {
      const f = Math.sin(this.t * 9 + tr.phase) * 0.12 + Math.sin(this.t * 23.7 + tr.phase * 3) * 0.08;
      tr.light.intensity = tr.base * (1 + f);
      tr.light.radius = tr.rad * (1 + f * 0.3);
    }
    const view = cam.worldView;
    const r0 = Math.floor(view.y / TILE) - 1;
    const r1 = Math.ceil((view.bottom + WALL_H) / TILE) + 1;
    for (let cy = 0; cy < this.rows.length; cy++) {
      const list = this.rows[cy];
      if (!list) continue;
      const vis = cy >= r0 && cy <= r1;
      if (list[0] && list[0].visible !== vis) for (const im of list) im.setVisible(vis);
    }
    for (const im of this.faded) im.setAlpha(1);
    this.faded.clear();
    if (!focus) return;
    // Blocks south of the focus whose top/face overlaps a 16 x 28 sprite box above the feet.
    const fx = Math.floor(focus.x / TILE);
    const fy = Math.floor(focus.y / TILE);
    for (let cy = fy; cy <= fy + 3; cy++) {
      for (let cx = fx - 1; cx <= fx + 1; cx++) {
        const imgs = this.cellImgs.get(cy * this.d.cols + cx);
        if (!imgs) continue;
        const groundY = (cy + 1) * TILE;
        if (groundY <= focus.y) continue;
        for (const im of imgs) {
          const overlapY = im.y < focus.y && im.y + im.displayHeight > focus.y - 28;
          const overlapX = im.x < focus.x + 7 && im.x + 16 > focus.x - 7;
          if (overlapX && overlapY) {
            im.setAlpha(0.4);
            this.faded.add(im);
          }
        }
      }
    }
  }

  torchPositions(): { x: number; y: number }[] {
    return this.torches.map((t) => ({ x: t.x, y: t.y }));
  }
}
