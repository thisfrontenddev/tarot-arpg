import Phaser from 'phaser';
import { CARD_BY_ID, CARDS, CardId } from './data/cards';
import { newRun, run, SKILL_KEYS } from './run';
import type { GameScene } from './scenes/GameScene';

/** F1 (or `) toggles a DOM overlay: seed, FPS, god mode, skip level, grant card. */
export function setupDebug(game: Phaser.Game): void {
  const el = document.getElementById('debug')!;
  el.innerHTML = `
    <h4>DEBUG · F1</h4>
    <pre id="dbg-info"></pre>
    <div class="row"><button id="dbg-god">God mode</button><button id="dbg-skip">Skip level</button><button id="dbg-kill">Kill all</button></div>
    <div class="row">Grant
      <select id="dbg-card">${CARDS.map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}</select>
      to <select id="dbg-slot">${SKILL_KEYS.map((k, i) => `<option value="${i}">${k}</option>`).join('')}</select>
      <button id="dbg-grant">Go</button></div>
    <div class="row"><input id="dbg-seed" placeholder="seed" /><button id="dbg-run">New run</button></div>`;
  const info = el.querySelector<HTMLPreElement>('#dbg-info')!;
  const god = el.querySelector<HTMLButtonElement>('#dbg-god')!;
  const game$ = (): GameScene | null => (game.scene.isActive('Game') ? (game.scene.getScene('Game') as GameScene) : null);

  const click = (id: string, fn: () => void) =>
    el.querySelector<HTMLButtonElement>(id)!.addEventListener('click', (ev) => {
      fn();
      (ev.currentTarget as HTMLElement).blur();
    });
  click('#dbg-god', () => {
    run.god = !run.god;
    god.classList.toggle('on', run.god);
  });
  click('#dbg-skip', () => game$()?.debugSkip());
  click('#dbg-kill', () => game$()?.debugKillAll());
  click('#dbg-grant', () => {
    const id = el.querySelector<HTMLSelectElement>('#dbg-card')!.value as CardId;
    const slot = Number(el.querySelector<HTMLSelectElement>('#dbg-slot')!.value);
    const gs = game$();
    if (gs) gs.debugGrant(slot, id);
    else run.slots[slot] = id;
  });
  click('#dbg-run', () => {
    const v = Number(el.querySelector<HTMLInputElement>('#dbg-seed')!.value);
    newRun(Number.isFinite(v) && v > 0 ? v >>> 0 : undefined);
    for (const s of game.scene.getScenes(true)) s.scene.stop();
    game.scene.start('Choice', { mode: 'start' });
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F1' || e.code === 'Backquote') {
      e.preventDefault();
      el.hidden = !el.hidden;
    }
  });

  setInterval(() => {
    if (el.hidden) return;
    const gs = game$();
    const lines = [
      `run seed   ${run.seed}`,
      `level      ${run.level}${gs ? `  seed ${gs.levelSeed}` : ''}`,
      `theme      ${gs ? gs.theme.name : '-'}`,
      `fps        ${game.loop.actualFps.toFixed(0)}`,
      `spread     ${run.slots.map((s) => (s ? CARD_BY_ID[s].name.replace('The ', '') : '-')).join(' / ')}`,
    ];
    if (gs) lines.push(`foes       ${gs.enemies.length}`, `player     ${gs.player.x.toFixed(0)}, ${gs.player.y.toFixed(0)}  hp ${Math.ceil(gs.player.hp)}`);
    info.textContent = lines.join('\n');
  }, 250);
}
