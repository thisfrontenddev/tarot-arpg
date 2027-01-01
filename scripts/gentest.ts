import { generateLevel, DEFAULT_GEN, GenParams } from '../src/gen/levelgen';
const modes: Partial<GenParams>[] = [
  {}, { fill: 0.36, cols: 110, rows: 80 }, { fill: 0.5 }, { mode: 'canyon', cols: 180, rows: 66 }, { mode: 'arena', cols: 80, rows: 80, arenaRadius: 27 },
];
for (const m of modes) {
  const t = performance.now();
  const lv = generateLevel(12345, { ...DEFAULT_GEN, ...m });
  let fl = 0; for (const v of lv.walk) fl += v;
  console.log(JSON.stringify(m), 'ms', (performance.now() - t).toFixed(0), 'floor%', (100 * fl / lv.walk.length).toFixed(0), 'pathlen', lv.distFromStart[lv.cellIndex(lv.exit.x, lv.exit.y)], 'contours', lv.contours.length);
  if (m.mode === 'canyon' || !m.mode && !m.fill) {
    let s = '';
    for (let y = 0; y < lv.rows; y += 2) { for (let x = 0; x < lv.cols; x += 1) s += lv.walk[y * lv.cols + x] ? '.' : '#'; s += '\n'; }
    console.log(s);
  }
}
