/**
 * The six Major Arcana. One entry = one skill + one domain (look, generator, enemies, trial)
 * + three reading fragments (Past, Present, Future).
 * Skills are built from GameScene primitives and scale with `pw` (upgrades, reversed).
 */
import Phaser from 'phaser';
import type { GameScene } from '../scenes/GameScene';
import type { GenParams } from '../gen/dungeon';
import type { WorldLook } from '../world/world';
import type { EnemyKind } from '../game/enemies';

export type CardId = 'tower' | 'star' | 'moon' | 'death' | 'chariot' | 'hanged';
export type TrialId = CardId;

export interface Power {
  /** Damage / size multiplier. 1 upright level 1. */
  mul: number;
  reversed: boolean;
  level: number;
}

export interface CardDef {
  id: CardId;
  name: string;
  number: number;
  color: number;
  skill: string;
  skillText: string;
  cooldown: number;
  domain: string;
  trialText: string;
  trialReversed: string;
  look: WorldLook;
  gen: Partial<GenParams>;
  /** Pack sprite base names per enemy kind. */
  sprites: Partial<Record<EnemyKind, string>>;
  mix: Partial<Record<EnemyKind, number>>;
  packs: number;
  reading: [string, string, string];
  cast: (s: GameScene, aim: { x: number; y: number }, pw: Power) => void;
  drawSymbol: (g: Phaser.GameObjects.Graphics, size: number) => void;
}

export const INK = 0x1d1418;
export const BONE = 0xf1e4c3;
export const GOLD = 0xf2b134;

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

const look = (o: Partial<WorldLook>): WorldLook => ({
  floorTint: 0xffffff, wallTint: 0xffffff, topTint: 0xffffff, ambient: 0x3a3346, torchColor: 0xff9a40, torchRate: 0.22,
  banners: ['wall_banner_red', 'wall_banner_blue'], ...o,
});

