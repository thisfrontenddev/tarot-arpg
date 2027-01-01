import Phaser from 'phaser';
import { CARDS, GOLD } from '../data/cards';
import { newRun } from '../run';
import { makeCardFace, SERIF } from '../ui/cardFace';

const W = 1280;
const H = 720;

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x1a1020);
    const g = this.add.graphics();
    for (let k = 0; k < 160; k++) {
      g.fillStyle(0xf1e4c3, Math.random() * 0.4);
      g.fillCircle(Math.random() * W, Math.random() * H, Math.random() * 1.6 + 0.4);
    }
    CARDS.forEach((c, i) => {
      const a = (i - (CARDS.length - 1) / 2) * 0.16;
      const f = makeCardFace(this, W / 2 + Math.sin(a) * 700, 470 + (1 - Math.cos(a)) * 700, 120, 192, c);
      f.setRotation(a);
    });
    this.add.text(W / 2, 110, 'THE SPREAD', { fontFamily: SERIF, fontSize: '72px', color: '#f1e4c3', fontStyle: 'bold' }).setOrigin(0.5);
    this.add.text(W / 2, 170, 'a tarot action roguelite · jam prototype', { fontFamily: SERIF, fontSize: '22px', color: '#d6c6cf' }).setOrigin(0.5);
    this.add
      .text(W / 2, 228, 'WASD move · mouse aim · click attack · SPACE dodge · Q E R cast your cards · F1 debug', {
        fontFamily: SERIF, fontSize: '17px', color: '#a890b0',
      })
      .setOrigin(0.5);
    const go = this.add.text(W / 2, 290, 'Click to draw your first card', { fontFamily: SERIF, fontSize: '28px', color: '#f2b134' }).setOrigin(0.5);
    this.tweens.add({ targets: go, alpha: 0.45, yoyo: true, repeat: -1, duration: 800 });
    g.lineStyle(2, GOLD, 0.5);
    g.lineBetween(W / 2 - 180, 196, W / 2 + 180, 196);

    const start = () => {
      newRun();
      this.scene.start('Choice', { mode: 'start' });
    };
    this.input.once('pointerdown', start);
    this.input.keyboard!.once('keydown-ENTER', start);
  }
}
