import Phaser from 'phaser';
import { CARD_BY_ID, CARDS, CardId } from './data/cards';
import { BOSS_STAGE, newRun, run, SKILL_KEYS } from './run';
import type { GameScene } from './scenes/GameScene';

/** F1 (or `) toggles a DOM overlay: seed, FPS, god mode, skip, open exit, grant card, jump to a domain. */
export function setupDebug(game: Phaser.Game): void {
  const el = document.getElementById('debug')!;
  const opts = CARDS.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
  el.innerHTML = `
    <h4>DEBUG · F1</h4>
    <pre id="dbg-info"></pre>
    <div class="row"><button id="dbg-god">God mode</button><button id="dbg-skip">Skip level</button><button id="dbg-open">Open exit</button><button id="dbg-kill">Kill all</button></div>
    <div class="row">Grant <select id="dbg-card">${opts}</select> to
      <select id="dbg-slot">${SKILL_KEYS.map((k, i) => `<option value="${i}">${k}</option>`).join('')}</select>
      <button id="dbg-grant">Go</button></div>
    <div class="row">Play domain <select id="dbg-dom">${opts}<option value="world">The World</option></select>
      <label><input type="checkbox" id="dbg-rev" style="width:auto"> rev</label><button id="dbg-play">Go</button></div>`;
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
  click('#dbg-open', () => game$()?.debugOpenExit());
  click('#dbg-kill', () => game$()?.debugKillAll());
  click('#dbg-grant', () => {
    const id = el.querySelector<HTMLSelectElement>('#dbg-card')!.value as CardId;
    const slot = Number(el.querySelector<HTMLSelectElement>('#dbg-slot')!.value);
    run.slots[slot] = { id, reversed: false, level: 1 };
    const gs = game$();
    if (gs) { gs.scene.stop('Hud'); gs.scene.launch('Hud', { game: gs }); }
  });
  click('#dbg-play', () => {
    const v = el.querySelector<HTMLSelectElement>('#dbg-dom')!.value;
    const rev = el.querySelector<HTMLInputElement>('#dbg-rev')!.checked;
    const keepGod = run.god;
    newRun();
    run.god = keepGod;
    if (v === 'world') {
      run.spread = [{ id: 'tower', reversed: false }, { id: 'star', reversed: false }, { id: 'hanged', reversed: false }];
      run.slots = run.spread.map((s) => ({ id: s.id, reversed: false, level: 1 }));
      run.stage = BOSS_STAGE;
    } else {
      run.spread = [{ id: v as CardId, reversed: rev }];
      run.slots = [{ id: v as CardId, reversed: rev, level: 1 }, null, null];
      run.stage = 0;
    }
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start('Game');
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
      `stage      ${run.stage}`,
      `fps        ${game.loop.actualFps.toFixed(0)}`,
      `spread     ${run.spread.map((s) => CARD_BY_ID[s.id].name.replace('The ', '') + (s.reversed ? '(R)' : '')).join(' / ') || '-'}`,
      `slots      ${run.slots.map((s) => (s ? CARD_BY_ID[s.id].name.replace('The ', '') + (s.level > 1 ? '+' + (s.level - 1) : '') : '-')).join(' / ')}`,
    ];
    if (gs?.player) lines.push(`domain     ${gs.domainName}`, `foes       ${gs.enemies.length}`, `player     ${gs.player.x.toFixed(0)}, ${gs.player.y.toFixed(0)}  hp ${gs.player.hp}`);
    info.textContent = lines.join('\n');
  }, 250);
}
