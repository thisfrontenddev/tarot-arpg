// Every texture in this prototype is drawn in code on a canvas: flagstones, bricks and their
// normal maps, plus the soft sprites used for flames, glows, rings and spells.
import * as THREE from 'three';
import { RNG } from '../gen/rng';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function colorTex(c: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function dataTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Sobel normal map from a grey height canvas (wraps at the edges, so tiles stay seamless). */
function normalFromHeight(h: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = h.width;
  const hh = h.height;
  const src = h.getContext('2d')!.getImageData(0, 0, w, hh).data;
  const [c, g] = canvas(w, hh);
  const out = g.createImageData(w, hh);
  const H = (x: number, y: number) => src[(((y + hh) % hh) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < hh; y++)
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x - 1, y) - H(x - 1, y + 1)) * strength;
      const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x, y - 1) - H(x + 1, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  g.putImageData(out, 0, 0);
  return c;
}

/** Adds per-pixel grain to both canvases (colour gets subtle, height gets more). */
function grain(col: CanvasRenderingContext2D, hgt: CanvasRenderingContext2D, w: number, h: number, rng: RNG, amt: number): void {
  const a = col.getImageData(0, 0, w, h);
  const b = hgt.getImageData(0, 0, w, h);
  for (let i = 0; i < a.data.length; i += 4) {
    const n = (rng.next() - 0.5) * amt;
    a.data[i] = Math.max(0, a.data[i] + n);
    a.data[i + 1] = Math.max(0, a.data[i + 1] + n);
    a.data[i + 2] = Math.max(0, a.data[i + 2] + n);
    b.data[i] = b.data[i + 1] = b.data[i + 2] = Math.max(0, Math.min(255, b.data[i] + n * 1.6));
  }
  col.putImageData(a, 0, 0);
  hgt.putImageData(b, 0, 0);
}

/** A bevelled stone: nested rects get brighter in the height map. */
function stone(col: CanvasRenderingContext2D, hgt: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tone: string, rng: RNG, gap: number): void {
  col.fillStyle = tone;
  col.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
  // Darker rim on the colour map sells the bevel under low light.
  col.strokeStyle = 'rgba(0,0,0,0.35)';
  col.lineWidth = 3;
  col.strokeRect(x + gap + 1.5, y + gap + 1.5, w - gap * 2 - 3, h - gap * 2 - 3);
  const steps = 6;
  for (let s = 0; s < steps; s++) {
    const v = 90 + (s / (steps - 1)) * 110 + rng.range(-8, 8);
    hgt.fillStyle = `rgb(${v},${v},${v})`;
    const ins = gap + s * 1.6;
    hgt.fillRect(x + ins, y + ins, w - ins * 2, h - ins * 2);
  }
  // Cracks and chips.
  const cracks = rng.int(0, 2);
  for (let k = 0; k < cracks; k++) {
    let cx = x + rng.range(0.2, 0.8) * w;
    let cy = y + rng.range(0.2, 0.8) * h;
    col.strokeStyle = 'rgba(8,6,6,0.7)';
    hgt.strokeStyle = 'rgb(40,40,40)';
    col.lineWidth = hgt.lineWidth = rng.range(1, 2.5);
    col.beginPath();
    hgt.beginPath();
    col.moveTo(cx, cy);
    hgt.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += rng.range(-0.18, 0.18) * w;
      cy += rng.range(-0.18, 0.18) * h;
      cx = Math.max(x + gap, Math.min(x + w - gap, cx));
      cy = Math.max(y + gap, Math.min(y + h - gap, cy));
      col.lineTo(cx, cy);
      hgt.lineTo(cx, cy);
    }
    col.stroke();
    hgt.stroke();
  }
  // Stains.
  for (let k = 0; k < 3; k++) {
    const r = rng.range(0.1, 0.35) * Math.min(w, h);
    const gx = x + rng.range(0.2, 0.8) * w;
    const gy = y + rng.range(0.2, 0.8) * h;
    const gr = col.createRadialGradient(gx, gy, 0, gx, gy, r);
    const dark = rng.chance(0.5);
    gr.addColorStop(0, dark ? 'rgba(0,0,0,0.22)' : 'rgba(255,240,220,0.06)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    col.fillStyle = gr;
    col.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
  }
}

function stoneTone(rng: RNG, base: [number, number, number], vary: number): string {
  const k = rng.range(-vary, vary);
  return `rgb(${base[0] + k + rng.range(-4, 4)},${base[1] + k + rng.range(-4, 4)},${base[2] + k + rng.range(-4, 4)})`;
}

