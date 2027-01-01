// HTML overlay: hearts, the three cards with cooldowns, objective, banners and damage numbers.
import { frame, sheetImage } from '../assets';

export interface CardView {
  key: string;
  name: string;
  skill: string;
  numeral: string;
  color: string;
  glyph: 'bolt' | 'star' | 'skull';
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
}

function sheetCanvas(name: string, scale: number): HTMLCanvasElement {
  const f = frame(name);
  const c = document.createElement('canvas');
  c.width = f.w;
  c.height = f.h;
  c.getContext('2d')!.drawImage(sheetImage, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  c.style.width = `${f.w * scale}px`;
  c.style.height = `${f.h * scale}px`;
  return c;
}

export function cardCanvas(v: CardView): HTMLCanvasElement {
  const W = 48;
  const H = 80;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#f2b134';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#1a1220';
  g.fillRect(2, 2, W - 4, H - 4);
  g.fillStyle = v.color;
  g.globalAlpha = 0.25;
  g.fillRect(4, 12, W - 8, H - 28);
  g.globalAlpha = 1;
  g.strokeStyle = '#f2b134';
  g.strokeRect(4.5, 12.5, W - 9, H - 29);
  g.fillStyle = '#f2b134';
  g.font = '700 8px "Pixelify Sans", monospace';
  g.textAlign = 'center';
  g.fillText(v.numeral, W / 2, 10);
  g.font = '700 7px "Pixelify Sans", monospace';
  g.fillText(v.name.replace('The ', '').toUpperCase(), W / 2, H - 6, W - 8);
  const cx = W / 2;
  const cy = 38;
  g.fillStyle = '#fff3c8';
  if (v.glyph === 'bolt') {
    g.beginPath();
    g.moveTo(cx + 3, cy - 14);
    g.lineTo(cx - 6, cy + 1);
    g.lineTo(cx - 1, cy + 1);
    g.lineTo(cx - 4, cy + 14);
    g.lineTo(cx + 7, cy - 3);
    g.lineTo(cx + 1, cy - 3);
    g.closePath();
    g.fill();
  } else if (v.glyph === 'star') {
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 ? 4 : i % 4 === 0 ? 14 : 8;
      const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  } else {
    const f = frame('skull');
    g.drawImage(sheetImage, f.x, f.y, f.w, f.h, cx - 16, cy - 16, 32, 32);
  }
  return c;
}

interface Floater {
  el: HTMLDivElement;
  x: number;
  y: number;
  z: number;
  life: number;
}

export class Hud {
  readonly root: HTMLElement;
  private hearts: HTMLDivElement;
  private cards: { wrap: HTMLDivElement; shade: HTMLDivElement; time: HTMLDivElement }[] = [];
  private dodge: HTMLDivElement;
  private objective: HTMLDivElement;
  private title: HTMLDivElement;
  private sub: HTMLDivElement;
  private banner: HTMLDivElement;
  private bannerT = 0;
  private msg: HTMLDivElement;
  private msgT = 0;
  private floaters: Floater[] = [];
  private overlay: HTMLDivElement;
  private lastHp = -1;
  private arrow: HTMLDivElement;
  private boss: HTMLDivElement;
  private bossFill: HTMLDivElement;
  private bossName: HTMLDivElement;

  constructor(root: HTMLElement) {
    this.root = root;
    const tl = el('div', 'hud-tl', root);
    this.title = el('div', 'hud-title', tl);
    this.sub = el('div', 'hud-sub', tl);
    this.objective = el('div', 'hud-objective', root);
    this.hearts = el('div', 'hud-hearts', root);
    const bar = el('div', 'hud-cards', root);
    for (let i = 0; i < 3; i++) {
      const wrap = el('div', 'hud-card', bar);
      const shade = el('div', 'hud-card-shade', wrap);
      const time = el('div', 'hud-card-time', wrap);
      this.cards.push({ wrap, shade, time });
    }
    this.dodge = el('div', 'hud-dodge', root);
    this.dodge.textContent = 'SPACE';
    this.banner = el('div', 'hud-banner', root);
    this.msg = el('div', 'hud-msg', root);
    this.arrow = el('div', 'hud-arrow', root);
    this.arrow.textContent = '➤';
    el('div', 'hud-help', root).textContent = 'WASD move · click attack · SPACE dodge · Q E R cards';
    this.boss = el('div', 'hud-boss', root);
    this.bossName = el('div', 'hud-boss-name', this.boss);
    const track = el('div', 'hud-boss-track', this.boss);
    this.bossFill = el('div', 'hud-boss-fill', track);
    this.boss.hidden = true;
    this.overlay = el('div', 'hud-overlay', root);
    this.overlay.hidden = true;
  }

  setCards(views: CardView[]): void {
    views.forEach((v, i) => {
      const c = this.cards[i];
      c.wrap.querySelectorAll('canvas, .hud-key, .hud-skill').forEach((n) => n.remove());
      const cv = cardCanvas(v);
      c.wrap.prepend(cv);
      const key = el('div', 'hud-key', c.wrap);
      key.textContent = v.key;
      const skill = el('div', 'hud-skill', c.wrap);
      skill.textContent = v.skill;
    });
  }

  setDomain(title: string, sub: string): void {
    this.title.textContent = title;
    this.sub.textContent = sub;
  }

  setObjective(t: string): void {
    if (this.objective.textContent !== t) this.objective.textContent = t;
  }

  setHp(hp: number, max: number): void {
    if (hp === this.lastHp) return;
    const hurt = hp < this.lastHp;
    this.lastHp = hp;
    this.hearts.innerHTML = '';
    for (let i = 0; i < max / 2; i++) {
      const v = hp - i * 2;
      this.hearts.appendChild(sheetCanvas(v >= 2 ? 'ui_heart_full' : v === 1 ? 'ui_heart_half' : 'ui_heart_empty', 3));
    }
    if (hurt) {
      this.hearts.classList.remove('hurt');
      void this.hearts.offsetWidth;
      this.hearts.classList.add('hurt');
    }
  }

  setCooldowns(cds: number[], maxes: number[], dodgeReady: boolean): void {
    cds.forEach((cd, i) => {
      const c = this.cards[i];
      const k = maxes[i] > 0 ? Math.max(0, Math.min(1, cd / maxes[i])) : 0;
      c.shade.style.height = `${k * 100}%`;
      c.time.textContent = cd > 0 ? cd.toFixed(1) : '';
      c.wrap.classList.toggle('ready', cd <= 0);
    });
    this.dodge.classList.toggle('ready', dodgeReady);
  }

  announce(text: string, sub = ''): void {
    this.banner.innerHTML = `<div>${text}</div>${sub ? `<small>${sub}</small>` : ''}`;
    this.banner.classList.add('show');
    this.bannerT = 2.6;
  }

  message(text: string, t = 2): void {
    this.msg.textContent = text;
    this.msg.classList.add('show');
    this.msgT = t;
  }

  floater(x: number, y: number, z: number, text: string, color: string, big = false): void {
    const e = el('div', big ? 'hud-floater big' : 'hud-floater', this.root);
    e.textContent = text;
    e.style.color = color;
    this.floaters.push({ el: e, x, y, z, life: 0.8 });
  }

  /** Point an arrow at an off-screen goal. `sx,sy` are screen px of the goal, or null to hide. */
  setArrow(sx: number | null, sy: number | null): void {
    if (sx === null || sy === null) {
      this.arrow.style.display = 'none';
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const inside = sx > 40 && sx < w - 40 && sy > 40 && sy < h - 40;
    if (inside) {
      this.arrow.style.display = 'none';
      return;
    }
    const cx = w / 2;
    const cy = h / 2;
    const a = Math.atan2(sy - cy, sx - cx);
    const r = Math.min(w, h) * 0.42;
    this.arrow.style.display = 'block';
    this.arrow.style.left = `${cx + Math.cos(a) * r}px`;
    this.arrow.style.top = `${cy + Math.sin(a) * r}px`;
    this.arrow.style.transform = `translate(-50%,-50%) rotate(${a}rad)`;
  }

  setBoss(name: string | null, frac = 1, phase2 = false): void {
    if (!name) {
      this.boss.hidden = true;
      return;
    }
    this.boss.hidden = false;
    if (this.bossName.textContent !== name) this.bossName.textContent = name;
    this.bossFill.style.width = `${Math.max(0, frac) * 100}%`;
    this.boss.classList.toggle('p2', phase2);
  }

  clearFloaters(): void {
    for (const f of this.floaters) f.el.remove();
    this.floaters = [];
  }

  showOverlay(html: string): void {
    this.overlay.innerHTML = html;
    this.overlay.hidden = false;
  }

  hideOverlay(): void {
    this.overlay.hidden = true;
  }

  update(dt: number, project: (x: number, y: number, z: number) => [number, number]): void {
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.banner.classList.remove('show');
    }
    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT <= 0) this.msg.classList.remove('show');
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y += dt * 1.6;
      const [sx, sy] = project(f.x, f.y, f.z);
      f.el.style.left = `${sx}px`;
      f.el.style.top = `${sy}px`;
      f.el.style.opacity = `${Math.min(1, f.life * 3)}`;
      if (f.life <= 0) {
        f.el.remove();
        this.floaters.splice(i, 1);
      }
    }
  }
}
