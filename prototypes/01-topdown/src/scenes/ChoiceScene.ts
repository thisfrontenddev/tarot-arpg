import Phaser from 'phaser';
import { CARD_BY_ID, CARDS, CardDef, CardId, GOLD } from '../data/cards';
import { hashSeed, RNG } from '../gen/rng';
import { BOSS_LEVEL, REGULAR_LEVELS, run, SKILL_KEYS } from '../run';
import { makeCardFace, SERIF } from '../ui/cardFace';

const W = 1280;
const H = 720;

/** Pick 1 of 3 Major cards. Each shows its skill AND the level it leads to. */
export class ChoiceScene extends Phaser.Scene {
  private mode: 'start' | 'reward' = 'start';
  private busy = false;

  constructor() {
    super('Choice');
  }

  init(data: { mode?: 'start' | 'reward' }): void {
    this.mode = data.mode ?? 'start';
    this.busy = false;
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x1a1020);
    this.cameras.main.fadeIn(300);
    this.drawBackdrop();

    const rng = new RNG(hashSeed(run.seed, 'offer', run.level));
    const pool = CARDS.filter((c) => !run.slots.includes(c.id));
    const offers = rng.shuffle([...pool]).slice(0, 3);

    const toBoss = run.level >= BOSS_LEVEL;
    const title =
      this.mode === 'start' ? 'Draw your first card' : `Level ${run.level - 1} cleared · choose where the reading goes`;
    const sub = toBoss
      ? 'One last card. It joins your spread, and colours the arena where The World waits.'
      : 'The card you take is a new skill, and the land you travel to next.';
    this.text(W / 2, 40, title, 34, '#f1e4c3').setOrigin(0.5);
    this.text(W / 2, 82, sub, 18, '#d6c6cf').setOrigin(0.5);

    offers.forEach((card, i) => this.offer(card, 320 + i * 320, toBoss, i));
    this.spreadFooter();

