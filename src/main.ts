import Phaser from 'phaser';
import { setupDebug } from './debug';
import { run } from './run';
import { BootScene } from './scenes/BootScene';
import { ChoiceScene } from './scenes/ChoiceScene';
import { GameScene } from './scenes/GameScene';
import { ResultsScene } from './scenes/ResultsScene';
import { TitleScene } from './scenes/TitleScene';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#1a1020',
  banner: false,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { mouse: { preventDefaultWheel: false } },
  scene: [BootScene, TitleScene, ChoiceScene, GameScene, ResultsScene],
});

setupDebug(game);

// Handy for play-testing from the console.
(window as unknown as { __tarot: unknown }).__tarot = { game, run };
