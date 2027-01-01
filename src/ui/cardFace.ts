import Phaser from 'phaser';
import { BONE, CardDef, GOLD, INK, roman, WORLD_SYMBOL } from '../data/cards';

export const SERIF = 'Georgia, "Times New Roman", serif';

/**
 * Draws a tarot card face: numeral at the top, symbol in the middle, name at the bottom.
 * Small cards (w < 80) skip the name.
 */
export function makeCardFace(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  card: CardDef | 'world' | null,
): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const r = Math.max(4, w * 0.07);
  c.add(g);
  if (!card) {
    g.fillStyle(0x24152a, 0.9);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, r);
    g.lineStyle(2, 0x5a3d60);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
    c.add(scene.add.text(0, 0, 'empty', { fontFamily: SERIF, fontSize: `${Math.round(w * 0.2)}px`, color: '#8a7090' }).setOrigin(0.5));
    return c;
  }
  const color = card === 'world' ? 0x4f9a5a : card.color;
  const num = card === 'world' ? 21 : card.number;
  const name = card === 'world' ? 'The World' : card.name;
  g.fillStyle(0x000000, 0.35);
  g.fillRoundedRect(-w / 2 + 4, -h / 2 + 5, w, h, r);
  g.fillStyle(BONE);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, r);
  g.lineStyle(Math.max(2, w * 0.02), INK);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
  const inset = Math.max(4, w * 0.05);
  g.lineStyle(Math.max(1.5, w * 0.018), color);
  g.strokeRoundedRect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2, r * 0.6);

  const big = w >= 80;
  c.add(
    scene.add
      .text(0, -h / 2 + h * (big ? 0.1 : 0.13), roman(num), { fontFamily: SERIF, fontSize: `${Math.round(w * (big ? 0.13 : 0.2))}px`, color: '#1d1418', fontStyle: 'bold' })
      .setOrigin(0.5),
  );
  const sym = scene.add.graphics();
  sym.y = big ? -h * 0.02 : h * 0.06;
  const size = w * (big ? 0.62 : 0.7);
  if (card === 'world') WORLD_SYMBOL(sym, size);
  else card.drawSymbol(sym, size);
  c.add(sym);
  if (big) {
    g.lineStyle(1.5, GOLD);
    g.lineBetween(-w * 0.3, h / 2 - h * 0.17, w * 0.3, h / 2 - h * 0.17);
    c.add(
      scene.add
        .text(0, h / 2 - h * 0.09, name, { fontFamily: SERIF, fontSize: `${Math.round(w * 0.1)}px`, color: '#1d1418', fontStyle: 'bold' })
        .setOrigin(0.5),
    );
  }
  return c;
}
