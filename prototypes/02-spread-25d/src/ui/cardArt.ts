/**
 * Pixel tarot cards (48 x 80) drawn once at boot: one per Major, plus The World,
 * The Fool, a card back and an empty slot.
 */
import Phaser from 'phaser';
import { CARDS, drawFoolSymbol, drawWorldSymbol, roman } from '../data/cards';

export const CARD_W = 48;
export const CARD_H = 80;

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

function symbolTexture(scene: Phaser.Scene, key: string, draw: (g: Phaser.GameObjects.Graphics, s: number) => void): CanvasImageSource {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.translateCanvas(18, 18);
  draw(g, 30);
  if (scene.textures.exists(key)) scene.textures.remove(key);
  g.generateTexture(key, 36, 36);
  g.destroy();
  return scene.textures.get(key).getSourceImage() as CanvasImageSource;
}

function face(scene: Phaser.Scene, key: string, o: { numeral: string; name: string; color: number; symbol?: CanvasImageSource; back?: boolean; empty?: boolean }): void {
  const cv = document.createElement('canvas');
  cv.width = CARD_W;
  cv.height = CARD_H;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const W = CARD_W;
  const H = CARD_H;
  // Body.
  ctx.fillStyle = '#0b090e';
  ctx.fillRect(1, 0, W - 2, H);
  ctx.fillRect(0, 1, W, H - 2);
  if (o.empty) {
    ctx.fillStyle = '#1a1420';
    ctx.fillRect(2, 2, W - 4, H - 4);
    ctx.strokeStyle = '#3a2c44';
    ctx.setLineDash([2, 2]);
    ctx.strokeRect(4.5, 4.5, W - 9, H - 9);
  } else {
    const grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, o.back ? '#2a1838' : '#2e2236');
    grd.addColorStop(1, o.back ? '#140c1c' : '#18111e');
    ctx.fillStyle = grd;
    ctx.fillRect(1, 1, W - 2, H - 2);
    ctx.fillStyle = '#f2b134';
    ctx.fillRect(2, 2, W - 4, 1);
    ctx.fillRect(2, H - 3, W - 4, 1);
    ctx.fillRect(2, 2, 1, H - 4);
    ctx.fillRect(W - 3, 2, 1, H - 4);
    ctx.fillStyle = hex(o.color);
    ctx.globalAlpha = 0.7;
    ctx.fillRect(5, 5, W - 10, 1);
    ctx.fillRect(5, H - 6, W - 10, 1);
    ctx.fillRect(5, 5, 1, H - 10);
    ctx.fillRect(W - 6, 5, 1, H - 10);
    ctx.globalAlpha = 1;
    if (o.back) {
      // Eye of the Reader on the back.
      ctx.fillStyle = '#f2b134';
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        ctx.fillRect(Math.round(W / 2 + Math.cos(ang) * 13), Math.round(H / 2 + Math.sin(ang) * 13), 1, 1);
      }
      ctx.fillStyle = '#9b7fd1';
      ctx.beginPath();
      ctx.ellipse(W / 2, H / 2, 9, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f1e4c3';
      ctx.fillRect(W / 2 - 2, H / 2 - 2, 4, 4);
      ctx.fillStyle = '#0b090e';
      ctx.fillRect(W / 2 - 1, H / 2 - 1, 2, 2);
    } else {
      // Glow behind the symbol.
      const rg = ctx.createRadialGradient(W / 2, 40, 0, W / 2, 40, 18);
      rg.addColorStop(0, hex(o.color) + '66');
      rg.addColorStop(1, hex(o.color) + '00');
      ctx.fillStyle = rg;
      ctx.fillRect(6, 20, W - 12, 40);
      if (o.symbol) ctx.drawImage(o.symbol, W / 2 - 18, 22);
      ctx.fillStyle = '#f2b134';
      ctx.font = '8px "Pixelify Sans", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(o.numeral, W / 2, 13);
      ctx.fillStyle = '#f1e4c3';
      ctx.font = '7px "Pixelify Sans", monospace';
      ctx.fillText(o.name, W / 2, H - 13, W - 12);
    }
  }
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, cv);
}

export function makeCardTextures(scene: Phaser.Scene): void {
  for (const c of CARDS) {
    const sym = symbolTexture(scene, `sym_${c.id}`, c.drawSymbol);
    const short = c.name.replace(/^The /, '').toUpperCase();
    face(scene, `card_${c.id}`, { numeral: roman(c.number), name: short, color: c.color, symbol: sym });
  }
  const w = symbolTexture(scene, 'sym_world', drawWorldSymbol);
  face(scene, 'card_world', { numeral: 'XXI', name: 'THE WORLD', color: 0x5fae6a, symbol: w });
  face(scene, 'card_world_big', { numeral: 'XXI', name: 'THE WORLD', color: 0x5fae6a, symbol: w });
  const f = symbolTexture(scene, 'sym_fool', drawFoolSymbol);
  face(scene, 'card_fool', { numeral: '0', name: 'THE FOOL', color: 0xf2b134, symbol: f });
  face(scene, 'card_back', { numeral: '', name: '', color: 0x9b7fd1, back: true });
  face(scene, 'card_empty', { numeral: '', name: '', color: 0x3a2c44, empty: true });
}
