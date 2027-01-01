import Phaser from 'phaser';
import { buildAssets, preloadAssets } from '../assets';
import { makePixelSprites } from '../pixel';
import { makeCardTextures } from '../ui/cardArt';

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
      const loads = ['8px "Pixelify Sans"', '16px Cinzel', '16px "Alegreya Sans"', 'italic 16px "Alegreya Sans"'].map((f) => document.fonts.load(f));
      await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 2500))]);
    } catch {
      /* fonts are optional */
    }
    makeCardTextures(this);
    this.scene.start('Title');
  }
}
