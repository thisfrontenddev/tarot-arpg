import { loadAssets } from './assets';
import { Game } from './game/game';
import { makePixelTextures } from './render/pixel';

async function boot() {
  await loadAssets();
  makePixelTextures();
  const game = new Game(document.getElementById('game')!, document.getElementById('hud')!);
  (window as unknown as { __game: Game }).__game = game;
}

boot();