export const CARDS: CardDef[] = [
  {
    id: 'tower', name: 'The Tower', number: 16, color: 0xe4472c,
    skill: 'Lightning', skillText: 'Lightning strikes the cursor after 0.5 s. Wide area, heavy damage.', cooldown: 5,
    domain: 'The Falling Keep', trialText: 'The keep collapses behind you. Outrun it to the exit.',
    trialReversed: 'It collapses faster, and rocks fall from the ceiling.',
    look: look({ floorTint: 0xe8d8d0, wallTint: 0xf0d8d0, ambient: 0x3a2c30, torchColor: 0xff7a3a, banners: ['wall_banner_red'] }),
    gen: { mode: 'cave', fill: 0.47, cols: 70, rows: 50 },
    sprites: { husk: 'skelet', caster: 'orc_shaman', charger: 'chort' },
    mix: { husk: 5, caster: 2, charger: 1 }, packs: 6,
    reading: ['Your past was struck down in a single night, and you never built on those ruins.', 'Now, everything you lean on is cracking.', 'What falls next will set you free.'],
    cast(s, aim, pw) {
      const p = s.clampRange(aim, 150);
      const r = 34 * (0.85 + 0.15 * pw.mul);
      s.telegraph(p.x, p.y, r, 0.5, GOLD, () => {
        s.fxLightning(p.x, p.y, r);
        s.damageInCircle(p.x, p.y, r, Math.round(40 * pw.mul), 90);
        s.shake(0.01, 160);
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
      const bolt = [
        { x: s * 0.2, y: -s * 0.48 }, { x: -s * 0.02, y: -s * 0.08 }, { x: s * 0.12, y: -s * 0.08 },
        { x: -s * 0.12, y: s * 0.34 }, { x: s * 0.04, y: 0 }, { x: -s * 0.1, y: 0 },
      ];
      g.fillPoints(bolt, true);
    },
  },
  {
    id: 'star', name: 'The Star', number: 17, color: 0x6b8ff2,
    skill: 'Homing Stars', skillText: 'Throw 5 stars that seek the nearest enemies.', cooldown: 4,
    domain: 'The Night Garden', trialText: 'Stars fall. Catch them before they burn out: each one heals and empowers you.',
    trialReversed: 'More stars are needed, and a falling star burns whoever stands under it.',
    look: look({ floorTint: 0xc0c8ff, wallTint: 0xc8d0ff, topTint: 0xd0d8ff, ambient: 0x262a48, torchColor: 0x9fc0ff, torchRate: 0.14, banners: ['wall_banner_blue'] }),
    gen: { mode: 'cave', fill: 0.42, cols: 66, rows: 52 },
    sprites: { husk: 'goblin', caster: 'orc_shaman', stalker: 'imp' },
    mix: { caster: 4, husk: 4, stalker: 1 }, packs: 6,
    reading: ['Long ago, you followed a light no one else could see.', 'Today you are healing, slowly, under an open sky.', 'Hope will find you, and it will not ask permission.'],
    cast(s, aim, pw) {
      const base = Math.atan2(aim.y - s.player.y, aim.x - s.player.x);
      const n = pw.level >= 2 ? 7 : 5;
      for (let k = 0; k < n; k++) {
        const a = base + (k - (n - 1) / 2) * 0.42;
        s.spawnPlayerProjectile({ x: s.player.x, y: s.player.y - 8, angle: a, speed: 120, dmg: Math.round(13 * pw.mul), r: 4, life: 2.6, homing: 7, tex: 'pstar', light: 0xffe080 });
      }
    },
    drawSymbol(g, s) {
      g.fillStyle(GOLD);
      g.fillPoints(starPoints(0, 0, s * 0.42, s * 0.17, 8), true);
      g.fillStyle(0x6b8ff2);
      for (const [x, y] of [[-0.36, -0.36], [0.38, -0.3], [0.34, 0.38], [-0.38, 0.32]]) g.fillPoints(starPoints(x * s, y * s, s * 0.09, s * 0.035, 4), true);
    },
  },
  {
    id: 'moon', name: 'The Moon', number: 18, color: 0x9b7fd1,
    skill: 'Decoy', skillText: 'Drop a decoy that enemies chase, and turn invisible for 2 s.', cooldown: 9,
    domain: 'The Drowned Dark', trialText: 'Darkness. Light 3 lanterns to open the exit while things hunt you.',
    trialReversed: 'Four lanterns, and the hunters come faster.',
    look: look({ floorTint: 0xb8b0d8, wallTint: 0xb8b0e0, ambient: 0x0e0c18, torchColor: 0xb890ff, torchRate: 0, banners: [] }),
    gen: { mode: 'cave', fill: 0.49, cols: 66, rows: 52 },
    sprites: { husk: 'wogol', stalker: 'imp', caster: 'necromancer' },
    mix: { stalker: 4, husk: 3, caster: 1 }, packs: 5,
    reading: ['You came from a place of half-truths and long shadows.', 'Now, nothing is what it seems, not even you.', 'Trust your instincts: the path only shows itself at night.'],
    cast(s, _aim, pw) {
      s.spawnDecoy(s.player.x, s.player.y, 4 * (0.75 + 0.25 * pw.mul));
      s.setInvisible(2 * (0.8 + 0.2 * pw.mul));
    },
    drawSymbol(g, s) {
      g.fillStyle(0x9b7fd1);
      g.fillCircle(0, 0, s * 0.36);
      g.fillStyle(BONE);
      g.fillCircle(s * 0.15, -s * 0.07, s * 0.31);
      g.fillStyle(0x9b7fd1);
      for (let k = 0; k < 5; k++) g.fillCircle(-s * 0.4 + k * s * 0.2, s * 0.46, s * 0.03);
    },
  },
  {
    id: 'death', name: 'Death', number: 13, color: 0x8a8f8c,
    skill: 'Reaping Dash', skillText: 'Dash through enemies. Executes any under 25% health, and any corpse.', cooldown: 5,
    domain: 'The Ossuary', trialText: 'The slain rise again. Execute 8 of them: strike a corpse before it stands.',
    trialReversed: 'Execute 10, and corpses rise sooner.',
    look: look({ floorTint: 0xc0d0c0, wallTint: 0xc8d8c8, ambient: 0x222a26, torchColor: 0x7dffa0, banners: ['wall_banner_green'] }),
    gen: { mode: 'cave', fill: 0.46, cols: 64, rows: 50 },
    sprites: { husk: 'skelet', caster: 'necromancer', charger: 'big_zombie' },
    mix: { husk: 6, caster: 2, charger: 1 }, packs: 7,
    reading: ['Something in you ended a long time ago.', 'You are shedding a life you have outgrown.', 'An ending waits, and behind it, a door.'],
    cast(s, aim, pw) {
      const dx = aim.x - s.player.x;
      const dy = aim.y - s.player.y;
      const len = Math.hypot(dx, dy) || 1;
      s.startDash({
        dirX: dx / len, dirY: dy / len, speed: 420, duration: 0.2, tint: 0x9dffc0,
        onTouch: (e) => {
          if (e.corpse) { s.executeEnemy(e); return; }
          s.damageEnemy(e, Math.round(14 * pw.mul), 0, 0);
          if (!e.dead && e.kind !== 'boss' && e.kind !== 'champion' && e.hp <= e.maxHp * (0.2 + 0.05 * pw.mul)) s.executeEnemy(e);
        },
      });
    },
    drawSymbol(g, s) {
      g.fillStyle(BONE);
      g.fillCircle(0, -s * 0.08, s * 0.3);
      g.fillRect(-s * 0.17, s * 0.1, s * 0.34, s * 0.2);
      g.fillStyle(INK);
      g.fillCircle(-s * 0.11, -s * 0.08, s * 0.08);
      g.fillCircle(s * 0.11, -s * 0.08, s * 0.08);
      g.fillTriangle(0, s * 0.02, -s * 0.04, s * 0.1, s * 0.04, s * 0.1);
      for (let k = 0; k < 3; k++) g.fillRect(-s * 0.12 + k * s * 0.09, s * 0.2, s * 0.04, s * 0.1);
    },
  },
  {
    id: 'chariot', name: 'The Chariot', number: 7, color: 0xf2b134,
    skill: 'Charge', skillText: 'Charge forward, knocking enemies far back.', cooldown: 5,
    domain: 'The Long Road', trialText: 'A champion hunts you down a long gorge. Reach the far end.',
    trialReversed: 'The champion is faster and never tires.',
    look: look({ floorTint: 0xffd8b0, wallTint: 0xffd0a8, ambient: 0x3a2a22, torchColor: 0xffb050, banners: ['wall_banner_yellow'] }),
    gen: { mode: 'canyon', cols: 120, rows: 40, canyonWidth: [2.4, 3.8] },
    sprites: { husk: 'orc_warrior', charger: 'masked_orc', caster: 'orc_shaman', champion: 'ogre' },
    mix: { charger: 4, husk: 3, caster: 2 }, packs: 6,
    reading: ['You once won by willpower alone, and never stopped to rest.', 'Now you are pulled two ways and must hold the reins.', 'You will get where you are going, if you do not let go.'],
    cast(s, aim, pw) {
      const dx = aim.x - s.player.x;
      const dy = aim.y - s.player.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      s.startDash({
        dirX: nx, dirY: ny, speed: 230, duration: 0.36, tint: GOLD,
        onTouch: (e) => {
          s.damageEnemy(e, Math.round(20 * pw.mul), nx * 240, ny * 240);
          s.shake(0.005, 80);
        },
      });
    },
    drawSymbol(g, s) {
      g.lineStyle(Math.max(2, s * 0.07), GOLD);
      g.strokeCircle(0, 0, s * 0.34);
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        g.lineBetween(Math.cos(a) * s * 0.08, Math.sin(a) * s * 0.08, Math.cos(a) * s * 0.34, Math.sin(a) * s * 0.34);
      }
      g.fillStyle(GOLD);
      g.fillCircle(0, 0, s * 0.1);
      g.fillTriangle(-s * 0.46, -s * 0.44, -s * 0.3, -s * 0.44, -s * 0.38, -s * 0.3);
      g.fillTriangle(s * 0.46, -s * 0.44, s * 0.3, -s * 0.44, s * 0.38, -s * 0.3);
    },
  },
  {
    id: 'hanged', name: 'The Hanged Man', number: 12, color: 0x4fb0a0,
    skill: 'Time Stop', skillText: 'Freeze time in a circle for 2 s. Enemies and bullets stop.', cooldown: 8,
    domain: 'The Still Mire', trialText: 'Time stops every few seconds. Only you can move. Break 3 seals, only while time is still.',
    trialReversed: 'The stillness is shorter, and the seals are harder.',
    look: look({ floorTint: 0xb0d8c8, wallTint: 0xb8e0d0, ambient: 0x1e2e2c, torchColor: 0x60e0d0, banners: ['wall_banner_green', 'wall_banner_blue'] }),
    gen: { mode: 'cave', fill: 0.44, cols: 64, rows: 52 },
    sprites: { husk: 'swampy', caster: 'orc_shaman', charger: 'muddy', stalker: 'tiny_zombie' },
    mix: { husk: 4, caster: 3, charger: 1, stalker: 1 }, packs: 6,
    reading: ['You once gave up everything to see the world differently.', 'Now you wait, and the waiting is the lesson.', 'Let go, and the world will turn the right way up.'],
    cast(s, aim, pw) {
      const p = s.clampRange(aim, 140);
      s.addFreezeZone(p.x, p.y, 46 * (0.85 + 0.15 * pw.mul), 2 * (0.8 + 0.2 * pw.mul));
    },
    drawSymbol(g, s) {
      g.lineStyle(Math.max(2, s * 0.07), 0x4fb0a0);
      g.lineBetween(-s * 0.32, -s * 0.42, s * 0.32, -s * 0.42);
      g.lineBetween(-s * 0.28, -s * 0.42, -s * 0.28, s * 0.46);
      g.lineBetween(s * 0.05, -s * 0.42, s * 0.05, s * 0.12);
      g.lineBetween(s * 0.05, -s * 0.2, -s * 0.08, -s * 0.02);
      g.lineBetween(s * 0.05, -s * 0.2, s * 0.18, -s * 0.02);
      g.fillStyle(GOLD);
      g.fillCircle(s * 0.05, s * 0.24, s * 0.14);
      g.fillStyle(INK);
      g.fillCircle(s * 0.05, s * 0.22, s * 0.07);
    },
  },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c])) as Record<CardId, CardDef>;