export interface Tex {
  floor: THREE.Texture;
  floorN: THREE.Texture;
  wall: THREE.Texture;
  wallN: THREE.Texture;
  top: THREE.Texture;
  glow: THREE.Texture;
  dot: THREE.Texture;
  ring: THREE.Texture;
  blob: THREE.Texture;
  flame: THREE.Texture;
  lightning: THREE.Texture;
  star: THREE.Texture;
  rune: THREE.Texture;
  pentagram: THREE.Texture;
  arc: THREE.Texture;
  beam: THREE.Texture;
}

export const TEX = {} as Tex;

export function makeTextures(): void {
  const rng = new RNG(1234);

  // Floor: 8 m square of irregular flagstones on a 8x8 metre grid, 128 px per metre.
  {
    const S = 1024;
    const U = S / 8;
    const [c, g] = canvas(S, S);
    const [hc, hg] = canvas(S, S);
    g.fillStyle = '#0d0b0a';
    g.fillRect(0, 0, S, S);
    hg.fillStyle = '#202020';
    hg.fillRect(0, 0, S, S);
    const used = new Uint8Array(64);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        if (used[y * 8 + x]) continue;
        let w = rng.chance(0.45) && x < 7 && !used[y * 8 + x + 1] ? 2 : 1;
        const h = rng.chance(0.4) && y < 7 ? 2 : 1;
        if (h === 2 && w === 2 && used[(y + 1) * 8 + x + 1]) w = 1;
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) used[yy * 8 + xx] = 1;
        stone(g, hg, x * U, y * U, w * U, h * U, stoneTone(rng, [78, 72, 66], 14), rng, 5);
      }
    grain(g, hg, S, S, rng, 22);
    TEX.floor = colorTex(c, true);
    TEX.floorN = dataTex(normalFromHeight(hc, 3.2));
  }

  // Wall bricks: a 2 m x 2 m face, 6 courses, staggered.
  {
    const S = 512;
    const [c, g] = canvas(S, S);
    const [hc, hg] = canvas(S, S);
    g.fillStyle = '#0a0a0c';
    g.fillRect(0, 0, S, S);
    hg.fillStyle = '#181818';
    hg.fillRect(0, 0, S, S);
    const courses = 6;
    const ch = S / courses;
    for (let r = 0; r < courses; r++) {
      let x = r % 2 ? -rng.range(40, 90) : 0;
      while (x < S) {
        const w = rng.range(110, 180);
        const tone = stoneTone(rng, [62, 60, 66], 12);
        stone(g, hg, x, r * ch, w, ch, tone, rng, 4);
        // Wrap the brick that crosses the right edge onto the left, so faces tile.
        if (x + w > S) stone(g, hg, x - S, r * ch, w, ch, tone, rng, 4);
        x += w;
      }
    }
    // Damp at the base.
    const gr = g.createLinearGradient(0, S, 0, S * 0.6);
    gr.addColorStop(0, 'rgba(12,16,10,0.55)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    grain(g, hg, S, S, rng, 18);
    TEX.wall = colorTex(c, true);
    TEX.wallN = dataTex(normalFromHeight(hc, 3.6));
  }

  // Wall tops: rough dark rubble.
  {
    const S = 256;
    const [c, g] = canvas(S, S);
    const [, hg] = canvas(S, S);
    g.fillStyle = '#121013';
    g.fillRect(0, 0, S, S);
    for (let k = 0; k < 60; k++) {
      const v = rng.int(16, 34);
      g.fillStyle = `rgb(${v},${v - 2},${v + 2})`;
      g.beginPath();
      g.arc(rng.range(0, S), rng.range(0, S), rng.range(6, 22), 0, Math.PI * 2);
      g.fill();
    }
    grain(g, hg, S, S, rng, 14);
    TEX.top = colorTex(c, true);
  }

  // Soft round glow.
  {
    const [c, g] = canvas(128, 128);
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    TEX.glow = colorTex(c);
  }
  // Spark dot.
  {
    const [c, g] = canvas(32, 32);
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
    TEX.dot = colorTex(c);
  }
  // Telegraph ring: soft edge band plus a faint fill.
  {
    const [c, g] = canvas(256, 256);
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.10)');
    gr.addColorStop(0.82, 'rgba(255,255,255,0.18)');
    gr.addColorStop(0.9, 'rgba(255,255,255,1)');
    gr.addColorStop(0.96, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    TEX.ring = colorTex(c);
  }
  // Dark blob (contact shadow, scorch).
  {
    const [c, g] = canvas(128, 128);
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)');
    gr.addColorStop(0.6, 'rgba(0,0,0,0.4)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    TEX.blob = colorTex(c);
  }
  // Flame: a teardrop with a hot core, drawn white so the material colour tints it.
  {
    const [c, g] = canvas(128, 256);
    const gr = g.createRadialGradient(64, 190, 4, 64, 170, 110);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.75)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(64, 6);
    g.bezierCurveTo(100, 90, 124, 150, 112, 200);
    g.bezierCurveTo(100, 250, 28, 250, 16, 200);
    g.bezierCurveTo(4, 150, 28, 90, 64, 6);
    g.fill();
    TEX.flame = colorTex(c);
  }
  // Lightning bolt, vertical.
  {
    const [c, g] = canvas(128, 512);
    g.lineCap = 'round';
    const bolt = (w: number, a: number, seed: number) => {
      const r = new RNG(seed);
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.lineWidth = w;
      g.beginPath();
      let x = 64;
      g.moveTo(x, 0);
      for (let y = 24; y <= 512; y += 24) {
        x = Math.max(16, Math.min(112, x + r.range(-22, 22)));
        g.lineTo(x, y);
      }
      g.stroke();
    };
    g.filter = 'blur(6px)';
    bolt(18, 0.5, 7);
    g.filter = 'none';
    bolt(6, 1, 7);
    bolt(2, 0.8, 21);
    TEX.lightning = colorTex(c);
  }
  // Four-point star.
  {
    const [c, g] = canvas(128, 128);
    g.translate(64, 64);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 60);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
      const r = k % 2 ? 12 : 60;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
    TEX.star = colorTex(c);
  }
  // Altar rune circle.
  {
    const S = 512;
    const [c, g] = canvas(S, S);
    g.translate(S / 2, S / 2);
    g.strokeStyle = '#fff';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(0, 0, 240, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, 200, 0, Math.PI * 2);
    g.stroke();
    g.font = 'bold 30px serif';
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    const glyphs = 'XXIIVXLMIXVIIIXIVXXI';
    for (let k = 0; k < 20; k++) {
      g.save();
      g.rotate((k / 20) * Math.PI * 2);
      g.fillText(glyphs[k], 0, -210);
      g.restore();
    }
    g.lineWidth = 4;
    g.beginPath();
    for (let k = 0; k <= 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      g.lineTo(Math.cos(a) * 190, Math.sin(a) * 190);
    }
    g.stroke();
    g.beginPath();
    for (let k = 0; k <= 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      g.lineTo(Math.cos(a) * 190, Math.sin(a) * 190);
    }
    g.stroke();
    TEX.rune = colorTex(c);
  }
  // Pentagram for the Devil's chamber.
  {
    const S = 512;
    const [c, g] = canvas(S, S);
    g.translate(S / 2, S / 2);
    g.strokeStyle = '#fff';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(0, 0, 244, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 222, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 6;
    g.beginPath();
    for (let k = 0; k <= 5; k++) {
      const a = ((k * 2) / 5) * Math.PI * 2 + Math.PI / 2;
      g.lineTo(Math.cos(a) * 222, Math.sin(a) * 222);
    }
    g.stroke();
    TEX.pentagram = colorTex(c);
  }
  // Swing arc: bright at the leading edge (u = 1), fading behind; soft across the width.
  {
    const [c, g] = canvas(256, 64);
    const img = g.createImageData(256, 64);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 256; x++) {
        const u = x / 255;
        const v = y / 63;
        const across = Math.pow(Math.sin(v * Math.PI), 0.7) * (0.35 + 0.65 * v);
        const a = Math.pow(u, 1.6) * across;
        const i = (y * 256 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = Math.min(255, a * 255);
      }
    g.putImageData(img, 0, 0);
    TEX.arc = colorTex(c);
  }
  // Vertical light beam, soft on the sides and fading up.
  {
    const [c, g] = canvas(64, 256);
    const img = g.createImageData(64, 256);
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 64; x++) {
        const across = Math.pow(Math.sin((x / 63) * Math.PI), 2);
        const up = 1 - y / 255;
        const i = (y * 64 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = across * (1 - up) * 255;
      }
    g.putImageData(img, 0, 0);
    TEX.beam = colorTex(c);
  }
}
