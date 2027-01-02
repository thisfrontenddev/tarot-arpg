// HTML HUD over the canvas: clock, XP bar, hearts, the cards you hold with their ranks, the cards
// the dungeon holds, roll, light/dark state, banners, floaters, boss bar, overlays, and the card
// choice with its result.
import { CARDS, CardId, MAX_RANK, cardCanvas } from '../game/cards';

/** A card on the table, and the rank you would hold it at. */
export interface Offer {
  id: CardId;
  rank: number;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function pips(rank: number): string {
  return '◆'.repeat(rank) + '◇'.repeat(MAX_RANK - rank);
}

/** How long the result of a pick stays up, and how soon a click or key may skip it. */
const RESULT_MS = 2400;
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
}

export class Hud {
  private title: HTMLDivElement;
  private sub: HTMLDivElement;
  private clockEl: HTMLDivElement;
  private next: HTMLDivElement;
  private xpFill: HTMLDivElement;
  private cardRow: HTMLDivElement;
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
    const xp = el('div', 'hud-xp', root);
    this.xpFill = el('div', 'hud-xp-fill', xp);
    const top = el('div', 'hud-run', root);
    this.clockEl = el('div', 'hud-clock', top);
    this.next = el('div', 'hud-next', top);
    this.hearts = el('div', 'hud-hearts', root);
    this.light = el('div', 'hud-light', root);
    this.cardRow = el('div', 'hud-cards', root);
    this.dodge = el('div', 'hud-dodge', root, 'SPACE · ROLL');
    this.banner = el('div', 'hud-banner', root);
    this.msg = el('div', 'hud-msg', root);
    this.arrow = el('div', 'hud-arrow', root, '➤');
    this.boss = el('div', 'hud-boss', root);
    this.boss.hidden = true;
    this.bossName = el('div', 'hud-boss-name', this.boss);
    const track = el('div', 'hud-boss-track', this.boss);
    this.bossFill = el('div', 'hud-boss-fill', track);
    el('div', 'hud-help', root, 'WASD move · mouse aim · SPACE roll');
    this.dungeon = el('div', 'hud-dungeon', root);
    this.setDungeon([], []);
    this.overlay = el('div', 'hud-overlay', root);
    this.overlay.hidden = true;
    this.choice = el('div', 'hud-choice', root);
    this.choice.hidden = true;
  }

  /** Clock, what comes next, level, kills and XP. Called every frame, so only changes touch the page. */
  setRun(seconds: number, next: string, level: number, kills: number, xp: number): void {
    const set = (e: HTMLElement, t: string) => {
      if (e.textContent !== t) e.textContent = t;
    };
    set(this.clockEl, clock(seconds));
    set(this.next, next);
    set(this.title, `Level ${level}`);
    set(this.sub, `${kills} ${kills === 1 ? 'kill' : 'kills'}`);
    this.xpFill.style.width = `${Math.min(1, xp) * 100}%`;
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
    if (this.light.classList.contains(lit ? 'lit' : 'dark')) return;
    this.light.className = 'hud-light ' + (lit ? 'lit' : 'dark');
    this.light.textContent = lit ? '☀ In the light' : '☾ In darkness · hits hurt double';
  }

  /** The cards you hold, in the order you got them. `fresh` is the one that just changed. */
  setCards(cards: { id: CardId; rank: number }[], fresh?: CardId): void {
    this.cardRow.innerHTML = '';
    this.slots = cards.map(({ id, rank }) => {
      const s = el('div', 'hud-card' + (id === fresh ? ' new' : ''), this.cardRow);
      s.appendChild(cardCanvas(id, 60, 100));
      const shade = el('div', 'hud-card-shade', s);
      el('div', 'hud-pips', s, pips(rank));
      el('div', 'hud-skill', s, CARDS[id].skill);
      return { root: s, shade };
    });
  }

  /** The dungeon's cards, upside down, each with the rule it adds. `carried`: an elite has it. */
  setDungeon(ids: CardId[], carried: CardId[]): void {
    this.dungeon.innerHTML = '';
    el('div', 'hud-dungeon-title', this.dungeon, 'The dungeon holds');
    if (!ids.length) el('div', 'hud-dungeon-none', this.dungeon, 'No cards');
    for (const id of ids) {
      const out = carried.includes(id);
      const row = el('div', 'hud-dungeon-card' + (out ? ' carried' : ''), this.dungeon);
      const text = el('div', 'hud-dungeon-text', row);
      el('b', '', text, CARDS[id].name);
      el('span', '', text, CARDS[id].curseDesc);
      if (out) el('em', '', text, 'An elite carries it: kill it');
      row.appendChild(cardCanvas(id, 40, 66));
    }
  }

  setCooldown(i: number, frac: number): void {
    const s = this.slots[i];
    s.shade.style.height = `${Math.max(0, Math.min(1, frac)) * 100}%`;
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

  get floaterCount(): number {
    return this.floaters.length;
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
    this.root.classList.add('covered');
    this.overlay.querySelector('.go')!.addEventListener('click', (e) => {
      e.stopPropagation();
      onGo();
    });
  }

  hideOverlay(): void {
    this.overlay.hidden = true;
    this.root.classList.remove('covered');
  }

  /** Up to three cards face up; click one (or press 1, 2, 3). `takes`: the dungeon takes a card too. */
  showChoice(offers: Offer[], heading: string, sub: string, takes: boolean, onPick: (id: CardId) => void): void {
    this.choice.innerHTML = '';
    el('h1', '', this.choice, heading);
    el('h2', '', this.choice, sub);
    const row = el('div', 'hud-choice-row', this.choice);
    offers.forEach(({ id, rank }, i) => {
      const d = CARDS[id];
      const card = el('div', 'hud-choice-card', row);
      card.style.setProperty('--glow', d.color);
      card.style.animationDelay = `${i * 0.08}s`;
      card.dataset.id = id;
      card.appendChild(cardCanvas(id, 160, 264));
      const keep = el('div', 'hud-outcome keep', card);
      el('div', 'hud-outcome-tag', keep, `${rank > 1 ? `Yours: rank ${rank - 1} to ${rank}` : 'New card'} <i>${pips(rank)}</i>`);
      el('div', 'hud-outcome-name', keep, `${d.skill} · every ${d.cd[rank - 1]}s`);
      el('div', 'hud-outcome-desc', keep, d.ranks[rank - 1]);
      if (takes) {
        const lose = el('div', 'hud-outcome lose', card);
        if (rank > 1) {
          el('div', 'hud-outcome-tag', lose, 'You own it');
          el('div', 'hud-outcome-desc', lose, 'The dungeon cannot take it.');
        } else {
          el('div', 'hud-outcome-tag', lose, 'If the dungeon takes it');
          el('div', 'hud-outcome-name', lose, d.curse);
          el('div', 'hud-outcome-desc', lose, d.curseDesc);
        }
      }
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
      el('div', 'hud-fate', copy, { kept: 'You keep it', taken: 'The dungeon takes it', returned: 'Not taken' }[fate]);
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
