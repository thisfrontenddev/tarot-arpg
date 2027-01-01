/**
 * Small pixel sprites the CC0 pack does not have, drawn in its style
 * (dark outline, 16 px grid). Each sprite is rows of palette characters.
 */
import Phaser from 'phaser';

const PAL: Record<string, string> = {
  k: '#1b1720', // outline
  K: '#2b2633',
  G: '#4d4a55', // iron
  g: '#8a8f99',
  b: '#5a3b24', // wood
  B: '#7a5232',
  y: '#ffd866', // flame
  Y: '#fff4c2',
  o: '#f08a2c',
  r: '#c8402c',
  c: '#7fe0ff', // crystal
  C: '#c8f6ff',
  t: '#2f8f9f',
  T: '#1f5a66',
  p: '#9b7fd1', // moon glass
  P: '#d9c8ff',
  d: '#3a2f55',
  w: '#ffffff',
  s: '#f2b134', // star
  S: '#fff0b0',
};

function sprite(scene: Phaser.Scene, key: string, rows: string[]): void {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = PAL[row[x]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, cv);
}

export function makePixelSprites(scene: Phaser.Scene): void {
  // Wall torch, 3 flame frames. Bracket sits on a wall face.
  const bracket = ['...kk...', '..kGGk..', '..GggG..', '...kk...', '...bb...', '...bB...', '...bb...', '...kk...'];
  sprite(scene, 'torch_0', ['...y....', '..yYy...', '..oYyo..', '..oyyo..', '...oo...', ...bracket]);
  sprite(scene, 'torch_1', ['....y...', '...yYy..', '..oyYo..', '..oyyo..', '...oo...', ...bracket]);
  sprite(scene, 'torch_2', ['...y....', '...Yy...', '..oyYy..', '..ooyo..', '...oo...', ...bracket]);

  // Standing brazier for floors.
  const bowl = ['.kkkkkkk.', 'kGgggggGk', '.kGGGGGk.', '..kGGGk..', '...kGk...', '...kGk...', '..kGGGk..', '.kkkkkkk.'];
  sprite(scene, 'brazier_0', ['...y.y...', '..yYyYy..', '.oyYYYyo.', '.ooyyyoo.', ...bowl]);
  sprite(scene, 'brazier_1', ['....y....', '..yYYy...', '.oyYYyyo.', '.oooyyoo.', ...bowl]);
  sprite(scene, 'brazier_2', ['..y...y..', '..yYyYy..', '.oyyYYyo.', '.oyyyooo.', ...bowl]);

  // Moon lantern: unlit and lit.
  const lantern = (g: string, G: string) => [
    '....kk....', '...k..k...', '..kkkkkk..', '.kGGGGGGk.', `.kG${g}${g}${g}${g}Gk.`, `.kG${g}${G}${G}${g}Gk.`,
    `.kG${g}${G}${G}${g}Gk.`, `.kG${g}${g}${g}${g}Gk.`, '.kGGGGGGk.', '..kkkkkk..', '....kk....', '....kk....',
    '....kk....', '...kGGk...', '..kkkkkk..',
  ];
  sprite(scene, 'lantern_off', lantern('d', 'd'));
  sprite(scene, 'lantern_on', lantern('p', 'P'));

  // Hanged Man seal crystal.
  sprite(scene, 'seal', [
    '.....kk.....', '....kCck....', '...kCcctk...', '...kCcctk...', '..kCcccttk..', '..kCcccttk..', '..kccccttk..',
    '.kCcccctTtk.', '.kCcccctTtk.', '.kccccctTTk.', '..kcccttTk..', '..kcccttTk..', '...kcctTk...', '...kcctTk...',
    '....kctk....', '.kkkkkkkkkk.', 'kGgggggggGGk', '.kkkkkkkkkk.',
  ]);

  // Falling star pickup.
  sprite(scene, 'star_pickup', [
    '....k....', '...kSk...', '...ksk...', '.kkSsSkk.', 'kSsSwSsSk', '.kkSsSkk.', '...ksk...', '...kSk...', '....k....',
  ]);

  // Projectiles and fx.
  sprite(scene, 'bolt', ['.kk.', 'kcCk', 'kCck', '.kk.']);
  sprite(scene, 'orb', ['..kkk..', '.kpPpk.', 'kpPwPpk', 'kPwwwPk', 'kpPwPpk', '.kpPpk.', '..kkk..']);
  sprite(scene, 'pstar', ['..k..', '.ksk.', 'ksSsk', '.ksk.', '..k..']);
  sprite(scene, 'spark', ['ww', 'ww']);
  sprite(scene, 'meteor', ['..kkk..', '.korrk.', 'koyyork', 'kyYYyok', 'koyyork', '.korrk.', '..kkk..']);

  // Soft round shadow and light blob (not pixel art; smooth on purpose).
  const shadow = document.createElement('canvas');
  shadow.width = 16;
  shadow.height = 6;
  const sctx = shadow.getContext('2d')!;
  sctx.fillStyle = 'rgba(0,0,0,0.45)';
  sctx.beginPath();
  sctx.ellipse(8, 3, 7, 2.6, 0, 0, Math.PI * 2);
  sctx.fill();
  if (scene.textures.exists('shadow')) scene.textures.remove('shadow');
  scene.textures.addCanvas('shadow', shadow);

  // Vertical gradient used for ambient occlusion under wall faces.
  const ao = document.createElement('canvas');
  ao.width = 16;
  ao.height = 12;
  const actx = ao.getContext('2d')!;
  const grd = actx.createLinearGradient(0, 0, 0, 12);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  actx.fillStyle = grd;
  actx.fillRect(0, 0, 16, 12);
  if (scene.textures.exists('ao')) scene.textures.remove('ao');
  scene.textures.addCanvas('ao', ao);

  // Soft additive glow for flames and spells.
  const glow = document.createElement('canvas');
  glow.width = 64;
  glow.height = 64;
  const gctx = glow.getContext('2d')!;
  const rg = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,0.9)');
  rg.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  gctx.fillStyle = rg;
  gctx.fillRect(0, 0, 64, 64);
  if (scene.textures.exists('glow')) scene.textures.remove('glow');
  scene.textures.addCanvas('glow', glow);

  // Foreground silhouettes (drawn black, parallax layer).
  sprite(scene, 'fg_chain', Array.from({ length: 40 }, (_, y) => (y % 4 === 0 ? '.kkk.' : y % 4 === 2 ? 'k...k' : '.k.k.')));
  sprite(scene, 'fg_root', [
    'kkkkkkkkkk', '.kkkkkkkk.', '..kkkkkk..', '..kk.kkk..', '.kk...kk..', '.k....kk..', 'kk.....k..', 'k......kk.',
    '.......k..', '......kk..', '......k...', '.....kk...', '.....k....', '.....k....', '....k.....',
  ]);

  // Screen vignette.
  const vig = document.createElement('canvas');
  vig.width = 320;
  vig.height = 180;
  const vctx = vig.getContext('2d')!;
  const vg = vctx.createRadialGradient(160, 90, 50, 160, 90, 190);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(0.7, 'rgba(0,0,0,0.35)');
  vg.addColorStop(1, 'rgba(0,0,0,0.85)');
  vctx.fillStyle = vg;
  vctx.fillRect(0, 0, 320, 180);
  if (scene.textures.exists('vignette')) scene.textures.remove('vignette');
  scene.textures.addCanvas('vignette', vig);

  for (const k of ['torch', 'brazier']) {
    if (!scene.anims.exists(k)) {
      scene.anims.create({ key: k, frames: [0, 1, 2].map((i) => ({ key: `${k}_${i}` })), frameRate: 8, repeat: -1 });
    }
  }
}
