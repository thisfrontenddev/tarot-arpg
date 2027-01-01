// Loads the 0x72 sheet (CC0) and builds the two GPU textures every lit surface uses:
// the colour atlas and a normal map derived from it, so bricks and tiles catch torchlight.
import * as THREE from 'three';

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const SHEET_SIZE = 512;
export const frames = new Map<string, Frame>();
export let sheetImage: HTMLImageElement;
export let sheetTex: THREE.Texture;
export let sheetNormal: THREE.Texture;

export function frame(name: string): Frame {
  const f = frames.get(name);
  if (!f) throw new Error(`missing frame ${name}`);
  return f;
}

/** Frame names of an animation: `${base}_f0`, `_f1`, ... */
export function animFrames(base: string): string[] {
  const out: string[] = [];
  for (let i = 0; frames.has(`${base}_f${i}`); i++) out.push(`${base}_f${i}`);
  return out;
}

/** UV rect in the atlas, inset a hair so nearest sampling never bleeds into the neighbour tile. */
export function uvRect(f: Frame): [number, number, number, number] {
  const e = 0.02;
  const u0 = (f.x + e) / SHEET_SIZE;
  const u1 = (f.x + f.w - e) / SHEET_SIZE;
  const v1 = 1 - (f.y + e) / SHEET_SIZE;
  const v0 = 1 - (f.y + f.h - e) / SHEET_SIZE;
  return [u0, v0, u1, v1];
}

function pixelTexture(t: THREE.Texture, color: boolean): THREE.Texture {
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}

function buildNormalMap(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SHEET_SIZE;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const src = ctx.getImageData(0, 0, SHEET_SIZE, SHEET_SIZE);
  const d = src.data;
  const lum = new Float32Array(SHEET_SIZE * SHEET_SIZE);
  for (let i = 0; i < lum.length; i++) {
    const a = d[i * 4 + 3] / 255;
    lum[i] = ((d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255) * a;
  }
  const out = ctx.createImageData(SHEET_SIZE, SHEET_SIZE);
  const o = out.data;
  const L = (x: number, y: number) =>
    lum[Math.min(SHEET_SIZE - 1, Math.max(0, y)) * SHEET_SIZE + Math.min(SHEET_SIZE - 1, Math.max(0, x))];
  const strength = 2.4;
  for (let y = 0; y < SHEET_SIZE; y++) {
    for (let x = 0; x < SHEET_SIZE; x++) {
      const dx =
        L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1) - (L(x - 1, y - 1) + 2 * L(x - 1, y) + L(x - 1, y + 1));
      const dy =
        L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1) - (L(x - 1, y - 1) + 2 * L(x, y - 1) + L(x + 1, y - 1));
      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * SHEET_SIZE + x) * 4;
      o[i] = (nx * 0.5 + 0.5) * 255;
      o[i + 1] = (ny * 0.5 + 0.5) * 255;
      o[i + 2] = (nz * 0.5 + 0.5) * 255;
      o[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

export async function loadAssets(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const [img, list] = await Promise.all([
    new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = `${base}assets/0x72/sheet.png`;
    }),
    fetch(`${base}assets/0x72/tile_list.txt`).then((r) => r.text()),
  ]);
  for (const line of list.split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p.length < 5) continue;
    frames.set(p[0], { x: +p[1], y: +p[2], w: +p[3], h: +p[4] });
  }
  sheetImage = img;
  sheetTex = pixelTexture(new THREE.Texture(img), true);
  sheetNormal = pixelTexture(new THREE.CanvasTexture(buildNormalMap(img)), false);
}
