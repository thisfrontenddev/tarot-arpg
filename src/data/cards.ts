/**
 * Every Major Arcana card in one place. One entry = one skill + one level theme.
 * To add a card: add an id to CardId, then one entry to CARDS. Skills are built from
 * GameScene primitives (telegraph, damageInCircle, startDash, spawnPlayerProjectile...).
 */
import Phaser from 'phaser';
import type { GameScene } from '../scenes/GameScene';
import type { EnemyKind } from '../game/enemies';
import type { GenParams } from '../gen/levelgen';

export type CardId = 'tower' | 'star' | 'moon' | 'death' | 'chariot' | 'hanged';

export type PropKind =
  | 'rubble' | 'column' | 'brick'
  | 'grass' | 'flower' | 'bush'
  | 'fern' | 'mushroom' | 'tree'
  | 'tomb' | 'cross' | 'bones' | 'deadtree'
  | 'pebble' | 'crack' | 'boulder'
  | 'reed' | 'lily' | 'mangrove'
  | 'rune' | 'shard';

export interface Palette {
  wall: number;
  wall2: number;
  floor: number;
  floor2: number;
  rim: number;
  prop: number;
  prop2: number;
  accent: number;
}

export interface ThemeDef {
  name: string;
  blurb: string;
  palette: Palette;
  gen: Partial<GenParams>;
  floorProps: PropKind[];
  floorPropSpacing: number;
  wallProps: PropKind[];
  wallPropSpacing: number;
  enemyMix: Partial<Record<EnemyKind, number>>;
  /** Number of enemy packs (2-4 enemies each) on level 1; +1 per later level. */
  packs: number;
  hazards: {
    rockfall?: boolean;
    fogRadius?: number;
    ambush?: boolean;
    revive?: boolean;
    slowPools?: number;
    stars?: boolean;
  };
}

export interface Aim {
  x: number;
  y: number;
}

export interface CardDef {
  id: CardId;
  name: string;
  number: number;
  color: number;
  skill: string;
  skillText: string;
  cooldown: number;
  theme: ThemeDef;
  cast: (s: GameScene, aim: Aim) => void;
  /** Draws the card symbol centred on (0,0), about `size` px across. */
  drawSymbol: (g: Phaser.GameObjects.Graphics, size: number) => void;
}

export const INK = 0x1d1418;
export const BONE = 0xf1e4c3;
export const GOLD = 0xf2b134;
export const RED = 0xe4472c;
export const BLUE = 0x6b8ff2;

export function roman(n: number): string {
  const m: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of m) while (n >= v) { s += r; n -= v; }
  return s || '0';
}

function starPoints(cx: number, cy: number, R: number, r: number, n: number): Phaser.Types.Math.Vector2Like[] {
  return Array.from({ length: n * 2 }, (_, i) => {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const d = i % 2 ? r : R;
    return { x: cx + d * Math.cos(a), y: cy + d * Math.sin(a) };
  });
}

