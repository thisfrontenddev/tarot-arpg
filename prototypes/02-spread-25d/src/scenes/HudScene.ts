/**
 * HUD drawn at screen scale on top of the zoomed game camera.
 */
import Phaser from 'phaser';
import { CARD_BY_ID, GOLD } from '../data/cards';
import { POSITIONS, run, SKILL_KEYS } from '../run';
import { SHEET } from '../assets';
import type { GameScene } from './GameScene';

const W = 1280;
const H = 720;
export const SERIF = 'Cinzel, Georgia, serif';
export const SANS = '"Alegreya Sans", Georgia, sans-serif';
export const PIXEL = '"Pixelify Sans", monospace';

const CARD_SCALE = 1.5;
const slotX = (i: number) => W / 2 + (i - 1) * 96;
const SLOT_Y = H - 78;

export class HudScene extends Phaser.Scene {
  private g!: GameScene;
  private hearts: Phaser.GameObjects.Image[] = [];
  private slotImgs: Phaser.GameObjects.Image[] = [];
  private cdG!: Phaser.GameObjects.Graphics;
  private cdTexts: Phaser.GameObjects.Text[] = [];
  private objective!: Phaser.GameObjects.Text;
  private msg!: Phaser.GameObjects.Text;
  private big!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private bossG!: Phaser.GameObjects.Graphics;
  private bossText!: Phaser.GameObjects.Text;
  private arrowG!: Phaser.GameObjects.Graphics;
  private flash!: Phaser.GameObjects.Rectangle;
  private vignette!: Phaser.GameObjects.Image;
  private reader!: Phaser.GameObjects.Container;
  private readerText!: Phaser.GameObjects.Text;
  private msgT = 0;
  private readerT = 0;

  constructor() {
    super('Hud');
  }

  init(data: { game: GameScene }): void {
    this.g = data.game;
  }

