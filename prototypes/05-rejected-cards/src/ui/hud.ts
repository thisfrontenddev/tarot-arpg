// HTML HUD over the canvas: hearts, the three arcana slots (empty at the start of a run),
// the cards the dungeon holds, dodge, light/dark state, objective, banners, floaters, boss bar,
// overlays, and the card choice with its result.
import { CARDS, CardId, cardCanvas } from '../game/cards';

const KEYS = ['Q', 'E', 'R'];
/** How long the result of a pick stays up, and how soon a click or key may skip it. */
const RESULT_MS = 3200;
const RESULT_SKIP_MS = 500;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
}

const HEART_PATH = 'M12 21s-7.5-4.6-10-9.3C0.4 8.4 2.2 4 6.3 4c2.4 0 4 1.4 5.7 3.4C13.7 5.4 15.3 4 17.7 4 21.8 4 23.6 8.4 22 11.7 19.5 16.4 12 21 12 21z';

function heartSvg(fill: number): string {
  // fill: 0 empty, 1 half, 2 full
  const id = Math.random().toString(36).slice(2);
  return `<svg viewBox="0 0 24 24" width="30" height="30"><defs><clipPath id="h${id}"><rect x="0" y="0" width="${fill === 1 ? 12 : 24}" height="24"/></clipPath></defs>
    <path d="${HEART_PATH}" fill="#1a0c10" stroke="#5a2a2a" stroke-width="1.5"/>
    ${fill ? `<path d="${HEART_PATH}" fill="url(#g${id})" clip-path="url(#h${id})"/>` : ''}
    <linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a4a"/><stop offset="1" stop-color="#a0141a"/></linearGradient>
  </svg>`;
}

interface Slot {
  root: HTMLDivElement;
  shade: HTMLDivElement;
  time: HTMLDivElement;
  label: HTMLDivElement;
  canvasHolder: HTMLDivElement;
  id: CardId | null;
}

export class Hud {
  private title: HTMLDivElement;
  private sub: HTMLDivElement;
  private objective: HTMLDivElement;
  private hearts: HTMLDivElement;
  private light: HTMLDivElement;
  private slots: Slot[] = [];
  private dodge: HTMLDivElement;
  private banner: HTMLDivElement;
  private msg: HTMLDivElement;
  private arrow: HTMLDivElement;
  private boss: HTMLDivElement;
  private bossName: HTMLDivElement;
  private bossFill: HTMLDivElement;
  private overlay: HTMLDivElement;
  private choice: HTMLDivElement;
  private dungeon: HTMLDivElement;
  private floaters: { e: HTMLDivElement; life: number; vy: number; y: number }[] = [];
  private bannerTimer = 0;
  private msgTimer = 0;
  private lastHp = -1;
  private lastMax = -1;

  constructor(readonly root: HTMLElement) {
    const tl = el('div', 'hud-tl', root);
    this.title = el('div', 'hud-title', tl);
    this.sub = el('div', 'hud-sub', tl);
    this.objective = el('div', 'hud-objective', root);
    this.hearts = el('div', 'hud-hearts', root);
    this.light = el('div', 'hud-light', root);
    const cards = el('div', 'hud-cards', root);
    for (let i = 0; i < KEYS.length; i++) {
      const s = el('div', 'hud-card empty', cards);
      const canvasHolder = el('div', 'hud-card-art', s);
      canvasHolder.appendChild(cardCanvas(null, 72, 120));
      const shade = el('div', 'hud-card-shade', s);
      const time = el('div', 'hud-card-time', s);
      el('div', 'hud-key', s, KEYS[i]);
      const label = el('div', 'hud-skill', s);
      this.slots.push({ root: s, shade, time, label, canvasHolder, id: null });
    }
    this.dodge = el('div', 'hud-dodge', root, 'SPACE · ROLL');
    this.banner = el('div', 'hud-banner', root);
    this.msg = el('div', 'hud-msg', root);
    this.arrow = el('div', 'hud-arrow', root, '➤');
    this.boss = el('div', 'hud-boss', root);
    this.boss.hidden = true;
    this.bossName = el('div', 'hud-boss-name', this.boss);
    const track = el('div', 'hud-boss-track', this.boss);
    this.bossFill = el('div', 'hud-boss-fill', track);
    el('div', 'hud-help', root, 'WASD move · mouse aim · hold LMB attack · SPACE roll · Q E R arcana');
    this.dungeon = el('div', 'hud-dungeon', root);
    this.setDungeon([]);
    this.overlay = el('div', 'hud-overlay', root);
    this.overlay.hidden = true;
    this.choice = el('div', 'hud-choice', root);
    this.choice.hidden = true;
  }

