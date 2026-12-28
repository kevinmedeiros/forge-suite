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
  '"': '.#.#.|.#.#.|.....|.....|.....|.....|.....',
  '#': '.#.#.|.#.#.|#####|.#.#.|#####|.#.#.|.#.#.',
  '$': '..#..|.####|#.#..|.###.|..#.#|####.|..#..',
  '&': '.##..|#..#.|#.#..|.#...|#.#.#|#..#.|.##.#',
  '*': '.....|..#..|#.#.#|.###.|#.#.#|..#..|.....',
  ';': '.....|.##..|.##..|.....|.##..|..#..|.#...',
  '<': '...#.|..#..|.#...|#....|.#...|..#..|...#.',
  '=': '.....|.....|#####|.....|#####|.....|.....',
  '>': '.#...|..#..|...#.|....#|...#.|..#..|.#...',
  '@': '.###.|#...#|#.###|#.#.#|#.###|#....|.###.',
  '[': '.###.|.#...|.#...|.#...|.#...|.#...|.###.',
  '\\': '#....|#....|.#...|..#..|...#.|....#|....#',
  ']': '.###.|...#.|...#.|...#.|...#.|...#.|.###.',
  '^': '..#..|.#.#.|#...#|.....|.....|.....|.....',
  _: '.....|.....|.....|.....|.....|.....|#####',
  '`': '.#...|..#..|.....|.....|.....|.....|.....',
  '{': '...#.|..#..|..#..|.#...|..#..|..#..|...#.',
  '|': '..#..|..#..|..#..|..#..|..#..|..#..|..#..',
  '}': '.#...|..#..|..#..|...#.|..#..|..#..|.#...',
  '~': '.....|.....|.#...|#.#.#|...#.|.....|.....',
};

// Accents are drawn outside the 5x7 cell (above it, or below it for the cedilla), so letters keep their full height.
// y = first row of the mark, counted from the top of the letter.
const MARKS = {
  '\u0300': { y: -3, rows: ['.#...', '..#..'] }, // grave
  '\u0301': { y: -3, rows: ['...#.', '..#..'] }, // acute
  '\u0302': { y: -3, rows: ['..#..', '.#.#.'] }, // circumflex
  '\u0303': { y: -3, rows: ['.##.#', '#..#.'] }, // tilde
  '\u0308': { y: -2, rows: ['.#.#.'] }, // diaeresis
  '\u0327': { y: 7, rows: ['..#..', '.##..'] }, // cedilla
};

const GLYPHS = {};
for (const k of Object.keys(G)) GLYPHS[k] = G[k].split('|').map((r) => r.replace(/\.+$/, (m, off, s) => m).padEnd(5, '.').slice(0, 5));

/** One cell per character: its 5x7 glyph and its accents. An accent that is not in MARKS leaves the plain letter. */
function toCells(text) {
  const str = String(text).toUpperCase().normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
  const cells = [];
  for (const ch of str) {
    const parts = Array.from(ch.normalize('NFD'));
    if (cells.length && /[\u0300-\u036f]/.test(parts[0])) { cells[cells.length - 1].marks.push(...parts.filter((p) => MARKS[p])); continue; }
    cells.push({ glyph: GLYPHS[parts[0]] || GLYPHS['?'], marks: GLYPHS[parts[0]] ? parts.slice(1).filter((p) => MARKS[p]) : [] });
  }
  return cells;
}

/** Size in pixels. h is always 7 rows; above/below is the extra space that the accents of this text use outside h. */
function measureText(text, scale, spacing) {
  scale = scale || 1; spacing = spacing == null ? 1 : spacing;
  const cells = toCells(text);
  const n = cells.length;
  let above = 0, below = 0;
  for (const { marks } of cells) for (const m of marks) {
    above = Math.max(above, -MARKS[m].y);
    below = Math.max(below, MARKS[m].y + MARKS[m].rows.length - 7);
  }
  return { w: n ? (n * 5 + (n - 1) * spacing) * scale : 0, h: 7 * scale, above: above * scale, below: below * scale };
}

/**
 * Draw bitmap text. opts: { scale=1, color='#fff', spacing=1, shadow, shadowOffset=1, align='left'|'center'|'right', outline }
 * x,y is the top-left of the letters (or anchor depending on align); accents go up to 3 rows above y and 2 below the text.
 */
function drawText(canvas, text, x, y, opts) {
  opts = opts || {};
  const scale = Math.max(1, Math.round(opts.scale || 1));
  const spacing = opts.spacing == null ? 1 : opts.spacing;
  const cells = toCells(text);
  const m = measureText(text, scale, spacing);
  let ox = Math.round(x);
  if (opts.align === 'center') ox -= Math.round(m.w / 2);
  else if (opts.align === 'right') ox -= m.w;
  const oy = Math.round(y);
  const paint = (dx, dy, color) => {
    let cx = ox + dx;
    const stamp = (rows, top) => {
      for (let gy = 0; gy < rows.length; gy++) for (let gx = 0; gx < 5; gx++) {
        if (rows[gy][gx] === '#') canvas.rect(cx + gx * scale, oy + dy + (top + gy) * scale, scale, scale, color);
      }
    };
    for (const { glyph, marks } of cells) {
      stamp(glyph, 0);
      for (const m of marks) stamp(MARKS[m].rows, MARKS[m].y);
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
