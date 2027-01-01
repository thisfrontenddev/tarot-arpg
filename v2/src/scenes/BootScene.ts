import Phaser from 'phaser';
import { buildAssets, preloadAssets } from '../assets';
import { makePixelSprites } from '../pixel';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    preloadAssets(this);
  }

  async create(): Promise<void> {
    buildAssets(this);
    makePixelSprites(this);
    try {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
    } catch {
      /* fonts are optional */
    }
    this.scene.start('Game');
  }
}
