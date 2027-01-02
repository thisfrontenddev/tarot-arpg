// The eight Major Arcana in the deck: the power each gives you at ranks 1 to 3, the rule it
// gives the dungeon, and their card faces, painted in code.

export type CardId = 'tower' | 'star' | 'death' | 'sun' | 'moon' | 'strength' | 'hanged' | 'wheel';

export const MAX_RANK = 3;

export interface CardDef {
  id: CardId;
  numeral: string;
  name: string;
  skill: string;
  /** What the power does at ranks 1, 2 and 3. */
  ranks: [string, string, string];
  /** Seconds between automatic casts, by rank. */
  cd: [number, number, number];
  /** What the card does when the dungeon takes it: its name and rule. */
  curse: string;
  curseDesc: string;
  color: string;
  hex: number;
}

export const CARDS: Record<CardId, CardDef> = {
  tower: {
    id: 'tower', numeral: 'XVI', name: 'The Tower', skill: 'Falling Sky', cd: [5, 4.4, 3.8], color: '#9fc0ff', hex: 0x9fc0ff,
    ranks: ['Lightning strikes a nearby enemy. Heavy damage in a circle, and a stun.', '2 bolts, more damage, sooner.', '3 bolts, more damage, sooner.'],
    curse: 'Storm Below', curseDesc: 'Lightning strikes the floor around you. Watch for the rings.',
  },
  star: {
    id: 'star', numeral: 'XVII', name: 'The Star', skill: 'Guiding Lights', cd: [4, 3.6, 3.2], color: '#ffe9a0', hex: 0xffe08a,
    ranks: ['Five stars hunt the nearest enemies.', '7 stars, more damage, sooner.', '9 stars, more damage, sooner.'],
    curse: 'Mending Light', curseDesc: 'Enemies slowly heal.',
  },
  death: {
    id: 'death', numeral: 'XIII', name: 'Death', skill: 'Reaping Shade', cd: [5, 4.3, 3.6], color: '#c9a0ff', hex: 0xb080ff,
    ranks: ['Your shade dashes through enemies. Anything under 30% health is cut down.', 'More damage, sooner.', 'Even more damage, sooner.'],
    curse: 'Second Rising', curseDesc: 'Enemies revive once at 30% health.',
  },
  sun: {
    id: 'sun', numeral: 'XIX', name: 'The Sun', skill: 'Solar Flare', cd: [8, 7, 6], color: '#ffc060', hex: 0xffb040,
    ranks: ['A burst of daylight around you. Burns enemies and pushes them back.', 'Wider, more damage, sooner.', 'Widest, more damage, sooner.'],
    curse: 'Burning Steps', curseDesc: 'Some enemies leave trails of fire.',
  },
  moon: {
    id: 'moon', numeral: 'XVIII', name: 'The Moon', skill: 'Crescent Tide', cd: [4, 3.6, 3.2], color: '#a8d8ff', hex: 0x9ad0ff,
    ranks: ['A crescent wave rolls through enemies and slows them.', 'A second wave behind you, more damage, sooner.', '3 waves, more damage, sooner.'],
    curse: 'Failing Torch', curseDesc: 'Your torch light shrinks.',
  },
  strength: {
    id: 'strength', numeral: 'VIII', name: 'Strength', skill: 'Lion Leap', cd: [6, 5.3, 4.6], color: '#ffb080', hex: 0xff9a60,
    ranks: ['Your shade leaps onto an enemy and crashes down, stunning and scattering the group.', 'Wider, more damage, sooner.', 'Widest, more damage, sooner.'],
    curse: 'Giant Blood', curseDesc: 'Enemies are bigger and tougher.',
  },
  hanged: {
    id: 'hanged', numeral: 'XII', name: 'The Hanged Man', skill: 'Suspension', cd: [10, 9, 8], color: '#90f0e0', hex: 0x70f0d8,
    ranks: ['Enemies near you hang in the air for 2.5 seconds and take 50% more damage.', 'Wider, 3 seconds, sooner.', 'Widest, 3.5 seconds, sooner.'],
    curse: 'The Snare', curseDesc: 'Enemy hits slow you.',
  },
  wheel: {
    id: 'wheel', numeral: 'X', name: 'Wheel of Fortune', skill: 'Turning Blades', cd: [9, 8, 7], color: '#f2c14e', hex: 0xf2b134,
    ranks: ['Three golden blades circle you for 5 seconds.', '4 blades, more damage, sooner.', '5 blades, more damage, sooner.'],
    curse: 'Loaded Wheel', curseDesc: 'Enemies get random bursts of speed.',
  },
};

