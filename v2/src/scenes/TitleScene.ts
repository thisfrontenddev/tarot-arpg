/**
 * Title: the two cards of the story (the Fool, The World reversed), the five fun switches
 * for playtests, and the journal.
 */
import Phaser from 'phaser';
import { PAIRS } from '../data/pairs';
import { journal, newRun, saveSwitches, Switches, switches } from '../run';
import { SHEET } from '../assets';
import { PIXEL, SANS, SERIF } from './HudScene';

const W = 1280;
const H = 720;

const FUN: { key: keyof Switches; name: string; text: string }[] = [
  { key: 'mastery', name: 'Mastery', text: 'Perfect dodge slows time. The World keeps a fixed pattern order.' },
  { key: 'discovery', name: 'Discovery', text: 'Card pairs (cast two cards within 2 s) and the secret true ending.' },
  { key: 'story', name: 'Story', text: 'The Reader speaks, and your reading becomes the ending.' },
  { key: 'power', name: 'Power fantasy', text: 'A card you already hold can be offered again to upgrade it.' },
  { key: 'luck', name: 'Push your luck', text: 'Choose upright or reversed: harder domain, stronger skill.' },
];

export class TitleScene extends Phaser.Scene {
  private rows: Phaser.GameObjects.Text[] = [];

  constructor() {
    super('Title');
  }

  create(): void {
    this.rows = [];
    this.cameras.main.setBackgroundColor(0x07060a);
    this.lights.enable().setAmbientColor(0x1e1828);
    for (let y = 0; y < 15; y++) for (let x = 0; x < 27; x++) {
      this.add.image(x * 48, y * 48, SHEET, `floor_${1 + ((x * 5 + y * 3) % 8)}`).setOrigin(0).setScale(3).setPipeline('Light2D').setTint(0x7a6a90);
    }
    const l1 = this.lights.addLight(300, 330, 420, 0xffb060, 1.6);
    const l2 = this.lights.addLight(980, 330, 420, 0x80e0a0, 1.2);
    this.tweens.add({ targets: [l1, l2], intensity: '-=0.25', duration: 220, yoyo: true, repeat: -1 });
    this.add.image(W / 2, H / 2, 'vignette').setDisplaySize(W, H);

    const fool = this.add.image(300, 330, 'card_fool').setScale(3.4).setPipeline('Light2D').setAngle(-6);
    const world = this.add.image(980, 330, 'card_world').setScale(3.4).setPipeline('Light2D').setAngle(186);
    this.tweens.add({ targets: fool, y: 320, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: world, y: 340, duration: 2100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.add.sprite(300, 580, SHEET, 'elf_m_idle_anim_f0').setScale(4).setOrigin(0.5, 1).play('elf_m_idle_anim').setPipeline('Light2D');

    this.add.text(W / 2, 70, 'THE SPREAD', { fontFamily: SERIF, fontSize: '64px', color: '#f1e4c3', stroke: '#07060a', strokeThickness: 8 }).setOrigin(0.5);
    this.add.text(W / 2, 128, 'every run is a reading', { fontFamily: SANS, fontSize: '22px', color: '#b89ad0', fontStyle: 'italic' }).setOrigin(0.5);

    // Fun switches.
    this.add.text(W / 2, 190, 'Playtest switches  (click or press 1–5)', { fontFamily: SERIF, fontSize: '17px', color: '#f2b134' }).setOrigin(0.5);
    FUN.forEach((f, i) => {
      const t = this.add.text(W / 2 - 250, 225 + i * 52, '', { fontFamily: SANS, fontSize: '18px', color: '#f1e4c3', wordWrap: { width: 520 } })
        .setInteractive({ useHandCursor: true });
      t.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); this.toggle(i); });
      this.rows.push(t);
    });
    this.refresh();

    const pairs = `${journal.pairs.length} / ${PAIRS.length}`;
    this.add.text(W / 2, 505, `Journal · readings ${journal.endings.length} / 120 · pairs ${pairs} · walks ${journal.walks}${journal.trueEnding ? ' · true ending found' : ''}`, {
      fontFamily: SANS, fontSize: '17px', color: '#9a88a8',
    }).setOrigin(0.5);

    const start = this.add.text(W / 2, 580, 'Sit at the table', { fontFamily: SERIF, fontSize: '32px', color: '#07060a', backgroundColor: '#f2b134', padding: { x: 22, y: 10 } })
      .setOrigin(0.5).setInteractive({ useHandCursor: true });
    start.on('pointerdown', () => this.begin());
    this.tweens.add({ targets: start, scale: 1.04, duration: 700, yoyo: true, repeat: -1 });
    this.add.text(W / 2, 650, 'WASD move · mouse aim · click attack · SPACE dodge · Q E R cards · F1 debug', { fontFamily: PIXEL, fontSize: '14px', color: '#7a6a88' }).setOrigin(0.5);

    this.input.keyboard!.on('keydown', (ev: KeyboardEvent) => {
      const n = Number(ev.key);
      if (n >= 1 && n <= 5) this.toggle(n - 1);
      if (ev.key === 'Enter' || ev.key === ' ') this.begin();
    });
    this.cameras.main.fadeIn(500, 0, 0, 0);
  }

  private toggle(i: number): void {
    const k = FUN[i].key;
    if (k === 'mastery') return; // required in every build
    switches[k] = !switches[k];
    saveSwitches();
    this.refresh();
  }

  private refresh(): void {
    FUN.forEach((f, i) => {
      const on = switches[f.key];
      const lock = f.key === 'mastery' ? ' (always on)' : '';
      this.rows[i].setText(`${i + 1}  ${on ? '■' : '□'}  ${f.name}${lock}\n      ${f.text}`).setColor(on ? '#f1e4c3' : '#6a5a78');
    });
  }

  private begin(): void {
    newRun();
    this.cameras.main.fadeOut(500, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Reading'));
  }
}
