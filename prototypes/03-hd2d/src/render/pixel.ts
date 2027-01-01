// Procedural pixel textures for light sources and effects (flames, glows, sparks, light shafts).
import * as THREE from 'three';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, pixel = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (pixel) {
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
  }
  return t;
}

export const FX: {
  flame: THREE.CanvasTexture[];
  sconce: THREE.CanvasTexture;
  glow: THREE.CanvasTexture;
  dot: THREE.CanvasTexture;
  shaft: THREE.CanvasTexture;
  blob: THREE.CanvasTexture;
  ring: THREE.CanvasTexture;
  star: THREE.CanvasTexture;
  bolt: THREE.CanvasTexture;
  lightning: THREE.CanvasTexture;
  slash: THREE.CanvasTexture;
  orb: THREE.CanvasTexture;
  strip: THREE.CanvasTexture;
} = {} as never;

export function makePixelTextures(): void {
  // Flames: 4 frames, 8x12, drawn bottom-up with a hot core.
  FX.flame = [];
  const shapes = [
    [1, 2, 3, 3, 4, 4, 4, 3, 3, 2, 2, 1],
    [1, 1, 2, 3, 3, 4, 4, 4, 3, 3, 2, 1],
    [0, 1, 2, 2, 3, 4, 4, 3, 3, 2, 2, 1],
    [1, 2, 2, 3, 4, 4, 3, 3, 3, 2, 1, 1],
  ];
  const sway = [0, 1, 0, -1];
  for (let f = 0; f < 4; f++) {
    const [c, g] = canvas(8, 12);
    for (let row = 0; row < 12; row++) {
      const half = shapes[f][row];
      if (!half) continue;
      const cx = 4 + (row < 5 ? sway[f] : 0);
      const top = 11 - row;
      for (let x = cx - half; x < cx + half; x++) {
        const edge = x === cx - half || x === cx + half - 1;
        const core = Math.abs(x + 0.5 - cx) < half * 0.45 && row > 4;
        g.fillStyle = core ? '#fff6c8' : edge ? '#d8461c' : '#ffa630';
        g.fillRect(x, top, 1, 1);
      }
    }
    FX.flame.push(tex(c));
  }

  // Iron sconce under the flame.
  {
    const [c, g] = canvas(8, 8);
    g.fillStyle = '#2a2024';
    g.fillRect(1, 0, 6, 2);
    g.fillRect(2, 2, 4, 1);
    g.fillRect(3, 3, 2, 5);
    g.fillStyle = '#5a4a44';
    g.fillRect(1, 0, 6, 1);
    FX.sconce = tex(c);
  }

  {
    const [c, g] = canvas(64, 64);
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.45)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    FX.glow = tex(c, false);
  }

  {
    const [c, g] = canvas(4, 4);
    g.fillStyle = '#fff';
    g.fillRect(1, 0, 2, 4);
    g.fillRect(0, 1, 4, 2);
    FX.dot = tex(c);
  }

  {
    const [c, g] = canvas(32, 128);
    const lg = g.createLinearGradient(0, 0, 0, 128);
    lg.addColorStop(0, 'rgba(255,255,255,0.0)');
    lg.addColorStop(0.15, 'rgba(255,255,255,0.9)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.fillRect(0, 0, 32, 128);
    // Soft sides.
    const img = g.getImageData(0, 0, 32, 128);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 32; x++) {
        const s = Math.sin((x / 31) * Math.PI);
        img.data[(y * 32 + x) * 4 + 3] *= s * s;
      }
    g.putImageData(img, 0, 0);
    FX.shaft = tex(c, false);
  }

  {
    const [c, g] = canvas(32, 32);
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(0,0,0,0.85)');
    r.addColorStop(0.6, 'rgba(0,0,0,0.5)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
    FX.blob = tex(c, false);
  }

  {
    const [c, g] = canvas(64, 64);
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(32, 32, 29, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 0.25;
    g.fillStyle = '#fff';
    g.fill();
    FX.ring = tex(c, false);
  }

  {
    const [c, g] = canvas(9, 9);
    g.fillStyle = '#fff';
    g.fillRect(4, 0, 1, 9);
    g.fillRect(0, 4, 9, 1);
    g.fillRect(3, 3, 3, 3);
    g.fillStyle = '#fff2a8';
    g.fillRect(2, 4, 5, 1);
    g.fillRect(4, 2, 1, 5);
    FX.star = tex(c);
  }

  {
    const [c, g] = canvas(6, 6);
    g.fillStyle = '#ff9cf0';
    g.fillRect(1, 1, 4, 4);
    g.fillStyle = '#fff';
    g.fillRect(2, 2, 2, 2);
    FX.bolt = tex(c);
  }

  {
    // Jagged lightning, drawn twice: a wide soft glow and a hard white core.
    const [c, g] = canvas(24, 160);
    const pts: [number, number][] = [];
    let x = 12;
    for (let y = 0; y <= 160; y += 10) {
      pts.push([x, y]);
      x = Math.max(4, Math.min(20, x + (Math.random() - 0.5) * 12));
    }
    const stroke = (w: number, col: string) => {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.lineJoin = 'miter';
      g.beginPath();
      pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.stroke();
    };
    stroke(7, 'rgba(150,180,255,0.35)');
    stroke(3, 'rgba(200,220,255,0.9)');
    stroke(1.2, '#ffffff');
    FX.lightning = tex(c, false);
  }

  {
    const [c, g] = canvas(8, 8);
    g.fillStyle = '#fff';
    g.fillRect(2, 0, 4, 8);
    g.fillRect(0, 2, 8, 4);
    g.fillRect(1, 1, 6, 6);
    FX.orb = tex(c);
  }

  {
    // Dash lane telegraph: bright edges, soft middle.
    const [c, g] = canvas(16, 64);
    const lg = g.createLinearGradient(0, 0, 16, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0.9)');
    lg.addColorStop(0.15, 'rgba(255,255,255,0.25)');
    lg.addColorStop(0.85, 'rgba(255,255,255,0.25)');
    lg.addColorStop(1, 'rgba(255,255,255,0.9)');
    g.fillStyle = lg;
    g.fillRect(0, 0, 16, 64);
    FX.strip = tex(c, false);
  }

  {
    // Crescent swing arc.
    const [c, g] = canvas(64, 64);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(32, 32, 30, -Math.PI * 0.55, Math.PI * 0.55);
    g.arc(26, 32, 24, Math.PI * 0.55, -Math.PI * 0.55, true);
    g.closePath();
    g.fill();
    FX.slash = tex(c, false);
  }
}