  create(): void {
    const g = this.g;
    this.hearts = [];
    this.slotImgs = [];
    this.cdTexts = [];
    this.msgT = 0;
    this.readerT = 0;

    this.vignette = this.add.image(W / 2, H / 2, 'vignette').setDisplaySize(W, H).setAlpha(0.85);
    this.flash = this.add.rectangle(0, 0, W, H, 0xe4472c, 0).setOrigin(0);

    // Top-left: where we are in the reading.
    const pos = g.isBoss ? 'The last card' : `${POSITIONS[run.stage]} · ${g.reversed ? 'reversed' : 'upright'}`;
    this.add.text(24, 18, g.domainName, { fontFamily: SERIF, fontSize: '22px', color: '#f1e4c3', stroke: '#0b090e', strokeThickness: 5 });
    this.add.text(24, 46, pos, { fontFamily: SANS, fontSize: '16px', color: g.reversed ? '#ff9a80' : '#c8b8d8', stroke: '#0b090e', strokeThickness: 4, fontStyle: 'italic' });

    this.objective = this.add.text(W / 2, 20, '', { fontFamily: SANS, fontSize: '19px', color: '#f1e4c3', stroke: '#0b090e', strokeThickness: 5, align: 'center' }).setOrigin(0.5, 0);

    // Hearts, bottom-left.
    const n = Math.ceil(g.player.maxHp / 2);
    for (let i = 0; i < n; i++) this.hearts.push(this.add.image(30 + i * 42, H - 44, SHEET, 'ui_heart_full').setScale(3));

    // Skill cards.
    this.cdG = this.add.graphics();
    for (let i = 0; i < 3; i++) {
      const h = run.slots[i];
      const key = h ? `card_${h.id}` : 'card_empty';
      const img = this.add.image(slotX(i), SLOT_Y, key).setScale(CARD_SCALE);
      if (h?.reversed) img.setFlipY(true);
      this.slotImgs.push(img);
      this.add.text(slotX(i) - 36 * CARD_SCALE / 1.5 + 2, SLOT_Y - 60 * CARD_SCALE / 1.5 - 6, SKILL_KEYS[i], {
        fontFamily: PIXEL, fontSize: '16px', color: '#1d1418', backgroundColor: '#f2b134', padding: { x: 5, y: 1 },
      }).setOrigin(0.5);
      if (h) {
        const c = CARD_BY_ID[h.id];
        const lv = h.level > 1 ? `  +${h.level - 1}` : '';
        this.add.text(slotX(i), SLOT_Y + 66, c.skill + lv, { fontFamily: SANS, fontSize: '14px', color: '#d6c6cf', stroke: '#0b090e', strokeThickness: 4 }).setOrigin(0.5);
      }
      this.cdTexts.push(this.add.text(slotX(i), SLOT_Y, '', { fontFamily: PIXEL, fontSize: '30px', color: '#f3ead8', stroke: '#0b090e', strokeThickness: 5 }).setOrigin(0.5));
    }
    this.add.text(slotX(0) - 92, SLOT_Y + 30, 'SPACE', { fontFamily: PIXEL, fontSize: '12px', color: '#c8b8d8' }).setOrigin(0.5);

    this.bossG = this.add.graphics();
    this.bossText = this.add.text(W / 2, 92, '', { fontFamily: SERIF, fontSize: '16px', color: '#f1e4c3', stroke: '#0b090e', strokeThickness: 4 }).setOrigin(0.5, 0);
    this.arrowG = this.add.graphics();
    this.msg = this.add.text(W / 2, H - 190, '', { fontFamily: SANS, fontSize: '22px', color: '#9dffc0', stroke: '#0b090e', strokeThickness: 5 }).setOrigin(0.5);
    this.big = this.add.text(W / 2, H / 2 - 150, '', { fontFamily: SERIF, fontSize: '46px', color: '#f1e4c3', stroke: '#0b090e', strokeThickness: 7 }).setOrigin(0.5).setAlpha(0);
    this.sub = this.add.text(W / 2, H / 2 - 100, '', { fontFamily: SANS, fontSize: '20px', color: '#d6c6cf', stroke: '#0b090e', strokeThickness: 5, align: 'center', wordWrap: { width: 760 } }).setOrigin(0.5, 0).setAlpha(0);

    // Reader's voice box (used in the boss fight).
    const box = this.add.rectangle(0, 0, 760, 86, 0x0b090e, 0.88).setStrokeStyle(2, 0x6a5078);
    const face = this.add.sprite(-340, 6, SHEET, 'doc_idle_anim_f0').setScale(3).play('doc_idle_anim');
    this.readerText = this.add.text(-300, 0, '', { fontFamily: SANS, fontSize: '19px', color: '#e8d8f0', fontStyle: 'italic', wordWrap: { width: 640 } }).setOrigin(0, 0.5);
    this.reader = this.add.container(W / 2, H - 250, [box, face, this.readerText]).setAlpha(0);

    this.add.text(W - 16, H - 14, 'WASD move · click attack · SPACE dodge · Q E R cards · F1 debug', { fontFamily: SANS, fontSize: '13px', color: '#6a5a78' }).setOrigin(1, 1);
  }

  message(text: string, color = '#9dffc0'): void {
    this.msg?.setText(text).setColor(color).setAlpha(1);
    this.msgT = 2.8;
  }

  announce(title: string, sub = '', hold = 1.8): void {
    if (!this.big) return;
    this.tweens.killTweensOf([this.big, this.sub]);
    this.big.setText(title).setAlpha(0).setScale(0.92);
    this.sub.setText(sub).setAlpha(0);
    this.tweens.add({ targets: [this.big, this.sub], alpha: 1, scale: 1, duration: 300 });
    this.tweens.add({ targets: [this.big, this.sub], alpha: 0, delay: hold * 1000, duration: 600 });
  }

  readerLine(text: string, hold = 4): void {
    this.readerText.setText(text);
    this.reader.setAlpha(1);
    this.readerT = hold;
  }

  pairPopup(name: string, isNew: boolean): void {
    const t = this.add.text(W / 2, H / 2 - 60, isNew ? `New pair · ${name}` : name, {
      fontFamily: SERIF, fontSize: '34px', color: '#f2b134', stroke: '#0b090e', strokeThickness: 6,
    }).setOrigin(0.5).setScale(0.6);
    this.tweens.add({ targets: t, scale: 1, duration: 220, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, y: t.y - 30, delay: 1400, duration: 500, onComplete: () => t.destroy() });
    if (isNew) this.message('Recorded in the journal.', '#f2b134');
  }

  flashDamage(): void {
    this.flash.setFillStyle(0xe4472c, 0.25);
    this.tweens.killTweensOf(this.flash);
    this.tweens.add({ targets: this.flash, fillAlpha: 0, duration: 280 });
  }