  setFloor(title: string, sub: string): void {
    this.title.textContent = title;
    this.sub.textContent = sub;
  }

  setObjective(t: string): void {
    this.objective.textContent = t;
  }

  setHearts(hp: number, max: number): void {
    if (hp === this.lastHp && max === this.lastMax) return;
    if (hp < this.lastHp) {
      this.hearts.classList.remove('hurt');
      void this.hearts.offsetWidth;
      this.hearts.classList.add('hurt');
    }
    this.lastHp = hp;
    this.lastMax = max;
    let html = '';
    for (let i = 0; i < max / 2; i++) html += heartSvg(Math.max(0, Math.min(2, hp - i * 2)));
    this.hearts.innerHTML = html;
  }

  setLit(lit: boolean): void {
    this.light.className = 'hud-light ' + (lit ? 'lit' : 'dark');
    this.light.textContent = lit ? '☀ In the light' : '☾ In darkness · hits hurt double';
  }

  setSlot(i: number, id: CardId | null): void {
    const s = this.slots[i];
    if (s.id === id) return;
    s.id = id;
    s.canvasHolder.innerHTML = '';
    s.canvasHolder.appendChild(cardCanvas(id, 72, 120));
    s.root.classList.toggle('empty', !id);
    s.label.textContent = id ? CARDS[id].skill : '';
    if (id) {
      s.root.classList.remove('new');
      void s.root.offsetWidth;
      s.root.classList.add('new');
    }
  }

  /** The dungeon's cards, upside down, each with the rule it adds. */
  setDungeon(ids: CardId[]): void {
    this.dungeon.innerHTML = '';
    el('div', 'hud-dungeon-title', this.dungeon, 'The dungeon holds');
    if (!ids.length) el('div', 'hud-dungeon-none', this.dungeon, 'No cards yet');
    for (const id of ids) {
      const row = el('div', 'hud-dungeon-card', this.dungeon);
      const text = el('div', 'hud-dungeon-text', row);
      el('b', '', text, CARDS[id].name);
      el('span', '', text, CARDS[id].curseDesc);
      row.appendChild(cardCanvas(id, 48, 80));
    }
  }

  setCooldown(i: number, frac: number, secs: number): void {
    const s = this.slots[i];
    if (!s.id) {
      s.shade.style.height = '0';
      s.time.textContent = '';
      return;
    }
    s.shade.style.height = `${Math.max(0, Math.min(1, frac)) * 100}%`;
    s.time.textContent = frac > 0 ? Math.ceil(secs).toString() : '';
    s.root.classList.toggle('ready', frac <= 0);
  }

  setDodge(ready: boolean): void {
    this.dodge.classList.toggle('ready', ready);
  }

