import Phaser from 'phaser';
import { CARD_BY_ID } from '../data/cards';
import { BOSS_LEVEL, newRun, run } from '../run';
import { makeCardFace, SERIF } from '../ui/cardFace';

const W = 1280;
const H = 720;

export class ResultsScene extends Phaser.Scene {
  constructor() {
    super('Results');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x1a1020);
    this.cameras.main.fadeIn(400);
    const won = run.result === 'victory';
    const secs = Math.round((performance.now() - run.startTime) / 1000);
    const where = run.level >= BOSS_LEVEL ? 'facing The World' : `on level ${run.level}`;

    this.add.text(W / 2, 80, won ? 'VICTORY' : 'THE READING ENDS', { fontFamily: SERIF, fontSize: '64px', color: won ? '#f2b134' : '#e4472c', fontStyle: 'bold' }).setOrigin(0.5);
    this.add.text(W / 2, 142, won ? 'The World is yours.' : `You fell ${where}.`, { fontFamily: SERIF, fontSize: '24px', color: '#f1e4c3' }).setOrigin(0.5);
    this.add.text(W / 2, 200, 'Your reading', { fontFamily: SERIF, fontSize: '20px', color: '#d6c6cf' }).setOrigin(0.5);

    const n = run.taken.length;
    run.taken.forEach((id, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * 150;
      makeCardFace(this, x, 330, 120, 192, CARD_BY_ID[id]);
      const lvl = i + 1;
      const label = lvl >= BOSS_LEVEL ? 'Boss arena' : `Level ${lvl}`;
      this.add.text(x, 440, label, { fontFamily: SERIF, fontSize: '16px', color: '#a890b0' }).setOrigin(0.5);
      this.add.text(x, 462, CARD_BY_ID[id].theme.name, { fontFamily: SERIF, fontSize: '14px', color: '#d6c6cf' }).setOrigin(0.5);
    });

    const mins = Math.floor(secs / 60);
    this.add
      .text(W / 2, 530, `Time ${mins}:${String(secs % 60).padStart(2, '0')}   ·   Foes slain ${run.kills}   ·   Seed ${run.seed}`, {
        fontFamily: SERIF, fontSize: '18px', color: '#d6c6cf',
      })
      .setOrigin(0.5);
    const again = this.add.text(W / 2, 600, 'Click or press R for a new reading', { fontFamily: SERIF, fontSize: '28px', color: '#f2b134' }).setOrigin(0.5);
    this.add.text(W / 2, 640, 'press S to replay the same seed', { fontFamily: SERIF, fontSize: '16px', color: '#8a7090' }).setOrigin(0.5);
    this.tweens.add({ targets: again, alpha: 0.5, yoyo: true, repeat: -1, duration: 800 });

    let done = false;
    const restart = (seed?: number) => {
      if (done) return;
      done = true;
      newRun(seed);
      this.scene.start('Choice', { mode: 'start' });
    };
    // Small delay so the click that killed you does not skip this screen.
    this.time.delayedCall(600, () => {
      this.input.once('pointerdown', () => restart());
      this.input.keyboard!.once('keydown-R', () => restart());
      this.input.keyboard!.once('keydown-S', () => restart(run.seed));
    });
  }
}