    const kb = this.input.keyboard!;
    kb.on('keydown-ONE', () => offers[0] && this.pick(offers[0].id));
    kb.on('keydown-TWO', () => offers[1] && this.pick(offers[1].id));
    kb.on('keydown-THREE', () => offers[2] && this.pick(offers[2].id));
  }

  private text(x: number, y: number, t: string, size: number, color: string, extra: Phaser.Types.GameObjects.Text.TextStyle = {}) {
    return this.add.text(x, y, t, { fontFamily: SERIF, fontSize: `${size}px`, color, ...extra });
  }

  private drawBackdrop(): void {
    const g = this.add.graphics();
    const rng = new RNG(7);
    for (let k = 0; k < 120; k++) {
      g.fillStyle(0xf1e4c3, rng.range(0.05, 0.4));
      g.fillCircle(rng.range(0, W), rng.range(0, H), rng.range(0.5, 1.8));
    }
    g.lineStyle(1, 0x3d2a42);
    g.strokeCircle(W / 2, H / 2 + 40, 330);
    g.strokeCircle(W / 2, H / 2 + 40, 345);
  }

  private offer(card: CardDef, x: number, toBoss: boolean, index: number): void {
    const cardY = 250;
    const face = makeCardFace(this, x, cardY, 170, 270, card);
    const panel = this.add.container(x, 0);
    const pg = this.add.graphics();
    pg.fillStyle(0x2d1c32, 0.95);
    pg.fillRoundedRect(-145, 405, 290, 240, 10);
    pg.lineStyle(2, card.color, 0.8);
    pg.strokeRoundedRect(-145, 405, 290, 240, 10);
    panel.add(pg);
    const wrap = { wordWrap: { width: 260 } };
    panel.add(this.text(-130, 417, 'SKILL', 12, '#f2b134', { fontStyle: 'bold' }));
    panel.add(this.text(-130, 433, `${card.skill}  ·  ${card.cooldown}s`, 19, '#f1e4c3', { fontStyle: 'bold' }));
    panel.add(this.text(-130, 460, card.skillText, 15, '#d6c6cf', wrap));
    pg.lineStyle(1, 0x5a3d60);
    pg.lineBetween(-130, 515, 130, 515);
    panel.add(this.text(-130, 524, toBoss ? 'FINAL ARENA' : `NEXT · LEVEL ${run.level} OF ${REGULAR_LEVELS}`, 12, '#f2b134', { fontStyle: 'bold' }));
    panel.add(this.text(-130, 540, toBoss ? `The World, in ${card.theme.name.toLowerCase()} colours` : card.theme.name, 19, '#f1e4c3', { fontStyle: 'bold', ...wrap }));
    panel.add(this.text(-130, toBoss ? 590 : 567, toBoss ? 'Boss fight.' : card.theme.blurb, 15, '#d6c6cf', wrap));
    panel.add(this.text(0, 622, `press ${index + 1} or click`, 12, '#8a7090').setOrigin(0.5));

    const glow = this.add.graphics();
    glow.lineStyle(4, GOLD, 1);
    glow.strokeRoundedRect(x - 91, cardY - 141, 182, 282, 14);
    glow.setAlpha(0);

    const zone = this.add.zone(x, 390, 300, 560).setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => {
      this.tweens.add({ targets: [face, glow], y: '-=0', duration: 1 });
      this.tweens.add({ targets: face, scale: 1.05, duration: 120 });
      glow.setAlpha(1);
    });
    zone.on('pointerout', () => {
      this.tweens.add({ targets: face, scale: 1, duration: 120 });
      glow.setAlpha(0);
    });
    zone.on('pointerdown', () => this.pick(card.id));
    panel.setDepth(1);
  }

  private spreadFooter(): void {
    const names = run.slots.map((id, i) => `${SKILL_KEYS[i]}: ${id ? CARD_BY_ID[id].name : 'empty'}`).join('     ');
    this.text(W / 2, H - 22, `Your spread   ${names}`, 15, '#a890b0').setOrigin(0.5);
  }

  private pick(id: CardId): void {
    if (this.busy) return;
    const empty = run.slots.indexOf(null);
    if (empty >= 0) {
      run.slots[empty] = id;
      this.go(id);
    } else this.askReplace(id);
  }

  private askReplace(id: CardId): void {
    this.busy = true;
    const layer = this.add.container(0, 0).setDepth(10);
    const dim = this.add.rectangle(0, 0, W, H, 0x120a16, 0.9).setOrigin(0).setInteractive();
    layer.add(dim);
    layer.add(this.text(W / 2, 90, `Your spread is full. Which card does ${CARD_BY_ID[id].name} replace?`, 28, '#f1e4c3').setOrigin(0.5));
    run.slots.forEach((held, i) => {
      if (!held) return;
      const x = W / 2 + (i - 1) * 230;
      const face = makeCardFace(this, x, 330, 150, 240, CARD_BY_ID[held]);
      layer.add(face);
      layer.add(this.text(x, 470, `${SKILL_KEYS[i]} · ${CARD_BY_ID[held].skill}`, 18, '#d6c6cf').setOrigin(0.5));
      const zone = this.add.zone(x, 360, 170, 300).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => face.setScale(1.05));
      zone.on('pointerout', () => face.setScale(1));
      zone.on('pointerdown', () => {
        run.slots[i] = id;
        this.go(id);
      });
      layer.add(zone);
    });
    const back = this.text(W / 2, 580, '‹ back to the three cards', 18, '#f2b134').setOrigin(0.5).setInteractive({ useHandCursor: true });
    back.on('pointerdown', () => {
      layer.destroy();
      this.busy = false;
    });
    layer.add(back);
  }

  private go(id: CardId): void {
    this.busy = true;
    run.taken.push(id);
    run.levelThemes[run.level - 1] = id;
    if (run.level >= BOSS_LEVEL) run.hp = Math.min(run.maxHp, run.hp + Math.round(run.maxHp * 0.5));
    this.cameras.main.fadeOut(300, 18, 10, 22);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Game'));
  }
}
