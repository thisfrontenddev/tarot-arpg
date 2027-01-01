import Phaser from 'phaser';
import { CARD_BY_ID, GOLD } from '../data/cards';
import { BOSS_LEVEL, REGULAR_LEVELS, run, SKILL_KEYS } from '../run';
import type { GameScene } from '../scenes/GameScene';
import type { Enemy } from '../game/enemies';
import { makeCardFace, SERIF } from './cardFace';

interface SlotView {
  face: Phaser.GameObjects.Container;
  cdG: Phaser.GameObjects.Graphics;
  cdText: Phaser.GameObjects.Text;
  label: Phaser.GameObjects.Text;
  key: Phaser.GameObjects.Text;
}

const W = 1280;
const H = 720;
const SLOT_W = 66;
const SLOT_H = 100;
const slotX = (i: number) => W / 2 + (i - 1) * 90;
const SLOT_Y = H - 76;

export class Hud {
  private hpG: Phaser.GameObjects.Graphics;
  private hpText: Phaser.GameObjects.Text;
  private levelText: Phaser.GameObjects.Text;
  private foesText: Phaser.GameObjects.Text;
  private msgText: Phaser.GameObjects.Text;
  private bigText: Phaser.GameObjects.Text;
  private subText: Phaser.GameObjects.Text;
  private dodgeG: Phaser.GameObjects.Graphics;
  private arrowG: Phaser.GameObjects.Graphics;
  private bossG: Phaser.GameObjects.Graphics;
  private bossText: Phaser.GameObjects.Text;
  private flash: Phaser.GameObjects.Rectangle;
  private slots: SlotView[] = [];
  private boss: Enemy | null = null;
  private msgT = 0;

  constructor(private s: GameScene) {
    const fix = <T extends Phaser.GameObjects.GameObject & { setScrollFactor: (v: number) => T; setDepth: (v: number) => T }>(o: T, d = 100) =>
      o.setScrollFactor(0).setDepth(d);
    const text = (x: number, y: number, t: string, size: number, color = '#f3ead8') =>
      fix(s.add.text(x, y, t, { fontFamily: SERIF, fontSize: `${size}px`, color, stroke: '#120a16', strokeThickness: 4 }));

    this.flash = fix(s.add.rectangle(0, 0, W, H, 0xe4472c, 0).setOrigin(0), 99);
    this.hpG = fix(s.add.graphics());
    this.hpText = text(30, 21, '', 15);
    this.levelText = text(W / 2, 14, '', 18).setOrigin(0.5, 0);
    this.foesText = text(W - 20, 16, '', 16).setOrigin(1, 0);
    this.msgText = text(W / 2, H - 170, '', 22, '#9dffc0').setOrigin(0.5);
    this.bigText = text(W / 2, H / 2 - 120, '', 44, '#f1e4c3').setOrigin(0.5).setAlpha(0);
    this.subText = text(W / 2, H / 2 - 74, '', 20, '#d6c6cf').setOrigin(0.5).setAlpha(0);
    this.dodgeG = fix(s.add.graphics());
    text(slotX(0) - 88, SLOT_Y + 28, 'SPACE', 11, '#d6c6cf').setOrigin(0.5);
    this.arrowG = fix(s.add.graphics());
    this.bossG = fix(s.add.graphics());
    this.bossText = text(W / 2, 48, '', 16, '#f1e4c3').setOrigin(0.5, 0);
    text(20, H - 24, 'WASD move · click attack · SPACE dodge · Q E R cards · F1 debug', 12, '#8a7090');
    this.refreshSlots();
  }

  refreshSlots(): void {
    for (const v of this.slots) {
      v.face.destroy();
      v.cdG.destroy();
      v.cdText.destroy();
      v.label.destroy();
      v.key.destroy();
    }
    this.slots = [];
    for (let i = 0; i < 3; i++) {
      const id = run.slots[i];
      const card = id ? CARD_BY_ID[id] : null;
      const face = makeCardFace(this.s, slotX(i), SLOT_Y, SLOT_W, SLOT_H, card).setScrollFactor(0).setDepth(100);
      const cdG = this.s.add.graphics().setScrollFactor(0).setDepth(101);
      const cdText = this.s.add
        .text(slotX(i), SLOT_Y, '', { fontFamily: SERIF, fontSize: '28px', color: '#f3ead8', stroke: '#120a16', strokeThickness: 5, fontStyle: 'bold' })
        .setOrigin(0.5).setScrollFactor(0).setDepth(102);
      const label = this.s.add
        .text(slotX(i), SLOT_Y + SLOT_H / 2 + 12, card ? card.skill : '', { fontFamily: SERIF, fontSize: '12px', color: '#d6c6cf', stroke: '#120a16', strokeThickness: 3 })
        .setOrigin(0.5).setScrollFactor(0).setDepth(100);
      const key = this.s.add
        .text(slotX(i) - SLOT_W / 2 + 2, SLOT_Y - SLOT_H / 2 - 2, SKILL_KEYS[i], { fontFamily: SERIF, fontSize: '16px', color: '#1d1418', backgroundColor: '#f2b134', padding: { x: 5, y: 1 }, fontStyle: 'bold' })
        .setOrigin(0.5).setScrollFactor(0).setDepth(103);
      this.slots.push({ face, cdG, cdText, label, key });
    }
  }

  setBoss(e: Enemy | null): void {
    this.boss = e;
  }

  message(text: string, color = '#9dffc0'): void {
    this.msgText.setText(text).setColor(color).setAlpha(1);
    this.msgT = 2.6;
  }