export const CARDS: CardDef[] = [
  {
    id: 'tower',
    name: 'The Tower',
    number: 16,
    color: 0xe4472c,
    skill: 'Lightning',
    skillText: 'Lightning strikes the cursor after 0.6 s. Big area, big damage.',
    cooldown: 5,
    theme: {
      name: 'Crumbling Ruins',
      blurb: 'Broken halls. Rocks fall from above.',
      palette: { wall: 0x2e2a2f, wall2: 0x423b40, floor: 0x7a6f66, floor2: 0x8c8176, rim: 0xc9b9a0, prop: 0x5b534f, prop2: 0xa89a88, accent: 0xe4472c },
      gen: { fill: 0.49, caIters: 5, noiseScale: 0.08 },
      floorProps: ['rubble', 'brick', 'column', 'crack'],
      floorPropSpacing: 70,
      wallProps: ['column', 'rubble', 'boulder'],
      wallPropSpacing: 46,
      enemyMix: { husk: 5, archer: 3, charger: 1 },
      packs: 7,
      hazards: { rockfall: true },
    },
    cast(s, aim) {
      const p = s.clampRange(aim, 520);
      s.telegraph(p.x, p.y, 110, 0.6, GOLD, () => {
        s.fxLightning(p.x, p.y, 110);
        s.damageInCircle(p.x, p.y, 110, 45, 220);
        s.shake(0.012, 180);
        s.hitStop(0.05);
      });
    },
    drawSymbol(g, s) {
      g.fillStyle(INK);
      g.fillRect(-s * 0.18, -s * 0.28, s * 0.36, s * 0.7);
      for (let k = 0; k < 3; k++) g.fillRect(-s * 0.2 + k * s * 0.15, -s * 0.38, s * 0.1, s * 0.12);
      g.fillStyle(BONE);
      g.fillRect(-s * 0.05, -s * 0.12, s * 0.1, s * 0.14);
      g.fillStyle(GOLD);
      g.lineStyle(2, INK);
      const bolt = [
        { x: s * 0.2, y: -s * 0.48 }, { x: -s * 0.02, y: -s * 0.08 }, { x: s * 0.12, y: -s * 0.08 },
        { x: -s * 0.12, y: s * 0.34 }, { x: s * 0.04, y: -s * 0.0 }, { x: -s * 0.1, y: -s * 0.0 },
      ];
      g.fillPoints(bolt, true);
      g.strokePoints(bolt, true);
    },
  },
  {
    id: 'star',
    name: 'The Star',
    number: 17,
    color: 0x6b8ff2,
    skill: 'Homing Stars',
    skillText: 'Throw 5 stars that seek the nearest enemies.',
    cooldown: 4,
    theme: {
      name: 'Night Meadow',
      blurb: 'Wide open fields under the stars. More archers.',
      palette: { wall: 0x121a33, wall2: 0x1c2748, floor: 0x2f4a3f, floor2: 0x3b5a4a, rim: 0x9fb8e8, prop: 0x5b8a5a, prop2: 0xf1e4c3, accent: 0x6b8ff2 },
      gen: { fill: 0.37, cols: 110, rows: 80, caIters: 5, noiseScale: 0.05 },
      floorProps: ['grass', 'grass', 'flower', 'pebble'],
      floorPropSpacing: 38,
      wallProps: ['bush', 'bush', 'tree'],
      wallPropSpacing: 44,
      enemyMix: { archer: 6, husk: 3 },
      packs: 8,
      hazards: { stars: true },
    },
    cast(s, aim) {
      const base = Math.atan2(aim.y - s.player.y, aim.x - s.player.x);
      for (let k = 0; k < 5; k++) {
        const a = base + (k - 2) * 0.45;
        s.spawnPlayerProjectile({ x: s.player.x, y: s.player.y, angle: a, speed: 360, dmg: 14, r: 9, life: 2.6, homing: 7, tex: 'p-star' });
      }
    },
    drawSymbol(g, s) {
      g.fillStyle(GOLD);
      g.lineStyle(2, INK);
      const big = starPoints(0, 0, s * 0.42, s * 0.17, 8);
      g.fillPoints(big, true);
      g.strokePoints(big, true);
      g.fillStyle(0x6b8ff2);
      for (const [x, y] of [[-0.36, -0.36], [0.38, -0.3], [0.34, 0.38], [-0.38, 0.32]]) {
        g.fillPoints(starPoints(x * s, y * s, s * 0.08, s * 0.03, 4), true);
      }
    },
  },
  {
    id: 'moon',
    name: 'The Moon',
    number: 18,
    color: 0x9b7fd1,
    skill: 'Decoy',
    skillText: 'Drop a decoy that enemies chase, and turn invisible for 2 s.',
    cooldown: 9,
    theme: {
      name: 'Foggy Forest',
      blurb: 'Thick fog limits your sight. Enemies lie in ambush.',
      palette: { wall: 0x0f1f1a, wall2: 0x173129, floor: 0x3c4a3a, floor2: 0x4a5a45, rim: 0x7fa58a, prop: 0x2a4a35, prop2: 0xb9a6d9, accent: 0x9b7fd1 },
      gen: { fill: 0.5, caIters: 4, noiseScale: 0.09 },
      floorProps: ['fern', 'mushroom', 'fern', 'pebble'],
      floorPropSpacing: 48,
      wallProps: ['tree', 'tree', 'bush'],
      wallPropSpacing: 34,
      enemyMix: { stalker: 5, husk: 3, archer: 1 },
      packs: 7,
      hazards: { fogRadius: 260, ambush: true },
    },
    cast(s) {
      s.spawnDecoy(s.player.x, s.player.y, 4);
      s.setInvisible(2);
    },
    drawSymbol(g, s) {
      g.fillStyle(0x9b7fd1);
      g.fillCircle(0, 0, s * 0.36);
      g.fillStyle(BONE);
      g.fillCircle(s * 0.15, -s * 0.07, s * 0.31);
      g.lineStyle(2, INK);
      g.strokeCircle(0, 0, s * 0.36);
      g.fillStyle(INK);
      for (let k = 0; k < 5; k++) g.fillCircle(-s * 0.4 + k * s * 0.2, s * 0.46, s * 0.025);
    },
  },
  {
    id: 'death',
    name: 'Death',
    number: 13,
    color: 0x8a8f8c,
    skill: 'Reaping Dash',
    skillText: 'Dash through enemies. Executes any under 20% health.',
    cooldown: 6,
    theme: {
      name: 'Graveyard',
      blurb: 'Tombs and dead trees. The slain rise once unless executed.',
      palette: { wall: 0x1b1a22, wall2: 0x28262f, floor: 0x4b4a45, floor2: 0x58564e, rim: 0xa7a89a, prop: 0x77776e, prop2: 0xcfd2c4, accent: 0x9dffc0 },
      gen: { fill: 0.46, caIters: 5, noiseScale: 0.07 },
      floorProps: ['tomb', 'cross', 'bones', 'tomb', 'pebble'],
      floorPropSpacing: 64,
      wallProps: ['deadtree', 'boulder', 'boulder'],
      wallPropSpacing: 64,
      enemyMix: { husk: 6, archer: 2 },
      packs: 7,
      hazards: { revive: true },
    },
    cast(s, aim) {
      const dx = aim.x - s.player.x;
      const dy = aim.y - s.player.y;
      const len = Math.hypot(dx, dy) || 1;
      s.startDash({
        dirX: dx / len, dirY: dy / len, speed: 1300, duration: 0.2, tint: 0x9dffc0,
        onTouch: (e) => {
          if (e.corpse) { s.executeEnemy(e); return; }
          s.damageEnemy(e, 15, 0, 0);
          if (!e.dead && e.kind !== 'boss' && e.hp <= e.maxHp * 0.2) s.executeEnemy(e);
        },
      });
    },
    drawSymbol(g, s) {
      g.fillStyle(INK);
      g.fillCircle(0, -s * 0.08, s * 0.3);
      g.fillRect(-s * 0.17, s * 0.1, s * 0.34, s * 0.2);
      g.fillStyle(BONE);
      g.fillCircle(-s * 0.11, -s * 0.08, s * 0.08);
      g.fillCircle(s * 0.11, -s * 0.08, s * 0.08);
      g.fillTriangle(0, s * 0.02, -s * 0.04, s * 0.1, s * 0.04, s * 0.1);
      for (let k = 0; k < 3; k++) g.fillRect(-s * 0.12 + k * s * 0.09, s * 0.2, s * 0.05, s * 0.1);
    },
  },
  {
    id: 'chariot',
    name: 'The Chariot',
    number: 7,
    color: 0xf2b134,
    skill: 'Charge',
    skillText: 'Charge forward and knock enemies back hard.',
    cooldown: 6,
    theme: {
      name: 'Winding Canyon',
      blurb: 'One long, twisting gorge. Enemies charge fast.',
      palette: { wall: 0x3a1e14, wall2: 0x552b1a, floor: 0xa86a3e, floor2: 0xb87a4a, rim: 0xf0c890, prop: 0x7a4428, prop2: 0xe0a070, accent: 0xf2b134 },
      gen: { mode: 'canyon', cols: 170, rows: 56, canyonWidth: [3.5, 6.5] },
      floorProps: ['pebble', 'crack', 'pebble', 'rubble'],
      floorPropSpacing: 56,
      wallProps: ['boulder', 'boulder', 'rubble'],
      wallPropSpacing: 40,
      enemyMix: { charger: 5, husk: 3, archer: 2 },
      packs: 8,
      hazards: {},
    },
    cast(s, aim) {
      const dx = aim.x - s.player.x;
      const dy = aim.y - s.player.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      s.startDash({
        dirX: nx, dirY: ny, speed: 700, duration: 0.38, tint: GOLD,
        onTouch: (e) => {
          s.damageEnemy(e, 22, nx * 700, ny * 700);
          s.shake(0.006, 90);
        },
      });
    },
    drawSymbol(g, s) {
      g.lineStyle(3, INK);
      g.strokeCircle(0, 0, s * 0.34);
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        g.lineBetween(Math.cos(a) * s * 0.08, Math.sin(a) * s * 0.08, Math.cos(a) * s * 0.34, Math.sin(a) * s * 0.34);
      }
      g.fillStyle(GOLD);
      g.fillCircle(0, 0, s * 0.1);
      g.strokeCircle(0, 0, s * 0.1);
      g.fillStyle(INK);
      g.fillTriangle(-s * 0.46, -s * 0.44, -s * 0.3, -s * 0.44, -s * 0.38, -s * 0.3);
      g.fillTriangle(s * 0.46, -s * 0.44, s * 0.3, -s * 0.44, s * 0.38, -s * 0.3);
    },
  },
  {
    id: 'hanged',
    name: 'The Hanged Man',
    number: 12,
    color: 0x4fb0a0,
    skill: 'Time Stop',
    skillText: 'Freeze time in a circle for 2 s. Enemies and bullets stop.',
    cooldown: 9,
    theme: {
      name: 'Still Swamp',
      blurb: 'Murky pools slow every step, yours and theirs.',
      palette: { wall: 0x16201a, wall2: 0x223126, floor: 0x4f5a3a, floor2: 0x5d6844, rim: 0x9ab07a, prop: 0x3e6a4a, prop2: 0x7fb59a, accent: 0x4fb0a0 },
      gen: { fill: 0.44, caIters: 5, noiseScale: 0.06, cols: 105, rows: 78 },
      floorProps: ['reed', 'lily', 'grass', 'reed'],
      floorPropSpacing: 46,
      wallProps: ['mangrove', 'mangrove', 'bush'],
      wallPropSpacing: 40,
      enemyMix: { husk: 4, archer: 4, charger: 1 },
      packs: 7,
      hazards: { slowPools: 14 },
    },
    cast(s, aim) {
      const p = s.clampRange(aim, 460);
      s.addFreezeZone(p.x, p.y, 150, 2);
    },
    drawSymbol(g, s) {
      g.lineStyle(3, INK);
      g.lineBetween(-s * 0.32, -s * 0.42, s * 0.32, -s * 0.42);
      g.lineBetween(-s * 0.28, -s * 0.42, -s * 0.28, s * 0.46);
      g.lineBetween(s * 0.05, -s * 0.42, s * 0.05, -s * 0.28);
      g.lineBetween(s * 0.05, -s * 0.28, s * 0.05, s * 0.12);
      g.lineBetween(s * 0.05, -s * 0.2, -s * 0.08, -s * 0.02);
      g.lineBetween(s * 0.05, -s * 0.2, s * 0.18, -s * 0.02);
      g.lineBetween(s * 0.05, -s * 0.28, s * 0.18, -s * 0.38);
      g.fillStyle(GOLD);
      g.fillCircle(s * 0.05, s * 0.24, s * 0.14);
      g.fillStyle(INK);
      g.fillCircle(s * 0.05, s * 0.22, s * 0.08);
    },
  },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c])) as Record<CardId, CardDef>;

