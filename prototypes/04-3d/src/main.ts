import { Game } from './game/game';
import { makeTextures } from './render/textures';
import * as models from './render/models';

async function boot() {
  await document.fonts.load('700 20px Cinzel').catch(() => undefined);
  makeTextures();
  const game = new Game(document.getElementById('game')!, document.getElementById('hud')!);
  (window as unknown as { __game: Game }).__game = game;
  // Dev: model builders, for close-up checks from the console.
  (window as unknown as { __models: typeof models }).__models = models;
}

boot();
