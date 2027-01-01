import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#0b090e',
  pixelArt: true,
  roundPixels: true,
  render: { maxLights: 32 },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { mouse: { preventDefaultWheel: false } },
  scene: [BootScene, GameScene],
});

(window as unknown as { __tarot: unknown }).__tarot = { game };