/** The boss arena borrows the palette of the last card picked. */
export function bossTheme(from: ThemeDef): ThemeDef {
  return {
    name: 'The World',
    blurb: `The World waits in an arena of ${from.name.toLowerCase()}.`,
    palette: from.palette,
    gen: { mode: 'arena', cols: 72, rows: 72, arenaRadius: 27 },
    floorProps: ['rune', 'shard', ...from.floorProps.slice(0, 2)],
    floorPropSpacing: 80,
    wallProps: from.wallProps,
    wallPropSpacing: 44,
    enemyMix: {},
    packs: 0,
    hazards: {},
  };
}

export const WORLD_SYMBOL = (g: Phaser.GameObjects.Graphics, s: number) => {
  g.lineStyle(5, 0x4f9a5a);
  g.strokeEllipse(0, 0, s * 0.62, s * 0.86);
  g.fillStyle(INK);
  g.fillCircle(0, -s * 0.16, s * 0.07);
  g.lineStyle(3, INK);
  g.lineBetween(0, -s * 0.08, 0, s * 0.14);
  g.lineBetween(0, s * 0.14, -s * 0.08, s * 0.28);
  g.lineBetween(0, s * 0.14, s * 0.08, s * 0.28);
  g.lineBetween(-s * 0.12, -s * 0.02, s * 0.12, -s * 0.02);
};