  announce(title: string, sub = '', hold = 1.8): void {
    this.s.tweens.killTweensOf([this.bigText, this.subText]);
    this.bigText.setText(title).setAlpha(0).setScale(0.9);
    this.subText.setText(sub).setAlpha(0);
    this.s.tweens.add({ targets: [this.bigText, this.subText], alpha: 1, scale: 1, duration: 250 });
    this.s.tweens.add({ targets: [this.bigText, this.subText], alpha: 0, delay: hold * 1000, duration: 500 });
  }

  flashDamage(): void {
    this.flash.setFillStyle(0xe4472c, 0.28);
    this.s.tweens.killTweensOf(this.flash);
    this.s.tweens.add({ targets: this.flash, fillAlpha: 0, duration: 260 });
  }

  update(dt: number): void {
    const s = this.s;
    const p = s.player;

    // Health.
    const g = this.hpG;
    g.clear();
    g.fillStyle(0x120a16, 0.85);
    g.fillRoundedRect(16, 16, 268, 28, 6);
    g.fillStyle(0x4a1512);
    g.fillRoundedRect(20, 20, 260, 20, 4);
    g.fillStyle(run.god ? GOLD : 0xe4472c);
    g.fillRoundedRect(20, 20, Math.max(0, 260 * (p.hp / p.maxHp)), 20, 4);
    this.hpText.setText(`${Math.ceil(p.hp)} / ${p.maxHp}${run.god ? '  (god)' : ''}`);

    // Level + foes.
    const themeCard = CARD_BY_ID[run.levelThemes[run.level - 1]];
    if (run.level >= BOSS_LEVEL) this.levelText.setText(`Final · The World  ·  arena of ${themeCard.theme.name}`);
    else this.levelText.setText(`Level ${run.level} of ${REGULAR_LEVELS}  ·  ${themeCard.theme.name}  (${themeCard.name})`);
    if (run.level < BOSS_LEVEL) {
      const left = s.enemies.filter((e) => !e.dead).length;
      this.foesText.setText(s.cleared ? 'Cleared · healed' : `Foes left: ${left}\nclear all to heal`);
    } else this.foesText.setText('');

    // Skill slots.
    for (let i = 0; i < 3; i++) {
      const v = this.slots[i];
      v.cdG.clear();
      const cd = s.cds[i];
      if (cd > 0 && run.slots[i]) {
        const f = cd / s.cdTotal[i];
        v.cdG.fillStyle(0x120a16, 0.72);
        v.cdG.fillRect(slotX(i) - SLOT_W / 2, SLOT_Y - SLOT_H / 2 + SLOT_H * (1 - f), SLOT_W, SLOT_H * f);
        v.cdText.setText(String(Math.ceil(cd)));
      } else v.cdText.setText('');
    }

    // Dodge pip.
    const dg = this.dodgeG;
    dg.clear();
    const ready = p.dodgeCd <= 0;
    dg.lineStyle(3, ready ? GOLD : 0x5a3d60);
    dg.fillStyle(ready ? GOLD : 0x2d1c32, ready ? 0.9 : 0.8);
    dg.fillCircle(slotX(0) - 88, SLOT_Y, 16);
    dg.strokeCircle(slotX(0) - 88, SLOT_Y, 16);
    if (!ready) {
      dg.fillStyle(GOLD, 0.6);
      dg.slice(slotX(0) - 88, SLOT_Y, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - p.dodgeCd / 0.7), false);
      dg.fillPath();
    }

    // Exit arrow when the exit is off screen.
    const ag = this.arrowG;
    ag.clear();
    if (s.exitPos) {
      const cam = s.cameras.main;
      const ex = s.exitPos.x - cam.worldView.x;
      const ey = s.exitPos.y - cam.worldView.y;
      if (ex < 0 || ey < 0 || ex > W || ey > H) {
        const a = Math.atan2(ey - H / 2, ex - W / 2);
        const m = 36;
        const t = Math.min((W / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
        const ax = W / 2 + Math.cos(a) * t;
        const ay = H / 2 + Math.sin(a) * t;
        ag.fillStyle(GOLD, 0.9);
        ag.lineStyle(2, 0x120a16);
        const pts = [0, 2.5, -2.5].map((o, k) => ({ x: ax + Math.cos(a + o) * (k ? 14 : 20) - (k ? Math.cos(a) * 6 : 0), y: ay + Math.sin(a + o) * (k ? 14 : 20) - (k ? Math.sin(a) * 6 : 0) }));
        ag.fillPoints(pts, true);
        ag.strokePoints(pts, true);
      }
    }

    // Boss bar.
    const bg = this.bossG;
    bg.clear();
    if (this.boss) {
      const e = this.boss;
      const w = 560;
      bg.fillStyle(0x120a16, 0.85);
      bg.fillRoundedRect(W / 2 - w / 2 - 4, 68, w + 8, 20, 5);
      bg.fillStyle(e.boss?.phase === 2 ? 0xe4472c : 0x4f9a5a);
      bg.fillRoundedRect(W / 2 - w / 2, 72, Math.max(0, w * (e.hp / e.maxHp)), 12, 3);
      bg.lineStyle(2, GOLD);
      bg.lineBetween(W / 2, 68, W / 2, 88);
      this.bossText.setText(`XXI · The World${e.boss?.phase === 2 ? '  ·  turned' : ''}`);
      this.bossText.setY(90);
    } else this.bossText.setText('');

    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT < 0.6) this.msgText.setAlpha(Math.max(0, this.msgT / 0.6));
    }
  }
}