  announce(title: string, sub = '', dur = 2.6): void {
    this.banner.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`;
    this.banner.classList.add('show');
    this.bannerTimer = dur;
  }

  message(t: string, dur = 2.2): void {
    this.msg.textContent = t;
    this.msg.classList.add('show');
    this.msgTimer = dur;
  }

  floater(x: number, y: number, text: string, color: string, big = false): void {
    const e = el('div', 'hud-floater' + (big ? ' big' : ''), this.root, text);
    e.style.color = color;
    e.style.left = `${x + (Math.random() - 0.5) * 20}px`;
    e.style.top = `${y}px`;
    this.floaters.push({ e, life: 0.9, vy: -60, y });
  }

  clearFloaters(): void {
    for (const f of this.floaters) f.e.remove();
    this.floaters.length = 0;
  }

  /** Points at an off-screen target; hidden when the target is on screen or null. */
  setArrow(sx: number | null, sy = 0): void {
    if (sx === null) {
      this.arrow.style.display = 'none';
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const m = 50;
    if (sx > m && sx < w - m && sy > m && sy < h - m) {
      this.arrow.style.display = 'none';
      return;
    }
    const cx = w / 2;
    const cy = h / 2;
    const a = Math.atan2(sy - cy, sx - cx);
    const k = Math.min((w / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (h / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
    this.arrow.style.display = 'block';
    this.arrow.style.left = `${cx + Math.cos(a) * k}px`;
    this.arrow.style.top = `${cy + Math.sin(a) * k}px`;
    this.arrow.style.transform = `translate(-50%,-50%) rotate(${a}rad)`;
  }

  setBoss(name: string | null, frac = 1, phase2 = false): void {
    this.boss.hidden = name === null;
    if (name === null) return;
    this.bossName.textContent = name;
    this.bossFill.style.width = `${Math.max(0, frac) * 100}%`;
    this.boss.classList.toggle('p2', phase2);
  }

  showOverlay(html: string, button: string, onGo: () => void): void {
    this.overlay.innerHTML = `<div>${html}<div class="go">${button}</div></div>`;
    this.overlay.hidden = false;
    this.overlay.querySelector('.go')!.addEventListener('click', (e) => {
      e.stopPropagation();
      onGo();
    });
  }

  hideOverlay(): void {
    this.overlay.hidden = true;
  }

  get overlayOpen(): boolean {
    return !this.overlay.hidden || !this.choice.hidden;
  }

  /** Three cards face up; click one (or press 1, 2, 3). */
  showChoice(ids: CardId[], heading: string, sub: string, onPick: (id: CardId) => void): void {
    this.choice.innerHTML = '';
    el('h1', '', this.choice, heading);
    el('h2', '', this.choice, sub);
    const row = el('div', 'hud-choice-row', this.choice);
    ids.forEach((id, i) => {
      const d = CARDS[id];
      const card = el('div', 'hud-choice-card', row);
      card.style.setProperty('--glow', d.color);
      card.style.animationDelay = `${i * 0.12}s`;
      card.dataset.id = id;
      card.appendChild(cardCanvas(id, 160, 264));
      const keep = el('div', 'hud-outcome keep', card);
      el('div', 'hud-outcome-tag', keep, 'If you keep it');
      el('div', 'hud-outcome-name', keep, `${d.skill} · ${d.cd}s`);
      el('div', 'hud-outcome-desc', keep, d.desc);
      const lose = el('div', 'hud-outcome lose', card);
      el('div', 'hud-outcome-tag', lose, 'If the dungeon takes it');
      el('div', 'hud-outcome-name', lose, d.curse);
      el('div', 'hud-outcome-desc', lose, d.curseDesc);
      el('div', 'hud-choice-key', card, `${i + 1}`);
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        onPick(id);
      });
    });
    this.choice.hidden = false;
    this.root.classList.add('choosing');
  }

  /** Shows where each card went, then continues by itself, or on a click or 1, 2, 3. */
  showResult(kept: CardId, taken: CardId, onDone: () => void): void {
    this.choice.querySelector('h1')!.textContent = `The dungeon takes ${CARDS[taken].name}`;
    this.choice.querySelector('h2')!.textContent = `From now on: ${CARDS[taken].curseDesc}`;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      onDone();
    };
    const timer = setTimeout(finish, RESULT_MS);
    const shownAt = performance.now();
    this.choice.querySelectorAll<HTMLElement>('.hud-choice-card').forEach((card) => {
      const id = card.dataset.id;
      const fate = id === kept ? 'kept' : id === taken ? 'taken' : 'returned';
      // A fresh node drops the pick handler.
      const copy = card.cloneNode(true) as HTMLElement;
      copy.querySelector('canvas')!.replaceWith(card.querySelector('canvas')!);
      copy.classList.add('fate', fate);
      el('div', 'hud-fate', copy, { kept: 'You keep it', taken: 'The dungeon takes it', returned: 'Back to the deck' }[fate]);
      copy.addEventListener('click', (e) => {
        e.stopPropagation();
        if (performance.now() - shownAt > RESULT_SKIP_MS) finish();
      });
      card.replaceWith(copy);
    });
  }

  hideChoice(): void {
    this.choice.hidden = true;
    this.root.classList.remove('choosing');
  }

  get choiceOpen(): boolean {
    return !this.choice.hidden;
  }

  update(dt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner.classList.remove('show');
    }
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) this.msg.classList.remove('show');
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy += 60 * dt;
      f.e.style.top = `${f.y}px`;
      f.e.style.opacity = `${Math.min(1, f.life * 3)}`;
      if (f.life <= 0) {
        f.e.remove();
        this.floaters.splice(i, 1);
      }
    }
  }
}
