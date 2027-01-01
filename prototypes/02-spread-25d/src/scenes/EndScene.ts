/**
 * After the run. Victory: the Reader reads the spread aloud (Past, Present, Future),
 * with a secret true ending for one spread. Death: the Fool walks again.
 */
import Phaser from 'phaser';
import { CARD_BY_ID } from '../data/cards';
import { PAIRS } from '../data/pairs';
import { journal, newRun, POSITIONS, run, saveJournal, switches, TRUE_SPREAD } from '../run';
import { SHEET } from '../assets';
import { SANS, SERIF } from './HudScene';

const W = 1280;
const H = 720;

export class EndScene extends Phaser.Scene {
  private queue: { text: string; at?: number }[] = [];
  private textObj!: Phaser.GameObjects.Text;
  private typing = { full: '', shown: 0, done: true };
  private cards: Phaser.GameObjects.Image[] = [];
  private done = false;

  constructor() {
    super('End');
  }

  create(): void {
    this.queue = [];
    this.cards = [];
    this.done = false;
    this.cameras.main.setBackgroundColor(0x07060a);
    this.lights.enable().setAmbientColor(0x2a2232);
    this.lights.addLight(W / 2, 260, 700, 0xffb060, 1.3);
    this.add.sprite(W / 2, 250, SHEET, 'doc_idle_anim_f0').setOrigin(0.5, 1).setScale(5).setPipeline('Light2D').play('doc_idle_anim');
    this.textObj = this.add.text(W / 2, 600, '', { fontFamily: SANS, fontSize: '24px', color: '#efe0f4', fontStyle: 'italic', align: 'center', wordWrap: { width: 980 }, lineSpacing: 6 }).setOrigin(0.5);
    this.add.text(W / 2, H - 18, 'click to continue', { fontFamily: SANS, fontSize: '16px', color: '#7a6a88' }).setOrigin(0.5, 1);
    this.input.on('pointerdown', () => this.advance());
    this.input.keyboard!.on('keydown-SPACE', () => this.advance());
    this.cameras.main.fadeIn(600, 0, 0, 0);

    if (run.result === 'victory') this.victory();
    else this.death();
    this.next();
  }

  private victory(): void {
    const ids = run.spread.map((s) => s.id);
    const key = ids.join('-');
    const isNew = !journal.endings.includes(key);
    if (isNew) journal.endings.push(key);
    const trueEnd = ids.length === 3 && ids.every((id, i) => id === TRUE_SPREAD[i]);
    if (trueEnd) journal.trueEnding = true;
    saveJournal();

    this.add.text(W / 2, 40, 'Your reading', { fontFamily: SERIF, fontSize: '34px', color: '#f1e4c3' }).setOrigin(0.5, 0);
    run.spread.forEach((sc, i) => {
      const x = W / 2 + (i - 1) * 240;
      const img = this.add.image(x, 420, `card_${sc.id}`).setScale(2.2).setAlpha(0).setFlipY(sc.reversed).setPipeline('Light2D');
      this.add.text(x, 530, POSITIONS[i], { fontFamily: SERIF, fontSize: '16px', color: '#b89ad0' }).setOrigin(0.5);
      this.cards.push(img);
    });
    const frags = run.spread.map((sc, i) => CARD_BY_ID[sc.id].reading[i]);
    if (switches.story) {
      this.queue.push({ text: 'The World is upright again. Now, your reading.' });
      frags.forEach((f, i) => this.queue.push({ text: `${POSITIONS[i]}: ${f}`, at: i }));
      if (trueEnd) {
        this.queue.push({ text: 'The Star, the Moon, the Hanged Man. Hope, doubt, surrender.' });
        this.queue.push({ text: 'You saw what I did, and you let go anyway. I cannot keep you.' });
        this.queue.push({ text: 'The Fool walks on, past the last card, into a world I cannot read. Goodbye, little Fool. True ending.' });
      } else {
        this.queue.push({ text: 'And so the Fool sits down again. There is always another reading.' });
      }
    } else {
      frags.forEach((f, i) => this.queue.push({ text: f, at: i }));
    }
    const pairs = `${journal.pairs.length} / ${PAIRS.length} pairs found`;
    this.queue.push({ text: `${isNew ? 'New reading recorded.' : 'A reading you have seen before.'}  Journal: ${journal.endings.length} / 120 readings · ${pairs}${journal.trueEnding ? ' · true ending found' : ''}.` });
  }

  private death(): void {
    this.add.text(W / 2, 40, 'The Fool falls', { fontFamily: SERIF, fontSize: '34px', color: '#ff9a80' }).setOrigin(0.5, 0);
    this.add.image(W / 2, 420, 'card_fool').setScale(2.2).setFlipY(true).setPipeline('Light2D');
    const where = run.stage >= 3 ? 'at the feet of The World' : `in ${CARD_BY_ID[run.spread[run.stage]?.id ?? 'tower'].domain}`;
    if (switches.story) {
      this.queue.push({ text: `You fell ${where}. How sad. How familiar.` });
      this.queue.push({ text: 'Sit down, little Fool. We begin again. We always begin again.' });
    }
    this.queue.push({ text: `The Fool walks again. (walk ${journal.walks + 1})` });
  }

  private next(): void {
    const n = this.queue.shift();
    if (!n) {
      this.done = true;
      this.finish();
      return;
    }
    if (n.at !== undefined) {
      const c = this.cards[n.at];
      this.tweens.add({ targets: c, alpha: 1, y: 400, duration: 500 });
      this.cards.forEach((o, i) => o.setTint(i === n.at ? 0xffffff : 0x8a7a90));
    } else this.cards.forEach((o) => o.clearTint());
    this.typing = { full: n.text, shown: 0, done: false };
  }

  private advance(): void {
    if (this.done) return;
    if (!this.typing.done) {
      this.typing.shown = this.typing.full.length;
      this.typing.done = true;
      this.textObj.setText(this.typing.full);
    } else this.next();
  }

  update(_t: number, dtMs: number): void {
    if (this.typing.done) return;
    this.typing.shown = Math.min(this.typing.full.length, this.typing.shown + dtMs * 0.04);
    this.textObj.setText(this.typing.full.slice(0, Math.floor(this.typing.shown)));
    if (this.typing.shown >= this.typing.full.length) this.typing.done = true;
  }

  private finish(): void {
    const victory = run.result === 'victory';
    newRun();
    this.cameras.main.fadeOut(600, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(victory ? 'Title' : 'Reading'));
  }
}