  update(_t: number, dtMs: number): void {
    const dt = dtMs / 1000;
    const g = this.g;
    if (!g.player) return;
    const p = g.player;

    for (let i = 0; i < this.hearts.length; i++) {
      const v = p.hp - i * 2;
      this.hearts[i].setFrame(v >= 2 ? 'ui_heart_full' : v === 1 ? 'ui_heart_half' : 'ui_heart_empty');
      this.hearts[i].setTint(run.god ? GOLD : 0xffffff);
    }
    this.objective.setText(g.trial.objective());

    const cg = this.cdG;
    cg.clear();
    const cw = 48 * CARD_SCALE;
    const ch = 80 * CARD_SCALE;
    for (let i = 0; i < 3; i++) {
      const cd = g.cds[i];
      if (cd > 0 && run.slots[i]) {
        const f = cd / g.cdTotal[i];
        cg.fillStyle(0x0b090e, 0.72);
        cg.fillRect(slotX(i) - cw / 2, SLOT_Y - ch / 2 + ch * (1 - f), cw, ch * f);
        this.cdTexts[i].setText(String(Math.ceil(cd)));
      } else this.cdTexts[i].setText('');
    }
    // Dodge pip.
    const ready = p.dodgeCd <= 0;
    const dx = slotX(0) - 92;
    cg.lineStyle(3, ready ? GOLD : 0x5a3d60);
    cg.fillStyle(ready ? GOLD : 0x2d1c32, ready ? 0.9 : 0.8);
    cg.fillCircle(dx, SLOT_Y, 15);
    cg.strokeCircle(dx, SLOT_Y, 15);
    if (!ready) {
      cg.fillStyle(GOLD, 0.6);
      cg.slice(dx, SLOT_Y, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - p.dodgeCd / 0.7), false);
      cg.fillPath();
    }

    // Exit arrow.
    const ag = this.arrowG;
    ag.clear();
    if (g.exitIsOpen && !g.isBoss) {
      const cam = g.cameras.main;
      const v = cam.worldView;
      if (!v.contains(g.exitPos.x, g.exitPos.y)) {
        const ex = (g.exitPos.x - v.x) * cam.zoom;
        const ey = (g.exitPos.y - v.y) * cam.zoom;
        const a = Math.atan2(ey - H / 2, ex - W / 2);
        const m = 40;
        const t = Math.min((W / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
        const ax = W / 2 + Math.cos(a) * t;
        const ay = H / 2 + Math.sin(a) * t;
        ag.fillStyle(GOLD, 0.95);
        ag.lineStyle(2, 0x0b090e);
        const pts = [
          { x: ax + Math.cos(a) * 16, y: ay + Math.sin(a) * 16 },
          { x: ax + Math.cos(a + 2.4) * 12, y: ay + Math.sin(a + 2.4) * 12 },
          { x: ax + Math.cos(a - 2.4) * 12, y: ay + Math.sin(a - 2.4) * 12 },
        ];
        ag.fillPoints(pts, true);
        ag.strokePoints(pts, true);
      }
    }

    // Boss bar.
    const bg = this.bossG;
    bg.clear();
    const b = g.boss;
    if (b && !b.dead) {
      const w = 560;
      bg.fillStyle(0x0b090e, 0.85);
      bg.fillRect(W / 2 - w / 2 - 4, 64, w + 8, 20);
      bg.fillStyle(b.boss?.phase === 2 ? 0xe4472c : 0x5fae6a);
      bg.fillRect(W / 2 - w / 2, 68, Math.max(0, w * (b.hp / b.maxHp)), 12);
      bg.lineStyle(2, GOLD);
      bg.lineBetween(W / 2, 64, W / 2, 84);
      this.bossText.setText(`XXI · The World, reversed${b.boss?.phase === 2 ? ' · turned' : ''}`);
    } else this.bossText.setText('');

    // Time-still tint on the vignette.
    this.vignette.setTint(g.stillness ? 0x9fe0ff : 0xffffff);

    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT < 0.6) this.msg.setAlpha(Math.max(0, this.msgT / 0.6));
    }
    if (this.readerT > 0) {
      this.readerT -= dt;
      if (this.readerT < 0.6) this.reader.setAlpha(Math.max(0, this.readerT / 0.6));
    }
  }
}
