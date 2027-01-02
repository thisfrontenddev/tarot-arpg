// Every texture in this prototype is drawn in code on a canvas: the soft sprites used for
// flames, glows, rings and spells. Stone, wood and bodies are flat-coloured low-poly geometry.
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

export interface Tex {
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
