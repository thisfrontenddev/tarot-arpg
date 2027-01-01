/**
 * Loads the CC0 sheet, turns tile_list.txt into named frames and animations,
 * and builds a normal map from the sheet so bricks and sprites catch the light.
 */
import Phaser from 'phaser';

export const SHEET = 'sheet';

export function preloadAssets(scene: Phaser.Scene): void {
  scene.load.image(SHEET, 'assets/0x72/sheet.png');
  scene.load.text('tile_list', 'assets/0x72/tile_list.txt');
}

export function buildAssets(scene: Phaser.Scene): void {
  const tex = scene.textures.get(SHEET);
  const list = (scene.cache.text.get('tile_list') as string).split(/\r?\n/);
  const anims = new Map<string, { n: number; name: string }[]>();
  for (const line of list) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const [name, x, y, w, h] = [parts[0], ...parts.slice(1, 5).map(Number)] as [string, number, number, number, number];
    if (!tex.has(name)) tex.add(name, 0, x, y, w, h);
    const m = name.match(/^(.*)_f(\d+)$/);
    if (m) {
      const arr = anims.get(m[1]) ?? [];
      arr.push({ n: Number(m[2]), name });
      anims.set(m[1], arr);
    }
  }
  for (const [key, frames] of anims) {
    if (scene.anims.exists(key)) continue;
    frames.sort((a, b) => a.n - b.n);
    const rate = key.includes('run') ? 10 : key.includes('fountain') ? 6 : 7;
    scene.anims.create({ key, frames: frames.map((f) => ({ key: SHEET, frame: f.name })), frameRate: rate, repeat: -1 });
  }
  addNormalMap(scene);
}

/** Height from luminance (and alpha), Sobel to normals. Gives pixel art a bevelled, lit look. */
function addNormalMap(scene: Phaser.Scene): void {
  const tex = scene.textures.get(SHEET);
  if (tex.dataSource.length) return;
  const img = tex.getSourceImage() as HTMLImageElement;
  const w = img.width;
  const h = img.height;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const src = ctx.getImageData(0, 0, w, h).data;
  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = src[i * 4 + 3] / 255;
    const lum = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.59 + src[i * 4 + 2] * 0.11) / 255;
    height[i] = a * (0.35 + lum * 0.65);
  }
  const out = ctx.createImageData(w, h);
  const H = (x: number, y: number) => height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  const strength = 2.2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
      const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const o = (y * w + x) * 4;
      out.data[o] = (nx * 0.5 + 0.5) * 255;
      out.data[o + 1] = (ny * 0.5 + 0.5) * 255;
      out.data[o + 2] = (nz * 0.5 + 0.5) * 255;
      out.data[o + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  tex.setDataSource(cv);
}
