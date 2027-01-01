import Phaser from 'phaser';
import { BONE, GOLD, INK } from '../data/cards';

/** Generates all placeholder textures from shapes, then goes to the title. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const g = this.add.graphics();
    const make = (key: string, w: number, h: number, draw: (cx: number, cy: number) => void) => {
      g.clear();
      draw(w / 2, h / 2);
      g.generateTexture(key, w, h);
    };

    make('player', 40, 40, (cx, cy) => {
      g.fillStyle(GOLD);
      g.fillTriangle(cx + 19, cy, cx + 8, cy - 7, cx + 8, cy + 7);
      g.fillStyle(BONE);
      g.lineStyle(3, INK);
      g.fillCircle(cx, cy, 13);
      g.strokeCircle(cx, cy, 13);
      g.fillStyle(0x6b8ff2);
      g.fillCircle(cx - 3, cy, 6);
    });
    make('decoy', 40, 40, (cx, cy) => {
      g.fillStyle(0xb9a6d9, 0.9);
      g.lineStyle(3, 0x4a3a6a);
      g.fillCircle(cx, cy, 13);
      g.strokeCircle(cx, cy, 13);
      g.fillStyle(0xf1e4c3);
      g.fillCircle(cx - 4, cy - 2, 2.5);
      g.fillCircle(cx + 4, cy - 2, 2.5);
    });
    make('e-husk', 34, 34, (cx, cy) => {
      g.fillStyle(0xb8322a);
      g.lineStyle(3, INK);
      g.fillCircle(cx, cy, 14);
      g.strokeCircle(cx, cy, 14);
      g.fillStyle(0xffd9a0);
      g.fillCircle(cx - 5, cy - 3, 2.6);
      g.fillCircle(cx + 5, cy - 3, 2.6);
      g.fillStyle(INK);
      g.fillRect(cx - 5, cy + 4, 10, 2.5);
    });
    make('e-archer', 34, 34, (cx, cy) => {
      g.fillStyle(0x3f67d4);
      g.lineStyle(3, INK);
      const pts = [{ x: cx, y: cy - 15 }, { x: cx + 14, y: cy }, { x: cx, y: cy + 15 }, { x: cx - 14, y: cy }];
      g.fillPoints(pts, true);
      g.strokePoints(pts, true);
      g.fillStyle(0xdff0ff);
      g.fillCircle(cx, cy, 4);
    });
    make('e-charger', 40, 40, (cx, cy) => {
      g.fillStyle(0xf0c890);
      g.fillTriangle(cx - 12, cy - 10, cx - 20, cy - 18, cx - 6, cy - 14);
      g.fillTriangle(cx + 12, cy - 10, cx + 20, cy - 18, cx + 6, cy - 14);
      g.fillStyle(0xd06a22);
      g.lineStyle(3, INK);
      g.fillRoundedRect(cx - 15, cy - 13, 30, 27, 8);
      g.strokeRoundedRect(cx - 15, cy - 13, 30, 27, 8);
      g.fillStyle(INK);
      g.fillCircle(cx - 5, cy - 2, 2.6);
      g.fillCircle(cx + 5, cy - 2, 2.6);
    });
    make('e-stalker', 34, 34, (cx, cy) => {
      g.fillStyle(0x7e52c4);
      g.lineStyle(3, INK);
      g.fillCircle(cx, cy, 13);
      g.strokeCircle(cx, cy, 13);
      g.fillStyle(0xe8ff8a);
      g.fillTriangle(cx - 8, cy - 4, cx - 2, cy - 2, cx - 7, cy + 1);
      g.fillTriangle(cx + 8, cy - 4, cx + 2, cy - 2, cx + 7, cy + 1);
    });
    make('e-boss', 124, 124, (cx, cy) => {
      g.lineStyle(6, 0x4f9a5a);
      g.strokeCircle(cx, cy, 58);
      g.fillStyle(0x2f5f8a);
      g.lineStyle(4, INK);
      g.fillCircle(cx, cy, 48);
      g.strokeCircle(cx, cy, 48);
      g.fillStyle(0x5fae6a);
      g.fillCircle(cx - 16, cy - 14, 14);
      g.fillCircle(cx - 6, cy - 22, 10);
      g.fillCircle(cx + 18, cy + 10, 16);
      g.fillCircle(cx + 8, cy + 24, 9);
      g.fillCircle(cx - 20, cy + 20, 7);
      g.lineStyle(3, GOLD);
      g.strokeEllipse(cx, cy, 116, 34);
      g.fillStyle(GOLD);
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        g.fillCircle(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58, 4);
      }
    });
    make('p-star', 22, 22, (cx, cy) => {
      g.fillStyle(GOLD);
      g.lineStyle(1.5, 0xfff6d0);
      const pts = Array.from({ length: 10 }, (_, i) => {
        const a = (Math.PI * i) / 5 - Math.PI / 2;
        const d = i % 2 ? 4 : 10;
        return { x: cx + d * Math.cos(a), y: cy + d * Math.sin(a) };
      });
      g.fillPoints(pts, true);
      g.strokePoints(pts, true);
    });
    make('b-bolt', 16, 16, (cx, cy) => {
      g.fillStyle(0x7fb0ff);
      g.fillCircle(cx, cy, 7);
      g.fillStyle(0xffffff);
      g.fillCircle(cx, cy, 3.5);
    });
    make('b-orb', 22, 22, (cx, cy) => {
      g.fillStyle(0xd04ad8);
      g.fillCircle(cx, cy, 10);
      g.fillStyle(0xffe0ff);
      g.fillCircle(cx, cy, 5);
    });
    make('spark', 8, 8, (cx, cy) => {
      g.fillStyle(0xffffff);
      g.fillCircle(cx, cy, 4);
    });
    g.destroy();
    this.scene.start('Title');
  }
}
