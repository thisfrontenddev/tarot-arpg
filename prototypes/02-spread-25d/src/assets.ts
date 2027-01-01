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

/** Custom tiles painted into the sheet's empty corner, so they share its batch and normal map. */
export const EXTRA_FRAMES: Record<string, [number, number]> = {
  roof: [384, 448],
  rim_n: [400, 448],
  rim_w: [416, 448],
  rim_e: [432, 448],
  roof_nw: [448, 448],
  roof_ne: [464, 448],
};

function paintExtras(scene: Phaser.Scene): void {
  const src = scene.textures.get(SHEET).getSourceImage() as HTMLImageElement;
  const cv = document.createElement('canvas');
  cv.width = src.width;
  cv.height = src.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  // The lip of wall_top_mid: rows 12..15 (inner dark line to outer light edge).
  const lip = ctx.getImageData(32, 12, 16, 4);
  const px = (row: number, col: number) => {
    const o = (row * 16 + col) * 4;
    return `rgba(${lip.data[o]},${lip.data[o + 1]},${lip.data[o + 2]},${lip.data[o + 3] / 255})`;
  };
  // Roof: near-black stone with a faint slab pattern.
  const [rx, ry] = EXTRA_FRAMES.roof;
  ctx.fillStyle = '#16131b';
  ctx.fillRect(rx, ry, 16, 16);
  ctx.fillStyle = '#1d1923';
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) if ((i * 7 + j * 13) % 11 === 0) ctx.fillRect(rx + i, ry + j, 1, 1);
  ctx.fillStyle = '#121016';
  ctx.fillRect(rx, ry + 7, 16, 1);
  ctx.fillRect(rx + 8, ry, 1, 7);
  ctx.fillRect(rx + 3, ry + 8, 1, 8);
  // Rims: the lip turned to face north / west / east. Outer edge = lip row 3.
  const [nx, ny] = EXTRA_FRAMES.rim_n;
  const [wx, wy] = EXTRA_FRAMES.rim_w;
  const [ex, ey] = EXTRA_FRAMES.rim_e;
  for (let k = 0; k < 4; k++) {
    for (let t = 0; t < 16; t++) {
      ctx.fillStyle = px(3 - k, t);
      ctx.fillRect(nx + t, ny + k, 1, 1);
      ctx.fillStyle = px(3 - k, (t + 5) % 16);
      ctx.fillRect(wx + k, wy + t, 1, 1);
      ctx.fillStyle = px(3 - k, (t + 11) % 16);
      ctx.fillRect(ex + 15 - k, ey + t, 1, 1);
    }
  }
  // Outer corners where a north rim meets a side rim.
  const [cwx, cwy] = EXTRA_FRAMES.roof_nw;
  const [cex, cey] = EXTRA_FRAMES.roof_ne;
  for (let a = 0; a < 4; a++)
    for (let b = 0; b < 4; b++) {
      ctx.fillStyle = a === 0 || b === 0 ? px(3, 0) : px(1, 0);
      ctx.fillRect(cwx + a, cwy + b, 1, 1);
      ctx.fillRect(cex + 15 - a, cey + b, 1, 1);
    }
  scene.textures.remove(SHEET);
  scene.textures.addCanvas(SHEET, cv);
}

export function buildAssets(scene: Phaser.Scene): void {
  if (!scene.textures.get(SHEET).has('roof')) paintExtras(scene);
  const tex = scene.textures.get(SHEET);
  for (const [name, [x, y]] of Object.entries(EXTRA_FRAMES)) if (!tex.has(name)) tex.add(name, 0, x, y, 16, 16);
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
  const img = tex.getSourceImage() as HTMLCanvasElement;
  const w = img.width;
  const h = img.height;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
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
