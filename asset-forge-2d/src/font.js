// Asset Forge 2D - tiny built-in 5x7 bitmap font (original, drawn for this replica) for labels on buttons/panels.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.AF2D = root.AF2D || {}; root.AF2D.font = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';

const G = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.###.',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '.###.|..#...|..#...|..#...|..#...|..#...|.###.',
  J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#',
  N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  2: '.###.|#...#|....#|...#.|..#..|.#...|#####',
  3: '#####|...#.|..#..|...#.|....#|#...#|.###.',
  4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '..##.|.#...|#....|####.|#...#|#...#|.###.',
  7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  9: '.###.|#...#|#...#|.####|....#|...#.|.##..',
  ' ': '.....|.....|.....|.....|.....|.....|.....',
  '.': '.....|.....|.....|.....|.....|.##..|.##..',
  ',': '.....|.....|.....|.....|.##..|..#..|.#...',
  ':': '.....|.##..|.##..|.....|.##..|.##..|.....',
  '!': '..#..|..#..|..#..|..#..|..#..|.....|..#..',
  '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  '-': '.....|.....|.....|.###.|.....|.....|.....',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '/': '....#|....#|...#.|..#..|.#...|#....|#....',
  '%': '##..#|##.#.|...#.|..#..|.#...|.#.##|#..##',
  "'": '..#..|..#..|.....|.....|.....|.....|.....',
  '(': '...#.|..#..|.#...|.#...|.#...|..#..|...#.',
  ')': '.#...|..#..|...#.|...#.|...#.|..#..|.#...',
};

const GLYPHS = {};
for (const k of Object.keys(G)) GLYPHS[k] = G[k].split('|').map((r) => r.replace(/\.+$/, (m, off, s) => m).padEnd(5, '.').slice(0, 5));

function measureText(text, scale, spacing) {
  scale = scale || 1; spacing = spacing == null ? 1 : spacing;
  const n = String(text).length;
  return { w: n ? (n * 5 + (n - 1) * spacing) * scale : 0, h: 7 * scale };
}

/**
 * Draw bitmap text. opts: { scale=1, color='#fff', spacing=1, shadow, shadowOffset=1, align='left'|'center'|'right', outline }
 * x,y is the top-left (or anchor depending on align).
 */
function drawText(canvas, text, x, y, opts) {
  opts = opts || {};
  const scale = Math.max(1, Math.round(opts.scale || 1));
  const spacing = opts.spacing == null ? 1 : opts.spacing;
  const str = String(text).toUpperCase();
  const m = measureText(str, scale, spacing);
  let ox = Math.round(x);
  if (opts.align === 'center') ox -= Math.round(m.w / 2);
  else if (opts.align === 'right') ox -= m.w;
  const oy = Math.round(y);
  const paint = (dx, dy, color) => {
    let cx = ox + dx;
    for (const ch of str) {
      const g = GLYPHS[ch] || GLYPHS['?'];
      for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) {
        if (g[gy][gx] === '#') canvas.rect(cx + gx * scale, oy + dy + gy * scale, scale, scale, color);
      }
      cx += (5 + spacing) * scale;
    }
  };
  if (opts.outline) {
    const o = scale;
    for (const [dx, dy] of [[-o, 0], [o, 0], [0, -o], [0, o], [-o, -o], [o, -o], [-o, o], [o, o]]) paint(dx, dy, opts.outline);
  }
  if (opts.shadow) paint(opts.shadowOffset == null ? scale : opts.shadowOffset, opts.shadowOffset == null ? scale : opts.shadowOffset, opts.shadow);
  paint(0, 0, opts.color || '#ffffff');
  return m;
}

return { GLYPHS, drawText, measureText };
});
