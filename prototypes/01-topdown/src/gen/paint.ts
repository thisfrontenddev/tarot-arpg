/**
 * Bakes a level into one canvas texture: wall fill, floor clipped to the smoothed
 * marching-squares outlines, mottling, theme props scattered by Poisson disk with
 * random rotation and scale, pools, and a rim light along the edges.
 */
import Phaser from 'phaser';
import type { PropKind, ThemeDef } from '../data/cards';
import { Level, poisson } from './levelgen';
import { RNG } from './rng';

export interface Circle {
  x: number;
  y: number;
  r: number;
}

const css = (c: number, a = 1) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

function shade(c: number, f: number): number {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))));
  return (ch((c >> 16) & 255) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255);
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rng: RNG, n = 9) {
  const pts: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const rr = r * rng.range(0.7, 1.15);
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  ctx.beginPath();
  for (let k = 0; k <= n; k++) {
    const p0 = pts[k % n];
    const p1 = pts[(k + 1) % n];
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    if (k === 0) ctx.moveTo(mx, my);
    else ctx.quadraticCurveTo(p0[0], p0[1], mx, my);
  }
  ctx.closePath();
  ctx.fill();
}

export function paintLevel(scene: Phaser.Scene, key: string, level: Level, theme: ThemeDef, rng: RNG, pools: Circle[]): void {
  const W = level.width;
  const H = level.height;
  const pal = theme.palette;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Walls.
  ctx.fillStyle = css(pal.wall);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = css(pal.wall2, 0.5);
  for (const p of poisson(rng, W, H, 90)) blob(ctx, p.x, p.y, rng.range(30, 80), rng);

  const path = new Path2D();
  for (const loop of level.contours) {
    path.moveTo(loop[0].x, loop[0].y);
    for (let i = 1; i < loop.length; i++) path.lineTo(loop[i].x, loop[i].y);
    path.closePath();
  }

  const nearStartOrExit = (x: number, y: number, r: number) =>
    Math.hypot(x - level.start.x, y - level.start.y) < r || Math.hypot(x - level.exit.x, y - level.exit.y) < r;

  // Floor.
  ctx.save();
  ctx.clip(path, 'evenodd');
  ctx.fillStyle = css(pal.floor);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = css(pal.floor2, 0.55);
  for (const p of poisson(rng, W, H, 70)) blob(ctx, p.x, p.y, rng.range(25, 75), rng);
  ctx.fillStyle = css(shade(pal.floor, -0.15), 0.35);
  for (const p of poisson(rng, W, H, 110)) blob(ctx, p.x, p.y, rng.range(20, 50), rng);

  for (const pool of pools) {
    ctx.fillStyle = css(shade(pal.floor, -0.45), 0.9);
    blob(ctx, pool.x, pool.y, pool.r * 1.08, rng, 11);
    ctx.fillStyle = css(0x2a4a48, 0.85);
    blob(ctx, pool.x, pool.y, pool.r, rng, 11);
    ctx.strokeStyle = css(0x9fd0c0, 0.25);
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.ellipse(pool.x + rng.range(-pool.r, pool.r) * 0.4, pool.y + rng.range(-pool.r, pool.r) * 0.4, pool.r * 0.3, pool.r * 0.14, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  for (const p of poisson(rng, W, H, theme.floorPropSpacing)) {
    if (level.sample(p.x, p.y) < 0.75 || nearStartOrExit(p.x, p.y, 70)) continue;
    if (pools.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < c.r)) continue;
    drawProp(ctx, rng.pick(theme.floorProps), p.x, p.y, rng.range(0.7, 1.3), rng.range(0, Math.PI * 2), rng, theme);
  }

  // Soft inner shadow along the walls.
  ctx.strokeStyle = css(0x000000, 0.22);
  ctx.lineWidth = 34;
  ctx.stroke(path);
  ctx.lineWidth = 14;
  ctx.strokeStyle = css(0x000000, 0.25);
  ctx.stroke(path);
  ctx.restore();

  // Rim light.
  ctx.strokeStyle = css(shade(pal.wall, -0.4));
  ctx.lineWidth = 7;
  ctx.stroke(path);
  ctx.strokeStyle = css(pal.rim, 0.85);
  ctx.lineWidth = 2.5;
  ctx.stroke(path);

  // Wall props, mostly on the band right next to the floor so they break up the outline.
  const wd = level.wallDistance();
  for (const p of poisson(rng, W, H, theme.wallPropSpacing)) {
    const d = wd[level.cellIndex(p.x, p.y)];
    if (d <= 0) continue;
    if (d > 3 && !rng.chance(0.2)) continue;
    drawProp(ctx, rng.pick(theme.wallProps), p.x, p.y, rng.range(0.8, 1.5), rng.range(0, Math.PI * 2), rng, theme);
  }
  if (theme.hazards.stars || theme.name === 'The World') {
    for (const p of poisson(rng, W, H, 28)) {
      if (wd[level.cellIndex(p.x, p.y)] < 3) continue;
      ctx.fillStyle = css(0xf1e4c3, rng.range(0.2, 0.8));
      ctx.fillRect(p.x, p.y, rng.chance(0.2) ? 2.5 : 1.5, rng.chance(0.2) ? 2.5 : 1.5);
    }
  }

  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
}

function drawProp(ctx: CanvasRenderingContext2D, kind: PropKind, x: number, y: number, s: number, rot: number, rng: RNG, theme: ThemeDef) {
  const pal = theme.palette;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(s, s);
  const shadow = (r: number) => {
    ctx.fillStyle = css(0x000000, 0.25);
    ctx.beginPath();
    ctx.ellipse(3, 4, r, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  switch (kind) {
    case 'rubble':
    case 'pebble': {
      const n = kind === 'rubble' ? 4 : 3;
      for (let k = 0; k < n; k++) {
        const r = kind === 'rubble' ? rng.range(4, 9) : rng.range(2, 4);
        const ox = rng.range(-12, 12);
        const oy = rng.range(-12, 12);
        ctx.fillStyle = css(shade(pal.prop, rng.range(-0.2, 0.2)));
        blob(ctx, ox, oy, r, rng, 6);
      }
      break;
    }
    case 'brick':
      ctx.fillStyle = css(pal.prop2, 0.8);
      ctx.fillRect(-9, -5, 18, 10);
      ctx.strokeStyle = css(shade(pal.prop, -0.3));
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-9, -5, 18, 10);
      break;
    case 'column':
      shadow(15);
      ctx.fillStyle = css(shade(pal.prop2, -0.1));
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = css(shade(pal.prop, -0.3));
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 1.4);
      ctx.stroke();
      break;
    case 'crack':
      ctx.strokeStyle = css(shade(pal.floor, -0.45), 0.7);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      for (let k = 1; k <= 4; k++) ctx.lineTo(-16 + k * 8, rng.range(-5, 5));
      ctx.moveTo(0, 0);
      ctx.lineTo(rng.range(-4, 4), rng.range(8, 14));
      ctx.stroke();
      break;
    case 'grass':
      ctx.strokeStyle = css(shade(pal.prop, rng.range(-0.1, 0.25)), 0.9);
      ctx.lineWidth = 1.6;
      for (let k = 0; k < 5; k++) {
        const bx = rng.range(-6, 6);
        ctx.beginPath();
        ctx.moveTo(bx, 4);
        ctx.quadraticCurveTo(bx + rng.range(-4, 4), -2, bx + rng.range(-6, 6), rng.range(-10, -5));
        ctx.stroke();
      }
      break;
    case 'flower':
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = css(rng.pick([pal.prop2, pal.accent, 0xf2b134]), 0.9);
        ctx.beginPath();
        ctx.arc(rng.range(-8, 8), rng.range(-8, 8), rng.range(1.5, 3), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'bush':
      shadow(16);
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = css(shade(pal.prop, rng.range(-0.35, 0.05)));
        ctx.beginPath();
        ctx.arc(rng.range(-8, 8), rng.range(-8, 8), rng.range(7, 12), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'tree':
    case 'mangrove':
      shadow(26);
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = css(shade(pal.prop, -0.35 + k * 0.08));
        ctx.beginPath();
        ctx.arc(rng.range(-10, 10) * (1 - k / 6), rng.range(-10, 10) * (1 - k / 6), 22 - k * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (kind === 'mangrove') {
        ctx.strokeStyle = css(shade(pal.wall2, 0.1));
        ctx.lineWidth = 2;
        for (let k = 0; k < 4; k++) {
          const a = rng.range(0, Math.PI * 2);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 30, Math.sin(a) * 30);
          ctx.stroke();
        }
      }
      break;
    case 'fern':
      ctx.strokeStyle = css(shade(pal.prop, 0.15), 0.85);
      ctx.lineWidth = 1.4;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + rng.range(-0.3, 0.3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12);
        for (let j = 1; j <= 3; j++) {
          const px = Math.cos(a) * j * 3.5;
          const py = Math.sin(a) * j * 3.5;
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(a + 0.9) * 4, py + Math.sin(a + 0.9) * 4);
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(a - 0.9) * 4, py + Math.sin(a - 0.9) * 4);
        }
        ctx.stroke();
      }
      break;
    case 'mushroom':
      ctx.fillStyle = css(pal.prop2, 0.9);
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.arc(7, 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'tomb':
      shadow(11);
      ctx.fillStyle = css(shade(pal.prop, 0.1));
      ctx.beginPath();
      ctx.moveTo(-8, 10);
      ctx.lineTo(-8, -4);
      ctx.arc(0, -4, 8, Math.PI, 0);
      ctx.lineTo(8, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = css(shade(pal.prop, -0.4));
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, -2);
      ctx.lineTo(4, -2);
      ctx.moveTo(-4, 2);
      ctx.lineTo(3, 2);
      ctx.stroke();
      break;
    case 'cross':
      ctx.fillStyle = css(shade(pal.prop, 0.15));
      ctx.fillRect(-2.5, -12, 5, 22);
      ctx.fillRect(-8, -6, 16, 5);
      break;
    case 'bones':
      ctx.strokeStyle = css(pal.prop2, 0.8);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, -3);
      ctx.lineTo(8, 3);
      ctx.moveTo(-6, 5);
      ctx.lineTo(6, -5);
      ctx.stroke();
      break;
    case 'deadtree':
      ctx.strokeStyle = css(shade(pal.prop, -0.2));
      ctx.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + rng.range(-0.4, 0.4);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const mx = Math.cos(a) * 14;
        const my = Math.sin(a) * 14;
        ctx.lineTo(mx, my);
        ctx.lineTo(mx + Math.cos(a + 0.6) * 10, my + Math.sin(a + 0.6) * 10);
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(a - 0.5) * 9, my + Math.sin(a - 0.5) * 9);
        ctx.stroke();
      }
      ctx.fillStyle = css(shade(pal.prop, -0.3));
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'boulder':
      shadow(18);
      ctx.fillStyle = css(shade(pal.prop, rng.range(-0.15, 0.05)));
      blob(ctx, 0, 0, 17, rng, 7);
      ctx.fillStyle = css(pal.prop2, 0.35);
      blob(ctx, -4, -5, 8, rng, 6);
      break;
    case 'reed':
      ctx.strokeStyle = css(shade(pal.prop, 0.2), 0.9);
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 4; k++) {
        const bx = rng.range(-5, 5);
        ctx.beginPath();
        ctx.moveTo(bx, 6);
        ctx.lineTo(bx + rng.range(-3, 3), -12);
        ctx.stroke();
      }
      ctx.fillStyle = css(0x6a4a2a);
      ctx.fillRect(-1.5, -14, 3, 6);
      break;
    case 'lily':
      ctx.fillStyle = css(pal.prop2, 0.8);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 7, 0.4, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      break;
    case 'rune':
      ctx.strokeStyle = css(pal.accent, 0.45);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.moveTo(-8, -8);
      ctx.lineTo(8, 8);
      ctx.moveTo(8, -8);
      ctx.lineTo(0, 0);
      ctx.stroke();
      break;
    case 'shard':
      ctx.fillStyle = css(pal.prop2, 0.6);
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 10);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill();
      break;
  }
  ctx.restore();
}
