// HTML HUD over the canvas: clock, next draw, hearts, the four cards in use and the rest of the bag,
// the cards the dungeon holds, roll, light/dark state, exit timer and arrow, banners, floaters, boss
// bar, and the screens: choosing what to bring, the bag, and the end of a run.
import { ALL_CARDS, CARDS, CardId, cardCanvas } from '../game/cards';

/** Keys of the four cards in use. */
export const SLOT_KEYS = ['Q', 'E', 'R', 'F'];

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What the choice before a run shows. */
export interface Prep {
  owned: CardId[];
  lost: CardId[];
  /** Lent for this run because nothing is owned. */
  lent: CardId | null;
  max: number;
}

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
  private clockEl: HTMLDivElement;
  private next: HTMLDivElement;
  private power: HTMLDivElement;
  private bench: HTMLDivElement;
  private exit: HTMLDivElement;
  private exitText: HTMLDivElement;
  private exitFill: HTMLDivElement;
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
  private bag: HTMLDivElement;
  private bagCards: HTMLElement[] = [];
  private arrowHead: HTMLDivElement;
  private arrowText: HTMLDivElement;
  private dungeon: HTMLDivElement;
  private floaters: { e: HTMLDivElement; life: number; vy: number; y: number }[] = [];
  private bannerTimer = 0;
  private msgTimer = 0;
  private lastHp = -1;
  private lastMax = -1;

  constructor(readonly root: HTMLElement) {
    const tl = el('div', 'hud-tl', root);
    this.clockEl = el('div', 'hud-title', tl);
    this.next = el('div', 'hud-sub', tl);
    this.power = el('div', 'hud-sub', tl);
    this.hearts = el('div', 'hud-hearts', root);
    this.light = el('div', 'hud-light', root);
    const cards = el('div', 'hud-cards', root);
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const s = el('div', 'hud-card empty', cards);
      const canvasHolder = el('div', 'hud-card-art', s);
      canvasHolder.appendChild(cardCanvas(null, 72, 120));
      const shade = el('div', 'hud-card-shade', s);
      const time = el('div', 'hud-card-time', s);
      el('div', 'hud-key', s, SLOT_KEYS[i]);
      const label = el('div', 'hud-skill', s);
      this.slots.push({ root: s, shade, time, label, canvasHolder, id: null });
    }
    this.bench = el('div', 'hud-bench', root);
    this.dodge = el('div', 'hud-dodge', root, 'SPACE · ROLL');
    this.banner = el('div', 'hud-banner', root);
    this.msg = el('div', 'hud-msg', root);
    this.arrow = el('div', 'hud-arrow', root);
    this.arrowHead = el('div', 'hud-arrow-head', this.arrow, '➤');
    this.arrowText = el('div', 'hud-arrow-text', this.arrow);
    this.exit = el('div', 'hud-exit', root);
    this.exitText = el('div', 'hud-exit-text', this.exit);
    this.exitFill = el('div', 'hud-exit-fill', el('div', 'hud-exit-track', this.exit));
    this.exit.hidden = true;
    this.boss = el('div', 'hud-boss', root);
    this.boss.hidden = true;
    this.bossName = el('div', 'hud-boss-name', this.boss);
    const track = el('div', 'hud-boss-track', this.boss);
    this.bossFill = el('div', 'hud-boss-fill', track);
    el('div', 'hud-help', root, 'WASD move · hold LMB attack · SPACE roll · TAB bag');
    this.dungeon = el('div', 'hud-dungeon', root);
    this.setDungeon([], {});
    this.overlay = el('div', 'hud-overlay', root);
    this.overlay.hidden = true;
    this.bag = el('div', 'hud-overlay hud-bag', root);
    this.bag.hidden = true;
  }

  /** Clock, next draw, how strong the dungeon is, kills. Called every frame, so only changes touch the page. */
  setRun(seconds: number, next: number, threat: number, kills: number): void {
    const set = (e: HTMLElement, t: string) => {
      if (e.textContent !== t) e.textContent = t;
    };
    set(this.clockEl, clock(seconds));
    set(this.next, `The dungeon draws in ${Math.ceil(next)}s`);
    this.next.classList.toggle('soon', next <= 10);
    set(this.power, `Dungeon strength ${threat} · ${kills} ${kills === 1 ? 'kill' : 'kills'}`);
  }

  /** Cards carried but not in use, and how full the bag is. */
  setBench(ids: CardId[], n: number, max: number): void {
    this.bench.innerHTML = '';
    const row = el('div', 'hud-bench-row', this.bench);
    for (const id of ids) row.appendChild(cardCanvas(id, 40, 66));
    el('div', 'hud-bench-text', this.bench, `Bag ${n}/${max} · TAB`);
  }

  /** The exit timer, 0 to 1; 0 hides it. */
  setExit(frac: number, secs: number): void {
    this.exit.hidden = frac <= 0;
    if (frac <= 0) return;
    this.exitText.textContent = `Escaping in ${Math.ceil(secs)} · stay in the circle`;
    this.exitFill.style.width = `${frac * 100}%`;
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

  /** The dungeon's cards, upside down, each with the rule it adds and where it can be won back. */
  setDungeon(ids: CardId[], notes: Partial<Record<CardId, string>>): void {
    this.dungeon.innerHTML = '';
    el('div', 'hud-dungeon-title', this.dungeon, 'The dungeon holds');
    if (!ids.length) el('div', 'hud-dungeon-none', this.dungeon, 'No cards yet');
    // Small cards once the list gets long, so it stays clear of the bottom of the screen.
    this.dungeon.classList.toggle('many', ids.length > 5);
    for (const id of ids) {
      const row = el('div', 'hud-dungeon-card', this.dungeon);
      const text = el('div', 'hud-dungeon-text', row);
      el('b', '', text, CARDS[id].name);
      el('span', '', text, CARDS[id].curseDesc);
      const note = notes[id];
      if (note) el('em', '', text, note);
      row.appendChild(cardCanvas(id, 40, 66));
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
  setArrow(sx: number | null, sy = 0, label = ''): void {
    if (sx === null) {
      this.arrow.style.display = 'none';
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const m = 64;
    if (sx > m && sx < w - m && sy > m && sy < h - m) {
      this.arrow.style.display = 'none';
      return;
    }
    // On an oval around the hero, clear of the panels at the edges.
    const cx = w / 2;
    const cy = h * 0.44;
    const a = Math.atan2(sy - cy, sx - cx);
    this.arrow.style.display = 'block';
    this.arrow.style.left = `${cx + Math.cos(a) * w * 0.36}px`;
    this.arrow.style.top = `${cy + Math.sin(a) * h * 0.27}px`;
    this.arrowHead.style.transform = `rotate(${a}rad)`;
    if (this.arrowText.textContent !== label) this.arrowText.textContent = label;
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
    this.root.classList.remove('prep');
    this.root.classList.add('covered');
    this.overlay.querySelector('.go')!.addEventListener('click', (e) => {
      e.stopPropagation();
      onGo();
    });
  }

  hideOverlay(): void {
    this.overlay.hidden = true;
    this.root.classList.remove('covered', 'prep');
  }

  /** A card with its name and what it does for you. */
  private cardTile(parent: HTMLElement, id: CardId, cls: string, desc: string, tag: string): HTMLElement {
    const d = CARDS[id];
    const tile = el('div', `hud-tile ${cls}`, parent);
    tile.style.setProperty('--glow', d.color);
    tile.appendChild(cardCanvas(id, 120, 198));
    el('div', 'hud-tile-tag', tile, tag);
    el('div', 'hud-tile-name', tile, d.name);
    el('div', 'hud-tile-desc', tile, desc);
    return tile;
  }

  /** Before a run: every card, and where it is. Click owned ones to bring them. */
  showPrep(info: Prep, start: CardId[], onGo: (ids: CardId[]) => void, onReset: () => void): void {
    const picked = [...start];
    this.overlay.innerHTML = '';
    const box = el('div', '', this.overlay);
    el('h1', '', box, 'Arcana Crypt');
    el('h2', '', box, info.lent ? `You own no cards, so ${CARDS[info.lent].name} is lent to you. Escape with it and it is yours.` : `Choose up to ${info.max} cards to bring. Die and you lose them. Escape and you keep all you carry.`);
    const row = el('div', 'hud-tiles', box);
    const go = el('div', 'go', undefined);
    const tags = new Map<CardId, HTMLElement>();
    const refresh = () => {
      for (const [id, tile] of tags) {
        const on = picked.includes(id);
        tile.classList.toggle('on', on);
        tile.querySelector('.hud-tile-tag')!.textContent = id === info.lent ? 'Lent' : on ? 'Bringing' : 'Owned';
      }
      go.textContent = picked.length ? `Enter with ${picked.length} ${picked.length === 1 ? 'card' : 'cards'}` : 'Enter with no cards';
    };
    for (const id of ALL_CARDS) {
      const d = CARDS[id];
      if (id === info.lent || info.owned.includes(id)) {
        const tile = this.cardTile(row, id, 'mine', `${d.skill}: ${d.desc}`, '');
        tags.set(id, tile);
        if (id === info.lent) continue;
        tile.addEventListener('click', () => {
          const at = picked.indexOf(id);
          if (at >= 0) picked.splice(at, 1);
          else if (picked.length < info.max) picked.push(id);
          else {
            go.classList.remove('nudge');
            void go.offsetWidth;
            go.classList.add('nudge');
          }
          refresh();
        });
      } else if (info.lost.includes(id)) this.cardTile(row, id, 'lost', `The dungeon holds it: ${d.curseDesc}`, 'Lost');
      else this.cardTile(row, id, 'unknown', 'In a chest, on an elite or with The Devil', 'Not found');
    }
    box.appendChild(go);
    go.addEventListener('click', () => onGo([...picked]));
    el('p', 'hud-controls', box, '<b>WASD</b> move · <b>hold left mouse</b> attack · <b>Space</b> roll · <b>Q E R F</b> cards · <b>Tab</b> bag');
    const reset = el('div', 'hud-reset', box, 'Reset saved cards');
    let sure = false;
    reset.addEventListener('click', () => {
      if (sure) return onReset();
      sure = true;
      reset.textContent = 'Click again to forget every owned and lost card';
      reset.classList.add('sure');
    });
    refresh();
    this.overlay.hidden = false;
    this.root.classList.add('covered', 'prep');
  }

  /** What you carry. Click a card to use it or rest it; `toggle` answers with a reason if it cannot. */
  showBag(ids: CardId[], active: (CardId | null)[], max: number, toggle: (id: CardId) => string, drop: (id: CardId) => void, close: () => void): void {
    this.bag.innerHTML = '';
    this.bagCards = [];
    const box = el('div', '', this.bag);
    el('h1', '', box, `Your bag · ${ids.length} of ${max}`);
    const sub = el('h2', '', box, ids.length ? 'Four cards can be in use. Click a card, or press its number, to use it or rest it.' : 'You carry no cards. Look in chests and on elites.');
    const row = el('div', 'hud-tiles', box);
    ids.forEach((id, i) => {
      const d = CARDS[id];
      const slot = active.indexOf(id);
      const tile = this.cardTile(row, id, slot >= 0 ? 'mine on' : 'mine', `${d.skill}: ${d.desc}`, slot >= 0 ? `In use · ${SLOT_KEYS[slot]}` : 'Resting');
      el('div', 'hud-tile-key', tile, `${i + 1}`);
      const leave = el('div', 'hud-leave', tile, 'Leave behind');
      tile.addEventListener('click', () => {
        const why = toggle(id);
        if (why) sub.textContent = why;
      });
      leave.addEventListener('click', (e) => {
        e.stopPropagation();
        drop(id);
      });
      this.bagCards.push(tile);
    });
    const go = el('div', 'go', box, 'Back to the crypt · TAB');
    go.addEventListener('click', close);
    this.bag.hidden = false;
    this.root.classList.add('covered');
  }

  /** The number keys do what a click does. */
  clickBag(i: number): void {
    this.bagCards[i]?.click();
  }

  hideBag(): void {
    this.bag.hidden = true;
    this.root.classList.remove('covered');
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
