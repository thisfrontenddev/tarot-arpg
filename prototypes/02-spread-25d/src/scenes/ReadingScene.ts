/**
 * The Reader's table, between domains. The Reader lays out three cards; the Fool picks one
 * for the next position (Past, Present, Future), chooses upright or reversed, and walks in.
 * Before The World, the Reader reveals the last card.
 */
import Phaser from 'phaser';
import { CARD_BY_ID, CARDS, CardId, roman } from '../data/cards';
import { BOSS_STAGE, heldOf, POSITIONS, run, switches } from '../run';
import { SHEET } from '../assets';
import { RNG, hashSeed } from '../gen/rng';
import { PIXEL, SANS, SERIF } from './HudScene';

const W = 1280;
const H = 720;

const COMMENTS: Record<CardId, string> = {
  tower: 'The Tower. Everything you lean on will fall. Run, little Fool, and do not look back.',
  star: 'The Star. How hopeful. Catch what falls from the sky before it goes out.',
  moon: 'The Moon. You will walk in the dark, and something will walk beside you.',
  death: 'Death. Nothing stays dead in that place unless you finish it yourself.',
  chariot: 'The Chariot. Someone strong is already coming for you. Hold the reins.',
  hanged: 'The Hanged Man. Time will stop. Only you will keep moving. Use it.',
};

export class ReadingScene extends Phaser.Scene {
  private lines: string[] = [];
  private onLinesDone: (() => void) | null = null;
  private dialog!: Phaser.GameObjects.Text;
  private dialogBox!: Phaser.GameObjects.Container;
  private typing = { full: '', shown: 0, done: true };
  private offers: Phaser.GameObjects.Container[] = [];
  private info!: Phaser.GameObjects.Text;
  private prompt!: Phaser.GameObjects.Text;
  private phase: 'talk' | 'pick' | 'orient' | 'leave' = 'talk';
  private picked: CardId | null = null;
  private orientButtons: Phaser.GameObjects.Container[] = [];
  private slotSprites: Phaser.GameObjects.Image[] = [];
  private t = 0;

  constructor() {
    super('Reading');
  }

  create(): void {
    this.offers = [];
    this.orientButtons = [];
    this.slotSprites = [];
    this.lines = [];
    this.onLinesDone = null;
    this.phase = 'talk';
    this.picked = null;
    this.t = 0;

    this.lights.enable().setAmbientColor(0x2a2234);
    this.cameras.main.setBackgroundColor(0x07060a);
    this.buildRoom();

    // Rest at the table.
    if (run.stage > 0 && run.stage <= BOSS_STAGE) run.hp = Math.min(run.maxHp, run.hp + 4);

    this.dialog = this.add.text(-520, 0, '', { fontFamily: SANS, fontSize: '21px', color: '#efe0f4', fontStyle: 'italic', wordWrap: { width: 1040 }, lineSpacing: 2 }).setOrigin(0, 0.5);
    const box = this.add.rectangle(0, 0, 1100, 132, 0x0b090e, 0.85).setStrokeStyle(2, 0x5a4068);
    const name = this.add.text(-540, -76, 'The Reader', { fontFamily: SERIF, fontSize: '16px', color: '#b89ad0' });
    this.dialogBox = this.add.container(W / 2, 96, [box, name, this.dialog]).setDepth(50);
    this.info = this.add.text(W / 2, 380, '', { fontFamily: SANS, fontSize: '19px', color: '#f1e4c3', align: 'center', stroke: '#07060a', strokeThickness: 5, wordWrap: { width: 900 } }).setOrigin(0.5, 1).setDepth(60);
    this.prompt = this.add.text(W / 2, H - 20, '', { fontFamily: SANS, fontSize: '17px', color: '#9a88a8' }).setOrigin(0.5, 1).setDepth(60);

    this.input.on('pointerdown', () => this.advance());
    this.input.keyboard!.on('keydown-SPACE', () => this.advance());
    this.input.keyboard!.on('keydown-ENTER', () => this.advance());
    this.input.keyboard!.on('keydown', (ev: KeyboardEvent) => this.onKey(ev.key));

    this.cameras.main.fadeIn(500, 0, 0, 0);
    this.begin();
  }