export const WORLD_LOOK: WorldLook = look({
  floorTint: 0xe0d0f0, wallTint: 0xd8c8f0, ambient: 0x2a2036, torchColor: 0xf2b134, torchRate: 0.3, banners: ['wall_banner_yellow', 'wall_banner_green'],
});

export const drawWorldSymbol = (g: Phaser.GameObjects.Graphics, s: number): void => {
  g.lineStyle(Math.max(2, s * 0.08), 0x5fae6a);
  g.strokeEllipse(0, 0, s * 0.62, s * 0.86);
  g.fillStyle(BONE);
  g.fillCircle(0, -s * 0.16, s * 0.07);
  g.lineStyle(Math.max(1, s * 0.05), BONE);
  g.lineBetween(0, -s * 0.08, 0, s * 0.14);
  g.lineBetween(0, s * 0.14, -s * 0.08, s * 0.28);
  g.lineBetween(0, s * 0.14, s * 0.08, s * 0.28);
  g.lineBetween(-s * 0.12, -s * 0.02, s * 0.12, -s * 0.02);
};

export const drawFoolSymbol = (g: Phaser.GameObjects.Graphics, s: number): void => {
  g.fillStyle(GOLD);
  g.fillCircle(s * 0.22, -s * 0.3, s * 0.1);
  g.fillStyle(BONE);
  g.fillCircle(-s * 0.02, -s * 0.18, s * 0.09);
  g.lineStyle(Math.max(1, s * 0.05), BONE);
  g.lineBetween(-s * 0.02, -s * 0.1, -s * 0.02, s * 0.14);
  g.lineBetween(-s * 0.02, s * 0.14, -s * 0.14, s * 0.32);
  g.lineBetween(-s * 0.02, s * 0.14, s * 0.12, s * 0.3);
  g.lineBetween(-s * 0.02, -s * 0.02, s * 0.2, -s * 0.12);
  g.lineBetween(s * 0.2, -s * 0.12, s * 0.2, -s * 0.36);
  g.lineStyle(Math.max(1, s * 0.04), 0x8a7090);
  g.lineBetween(-s * 0.4, s * 0.38, s * 0.4, s * 0.38);
};