export const ALL_CARDS = Object.keys(CARDS) as CardId[];

/** Tarot card face: dark field, gold frame, numeral, symbol in the card's colour, name plate. */
export function cardCanvas(id: CardId | null, w = 200, h = 330): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const k = 2;
  c.width = w * k;
  c.height = h * k;
  const g = c.getContext('2d')!;
  g.scale(k, k);
  const gold = '#d8a94a';
  // Field.
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1d1026');
  bg.addColorStop(1, '#0a060e');
  g.fillStyle = bg;
  roundRect(g, 1, 1, w - 2, h - 2, 10);
  g.fill();
  g.strokeStyle = gold;
  g.lineWidth = 3;
  roundRect(g, 5, 5, w - 10, h - 10, 8);
  g.stroke();
  g.lineWidth = 1;
  roundRect(g, 11, 11, w - 22, h - 22, 5);
  g.stroke();
  if (!id) {
    g.fillStyle = 'rgba(216,169,74,0.25)';
    g.font = `700 ${h * 0.3}px Cinzel, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('?', w / 2, h / 2);
    return c;
  }
  const def = CARDS[id];
  // Glow behind the symbol.
  const gl = g.createRadialGradient(w / 2, h * 0.46, 4, w / 2, h * 0.46, w * 0.5);
  gl.addColorStop(0, hexA(def.color, 0.35));
  gl.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gl;
  g.fillRect(12, 12, w - 24, h - 24);
  g.fillStyle = gold;
  g.font = `700 ${h * 0.07}px Cinzel, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(def.numeral, w / 2, h * 0.09);
  g.save();
  g.translate(w / 2, h * 0.47);
  const s = w / 200;
  g.scale(s, s);
  g.strokeStyle = def.color;
  g.fillStyle = def.color;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.shadowColor = def.color;
  g.shadowBlur = 14;
  SYMBOLS[id](g, gold);
  g.restore();
  // Name plate.
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.fillRect(16, h * 0.82, w - 32, h * 0.1);
  g.strokeStyle = gold;
  g.lineWidth = 1;
  g.strokeRect(16, h * 0.82, w - 32, h * 0.1);
  g.fillStyle = '#f3e3c0';
  const fs = def.name.length > 12 ? 0.045 : 0.055;
  g.font = `700 ${h * fs}px Cinzel, serif`;
  g.fillText(def.name.toUpperCase(), w / 2, h * 0.872);
  return c;
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, points: number, inner: number): void {
  g.beginPath();
  for (let k = 0; k < points * 2; k++) {
    const a = (k / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = k % 2 ? r * inner : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

const SYMBOLS: Record<CardId, (g: CanvasRenderingContext2D, gold: string) => void> = {
  tower(g, gold) {
    g.strokeStyle = gold;
    g.beginPath();
    g.moveTo(-26, 80);
    g.lineTo(-20, -40);
    g.lineTo(20, -40);
    g.lineTo(26, 80);
    g.closePath();
    g.stroke();
    // Broken crown.
    g.beginPath();
    g.moveTo(-24, -40);
    g.lineTo(-24, -54);
    g.lineTo(-12, -54);
    g.lineTo(-12, -46);
    g.lineTo(0, -46);
    g.lineTo(4, -60);
    g.stroke();
    for (const y of [-10, 25]) {
      g.strokeRect(-6, y, 12, 16);
    }
    g.strokeStyle = g.fillStyle as string;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-70, -95);
    g.lineTo(-30, -62);
    g.lineTo(-44, -58);
    g.lineTo(8, -20);
    g.stroke();
    for (const [x, y] of [[40, -30], [52, 0], [36, 20], [-46, 10]]) {
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fill();
    }
  },
  star(g) {
    star(g, 0, -20, 58, 8, 0.38);
    g.fill();
    g.lineWidth = 2;
    for (const [x, y, r] of [[-60, -70, 10], [62, -64, 9], [-66, 30, 8], [64, 34, 10], [0, 60, 7], [-34, -86, 7], [36, -88, 6]]) {
      star(g, x, y, r, 8, 0.4);
      g.fill();
    }
    g.beginPath();
    for (let x = -70; x <= 70; x += 4) g.lineTo(x, 88 + Math.sin(x * 0.15) * 4);
    g.stroke();
  },
  death(g, gold) {
    // Scythe.
    g.strokeStyle = gold;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-50, 90);
    g.lineTo(44, -80);
    g.stroke();
    g.strokeStyle = g.fillStyle as string;
    g.beginPath();
    g.moveTo(44, -80);
    g.quadraticCurveTo(-20, -110, -70, -50);
    g.quadraticCurveTo(-20, -86, 30, -58);
    g.closePath();
    g.fill();
    // Skull.
    g.beginPath();
    g.arc(0, 20, 30, Math.PI * 0.85, Math.PI * 2.15);
    g.lineTo(14, 56);
    g.lineTo(-14, 56);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.arc(-11, 20, 7, 0, Math.PI * 2);
    g.arc(11, 20, 7, 0, Math.PI * 2);
    g.fill();
  },
  sun(g) {
    g.beginPath();
    g.arc(0, -10, 36, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 4;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const r0 = 46;
      const r1 = k % 2 ? 66 : 80;
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, -10 + Math.sin(a) * r0);
      const mid = (r0 + r1) / 2;
      g.quadraticCurveTo(Math.cos(a + 0.12) * mid, -10 + Math.sin(a + 0.12) * mid, Math.cos(a) * r1, -10 + Math.sin(a) * r1);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(-70, 92);
    g.lineTo(70, 92);
    g.stroke();
  },
  moon(g, gold) {
    g.beginPath();
    g.arc(0, -30, 44, 0, Math.PI * 2);
    g.arc(18, -40, 38, 0, Math.PI * 2, true);
    g.fill('evenodd');
    g.strokeStyle = gold;
    g.lineWidth = 3;
    for (const x of [-56, 56]) {
      g.strokeRect(x - 10, 30, 20, 50);
      g.beginPath();
      g.moveTo(x - 12, 30);
      g.lineTo(x, 16);
      g.lineTo(x + 12, 30);
      g.stroke();
    }
    for (const [x, y] of [[-20, 30], [0, 44], [22, 34]]) {
      g.beginPath();
      g.moveTo(x, y - 7);
      g.quadraticCurveTo(x + 5, y + 2, x, y + 5);
      g.quadraticCurveTo(x - 5, y + 2, x, y - 7);
      g.fill();
    }
  },
  strength(g, gold) {
    // Lemniscate above a lion's mane.
    g.strokeStyle = gold;
    g.lineWidth = 4;
    g.beginPath();
    for (let t = 0; t <= Math.PI * 2 + 0.01; t += 0.05) {
      const d = 1 + Math.sin(t) ** 2;
      g.lineTo((36 * Math.cos(t)) / d, -78 + (36 * Math.sin(t) * Math.cos(t)) / d);
    }
    g.stroke();
    g.strokeStyle = g.fillStyle as string;
    star(g, 0, 10, 66, 14, 0.75);
    g.stroke();
    g.beginPath();
    g.arc(0, 12, 32, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(-11, 6, 4, 0, Math.PI * 2);
    g.arc(11, 6, 4, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(-8, 22);
    g.lineTo(0, 30);
    g.lineTo(8, 22);
    g.stroke();
  },
  hanged(g, gold) {
    g.strokeStyle = gold;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-50, -86);
    g.lineTo(50, -86);
    g.moveTo(-40, -86);
    g.lineTo(-40, 90);
    g.moveTo(40, -86);
    g.lineTo(40, 90);
    g.stroke();
    g.strokeStyle = g.fillStyle as string;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, -86);
    g.lineTo(0, -56);
    // Figure upside down: legs crossed, body, head below.
    g.moveTo(0, -56);
    g.lineTo(0, 10);
    g.moveTo(0, -40);
    g.lineTo(-16, -56);
    g.moveTo(0, -14);
    g.lineTo(-20, 0);
    g.moveTo(0, -14);
    g.lineTo(20, 0);
    g.stroke();
    g.beginPath();
    g.arc(0, 24, 12, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 24, 24, 0, Math.PI * 2);
    g.stroke();
  },
  wheel(g, gold) {
    g.beginPath();
    g.arc(0, 0, 70, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 52, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 12, 0, Math.PI * 2);
    g.fill();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
      g.lineTo(Math.cos(a) * 52, Math.sin(a) * 52);
      g.stroke();
    }
    g.fillStyle = gold;
    g.shadowBlur = 0;
    g.font = '700 14px Cinzel, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    'TARO'.split('').forEach((ch, k) => {
      const a = (k / 4) * Math.PI * 2 - Math.PI / 2;
      g.fillText(ch, Math.cos(a) * 61, Math.sin(a) * 61);
    });
  },
};