  private buildRoom(): void {
    // Back wall of bricks, lit by the candles.
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 28; x++) {
        const frame = y === 0 ? 'wall_top_mid' : 'wall_mid';
        this.add.image(x * 48, 40 + y * 48, SHEET, frame).setOrigin(0).setScale(3).setPipeline('Light2D').setTint(0x9080a0);
      }
    }
    this.add.image(W / 2 - 300, 136, SHEET, 'wall_banner_blue').setOrigin(0).setScale(3).setPipeline('Light2D');
    this.add.image(W / 2 + 252, 136, SHEET, 'wall_banner_red').setOrigin(0).setScale(3).setPipeline('Light2D');
    // Floor.
    for (let y = 0; y < 5; y++) for (let x = 0; x < 28; x++) this.add.image(x * 48, 280 + y * 48, SHEET, `floor_${1 + ((x * 7 + y * 3) % 3)}`).setOrigin(0).setScale(3).setPipeline('Light2D').setTint(0x8070a0);

    // The Reader behind the table.
    this.add.image(W / 2, 404, 'shadow').setScale(5, 3).setAlpha(0.8);
    this.add.sprite(W / 2, 404, SHEET, 'doc_idle_anim_f0').setOrigin(0.5, 1).setScale(6).setPipeline('Light2D').play('doc_idle_anim');

    // Table in perspective (narrow at the back): drawn small, scaled up so it stays pixel art.
    const cv = document.createElement('canvas');
    cv.width = 260;
    cv.height = 80;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#3a2418';
    ctx.beginPath();
    ctx.moveTo(40, 0); ctx.lineTo(220, 0); ctx.lineTo(260, 66); ctx.lineTo(0, 66); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4a2f1e';
    for (let k = 1; k < 7; k++) { ctx.fillRect(0, k * 9, 260, 1); }
    ctx.fillStyle = '#5c3a24';
    ctx.fillRect(40, 0, 180, 2);
    ctx.fillStyle = '#24160e';
    ctx.fillRect(0, 66, 260, 14);
    ctx.fillStyle = '#1a0f0a';
    ctx.fillRect(0, 78, 260, 2);
    // Velvet cloth.
    ctx.fillStyle = '#3a1838';
    ctx.beginPath();
    ctx.moveTo(70, 6); ctx.lineTo(190, 6); ctx.lineTo(214, 58); ctx.lineTo(46, 58); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c89a30';
    ctx.fillRect(70, 6, 120, 1);
    ctx.fillRect(46, 58, 168, 1);
    if (this.textures.exists('table')) this.textures.remove('table');
    this.textures.addCanvas('table', cv);
    this.add.image(W / 2, 390, 'table').setOrigin(0.5, 0).setScale(4).setPipeline('Light2D');

    // Candles.
    for (const [x, y] of [[W / 2 - 430, 400], [W / 2 + 430, 400]]) {
      this.add.sprite(x, y, 'brazier_0').setOrigin(0.5, 1).setScale(3).play('brazier');
      const glow = this.add.image(x, y - 30, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffa040).setScale(1.6).setAlpha(0.5);
      this.tweens.add({ targets: glow, alpha: 0.35, duration: 300 + Math.random() * 200, yoyo: true, repeat: -1 });
      const l = this.lights.addLight(x, y - 40, 520, 0xffa050, 1.7);
      this.tweens.add({ targets: l, intensity: 1.45, duration: 180, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    this.lights.addLight(W / 2, 200, 300, 0x9070c0, 0.8);

    // The spread: three positions at the back of the table.
    for (let i = 0; i < 3; i++) {
      const x = W / 2 + (i - 1) * 130;
      const sc = run.spread[i];
      const key = sc ? `card_${sc.id}` : 'card_empty';
      const img = this.add.image(x, 470, key).setScale(1.5).setPipeline('Light2D');
      if (sc?.reversed) img.setFlipY(true);
      this.slotSprites.push(img);
      this.add.text(x, 540, POSITIONS[i], { fontFamily: SERIF, fontSize: '15px', color: i === run.stage ? '#f2b134' : '#8a7898' }).setOrigin(0.5);
    }
  }

  private begin(): void {
    const story = switches.story;
    if (run.stage >= BOSS_STAGE) {
      const lines = story
        ? ['Past, Present, Future. A fine reading.', 'But there is one card more. It has always been on my table.', 'The World. Reversed. Go on, little Fool. Turn it back, if you can.']
        : ['The last card: The World, reversed.'];
      this.say(lines, () => this.revealWorld());
      return;
    }
    const pos = POSITIONS[run.stage];
    const lines: string[] = [];
    if (story) {
      if (run.stage === 0) {
        lines.push(run.walks > 0 ? 'Ah. The Fool again. Sit. The cards remember you, even if you do not.' : 'Ah. A Fool. Sit down, sit down. The cards have been waiting.');
        lines.push('Three cards: your Past, your Present, your Future. Each card is a door. You will walk through each one.');
      } else {
        lines.push(run.stage === 1 ? 'You came back. Good. Rest a moment.' : 'One more door before the end. Rest.');
      }
      lines.push(`Now choose your ${pos}.`);
    } else lines.push(`Choose your ${pos}.`);
    this.say(lines, () => this.dealOffers());
  }

  // ---------------------------------------------------------------- dialog

  private say(lines: string[], done: () => void): void {
    this.lines = [...lines];
    this.onLinesDone = done;
    this.phase = 'talk';
    this.dialogBox.setVisible(true);
    this.nextLine();
  }

  private nextLine(): void {
    const l = this.lines.shift();
    if (l === undefined) {
      const fn = this.onLinesDone;
      this.onLinesDone = null;
      fn?.();
      return;
    }
    this.typing = { full: l, shown: 0, done: false };
    this.dialog.setText('');
    this.prompt.setText('click to continue');
  }

  private advance(): void {
    if (this.phase === 'talk') {
      if (!this.typing.done) {
        this.typing.shown = this.typing.full.length;
        this.typing.done = true;
        this.dialog.setText(this.typing.full);
      } else this.nextLine();
    } else if (this.phase === 'leave') {
      this.leave();
    }
  }

  update(_t: number, dtMs: number): void {
    this.t += dtMs / 1000;
    if (!this.typing.done) {
      this.typing.shown = Math.min(this.typing.full.length, this.typing.shown + dtMs * 0.05);
      this.dialog.setText(this.typing.full.slice(0, Math.floor(this.typing.shown)));
      if (this.typing.shown >= this.typing.full.length) this.typing.done = true;
    }
    this.offers.forEach((c, i) => {
      if (c.getData('picked')) return;
      c.y = c.getData('y') + Math.sin(this.t * 2 + i) * 3;
    });
  }

  // ---------------------------------------------------------------- pick

  private makeOffers(): CardId[] {
    const rng = new RNG(hashSeed(run.seed, 'offer', run.stage));
    const held = run.slots.filter(Boolean).map((h) => h!.id);
    const fresh = rng.shuffle(CARDS.map((c) => c.id).filter((id) => !held.includes(id)));
    const out = fresh.slice(0, 3);
    if (switches.power && held.length && rng.chance(0.6)) out[2] = rng.pick(held);
    return rng.shuffle(out);
  }

  private dealOffers(): void {
    this.phase = 'pick';
    this.prompt.setText('hover a card to read it · click or press 1 2 3 to pick');
    const ids = this.makeOffers();
    ids.forEach((id, i) => {
      const x = W / 2 + (i - 1) * 250;
      const y = 630;
      const img = this.add.image(0, 0, 'card_back').setScale(2.2);
      const held = heldOf(id);
      const tag = this.add.text(0, -104, held ? `upgrade +${held.level}` : `${i + 1}`, {
        fontFamily: PIXEL, fontSize: '16px', color: held ? '#9dffc0' : '#f2b134', stroke: '#07060a', strokeThickness: 4,
      }).setOrigin(0.5).setAlpha(0);
      const c = this.add.container(x, 900, [img, tag]).setSize(106, 176).setData('id', id).setData('y', y).setDepth(20);
      this.offers.push(c);
      this.tweens.add({
        targets: c, y, duration: 450, delay: 120 * i, ease: 'Cubic.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: img, scaleX: 0, duration: 110, yoyo: true,
            onYoyo: () => img.setTexture(`card_${id}`),
            onComplete: () => tag.setAlpha(1),
          });
        },
      });
      c.setInteractive({ useHandCursor: true });
      c.on('pointerover', () => this.hover(id, c));
      c.on('pointerout', () => { if (this.phase === 'pick') { c.setScale(1); this.dialog.setText(`Choose your ${POSITIONS[run.stage]}.`); } });
      c.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); this.pick(id); });
    });
  }

  private hover(id: CardId, c: Phaser.GameObjects.Container): void {
    if (this.phase !== 'pick') return;
    c.setScale(1.08);
    const card = CARD_BY_ID[id];
    const held = heldOf(id);
    const up = held ? `\nPick again to upgrade it (level ${held.level + 1}: stronger, faster).` : '';
    this.typing.done = true;
    this.dialog.setText(`${card.name} (${roman(card.number)}) · ${card.skill}: ${card.skillText}\nIts domain, ${card.domain}: ${card.trialText}${up}`);
  }

  private onKey(k: string): void {
    if (this.phase === 'pick' && ['1', '2', '3'].includes(k)) {
      const c = this.offers[Number(k) - 1];
      if (c) this.pick(c.getData('id'));
    } else if (this.phase === 'orient') {
      if (k === '1' || k.toLowerCase() === 'u') this.orient(false);
      if (k === '2' || k.toLowerCase() === 'r') this.orient(true);
    }
  }

  private pick(id: CardId): void {
    if (this.phase !== 'pick') return;
    this.picked = id;
    this.info.setText('');
    for (const c of this.offers) {
      if (c.getData('id') === id) {
        c.setData('picked', true);
        this.tweens.add({ targets: c, x: W / 2, y: 610, scale: 1.1, duration: 300, ease: 'Cubic.easeOut' });
      } else this.tweens.add({ targets: c, y: 900, alpha: 0, duration: 300, onComplete: () => c.destroy() });
    }
    this.offers = this.offers.filter((c) => c.getData('id') === id);
    if (switches.luck) this.askOrientation(id);
    else this.commit(false);
  }

  private askOrientation(id: CardId): void {
    this.phase = 'orient';
    const card = CARD_BY_ID[id];
    this.prompt.setText('press 1 or U for upright · 2 or R for reversed');
    const mk = (x: number, title: string, body: string, color: number, rev: boolean) => {
      const bg = this.add.rectangle(0, 0, 330, 120, 0x0b090e, 0.9).setStrokeStyle(2, color);
      const t1 = this.add.text(0, -36, title, { fontFamily: SERIF, fontSize: '22px', color: '#' + color.toString(16) }).setOrigin(0.5);
      const t2 = this.add.text(0, 14, body, { fontFamily: SANS, fontSize: '16px', color: '#e0d0e8', align: 'center', wordWrap: { width: 300 } }).setOrigin(0.5);
      const c = this.add.container(x, 600, [bg, t1, t2]).setSize(330, 120).setDepth(30).setInteractive({ useHandCursor: true });
      c.on('pointerover', () => bg.setFillStyle(0x221a2a, 0.95));
      c.on('pointerout', () => bg.setFillStyle(0x0b090e, 0.9));
      c.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); this.orient(rev); });
      this.orientButtons.push(c);
    };
    mk(W / 2 - 330, '1 · Upright', `${card.skill} as it is.\n${card.trialText}`, 0xf1e4c3, false);
    mk(W / 2 + 330, '2 · Reversed', `${card.skill} ×1.5 power, −20% cooldown.\nHarder: ${card.trialReversed}`, 0xff9a80, true);
  }

  private orient(rev: boolean): void {
    if (this.phase !== 'orient') return;
    for (const b of this.orientButtons) b.destroy();
    this.orientButtons = [];
    this.commit(rev);
  }

  private commit(rev: boolean): void {
    const id = this.picked!;
    const card = CARD_BY_ID[id];
    run.spread.push({ id, reversed: rev });
    const held = heldOf(id);
    let upgraded = false;
    if (held) {
      held.level++;
      held.reversed = held.reversed || rev;
      upgraded = true;
    } else {
      const i = run.slots.findIndex((s) => !s);
      run.slots[i >= 0 ? i : 2] = { id, reversed: rev, level: 1 };
    }
    // Card flies to its position in the spread.
    const c = this.offers[0];
    const slot = this.slotSprites[run.stage];
    if (c) {
      const img = c.list[0] as Phaser.GameObjects.Image;
      (c.list[1] as Phaser.GameObjects.Text).setAlpha(0);
      this.tweens.add({ targets: img, angle: rev ? 180 : 0, duration: 250 });
      this.tweens.add({
        targets: c, x: slot.x, y: slot.y, scale: 1.5 / 2.2, duration: 500, delay: 250, ease: 'Cubic.easeInOut',
        onComplete: () => {
          slot.setTexture(`card_${id}`).setFlipY(rev);
          c.destroy();
        },
      });
    }
    const lines: string[] = [];
    if (switches.story) {
      lines.push(COMMENTS[id]);
      if (rev) lines.push('Reversed. You like it when it hurts. The card will be kinder to your hand, and crueler to your feet.');
      if (upgraded) lines.push(`${card.name} again. It knows you now. Its gift grows stronger.`);
    } else if (upgraded) lines.push(`${card.name} upgraded.`);
    if (!lines.length) lines.push(`${card.name}${rev ? ', reversed' : ''}.`);
    this.time.delayedCall(800, () => this.say(lines, () => this.readyToLeave(card.domain)));
  }

  private readyToLeave(domain: string): void {
    this.phase = 'leave';
    this.dialog.setText(`Walk into ${domain}.`);
    this.prompt.setText('click to enter');
  }

  private revealWorld(): void {
    const img = this.add.image(W / 2, 900, 'card_world').setScale(2.6).setPipeline('Light2D').setDepth(20);
    this.tweens.add({ targets: img, y: 610, duration: 700, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: img, angle: 180, delay: 800, duration: 600, ease: 'Back.easeInOut' });
    this.cameras.main.shake(300, 0.004);
    this.time.delayedCall(1500, () => this.readyToLeave("The World's arena"));
  }

  private leave(): void {
    if (this.phase !== 'leave') return;
    this.phase = 'talk';
    this.typing.done = true;
    this.cameras.main.fadeOut(500, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Game'));
  }
}
