import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';
import { ReadingScene } from './scenes/ReadingScene';
import { GameScene } from './scenes/GameScene';
import { HudScene } from './scenes/HudScene';
import { EndScene } from './scenes/EndScene';
import { setupDebug } from './debug';
import { run } from './run';

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#07060a',
  pixelArt: true,
  roundPixels: true,
  render: { maxLights: 32 },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { mouse: { preventDefaultWheel: false } },
  scene: [BootScene, TitleScene, ReadingScene, GameScene, HudScene, EndScene],
});

setupDebug(game);
(window as unknown as { __tarot: unknown }).__tarot = { game, run };
