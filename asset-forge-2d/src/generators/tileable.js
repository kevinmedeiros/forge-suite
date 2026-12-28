// Asset Forge 2D - seamless tileable textures (wood planks, dungeon stone, brick, cobble, grass, dirt).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../core'), require('../noise'), require('../canvas'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.tileable = factory(root.AF2D.core, root.AF2D.noise, root.AF2D.canvas); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core, noise, canvasMod) {
'use strict';
const { Canvas } = canvasMod;

const PRESETS = {
  wood: { gen: 'wood', plank_count: 4, grain: 0.6, scratches: 0.35 },
  wood_dark: { gen: 'wood', plank_count: 5, grain: 0.7, scratches: 0.4, colors: ['#1a0f08', '#2e1c10', '#452a18', '#5c3a20', '#744a2a', '#8c5c36', '#a47044'] },
  dungeon_stone: { gen: 'stone', style: 'dungeon', rows: 4, cols: 3 },
  brick: { gen: 'stone', style: 'brick', rows: 8, cols: 4 },
  cobble: { gen: 'stone', style: 'cobble', cells: 6 },
  grass: { gen: 'ground', kind: 'grass' },
  dirt: { gen: 'ground', kind: 'dirt' },
};

/**
 * Generate a seamless texture.
 * opts: { preset='wood', seed=1, resolution=128, noise_density=1, plank_count, ramp_intensity=1, mode='smooth'|'pixel', colors, ... }
 */
function tileable(opts) {
  opts = opts || {};
  const preset = PRESETS[opts.preset || 'wood'];
  if (!preset) throw new Error('Unknown tileable preset: ' + opts.preset + ' (have ' + Object.keys(PRESETS).join(', ') + ')');
  const p = Object.assign({}, preset, opts, { tileable: true });
  let c;
  if (preset.gen === 'wood') c = noise.woodPlanks(p);
  else if (preset.gen === 'stone') c = noise.stoneTiles(p);
  else c = noise.ground(p);
  if (p.mode === 'pixel' && !p.palette) {
    // pixel-art crisp look: posterize to a limited ramp and apply light ordered dithering
    const colors = p.colors || defaultRamp(preset);
    const ramp = new core.Ramp(colors, { intensity: p.ramp_intensity == null ? 1 : p.ramp_intensity });
    c.quantize(ramp.toArray(p.pixel_colors || 6), { dither: p.dither == null ? 0.3 : p.dither });
  }
  return c;
}

function defaultRamp(preset) {
  const P = core.PALETTES;
  if (preset.gen === 'wood') return preset.colors || P.wood;
  if (preset.gen === 'stone') return preset.style === 'brick' ? ['#2a1512', '#4a241c', '#6e3528', '#8e4733', '#a85a40', '#c07255', '#d6907a'] : P.stone;
  return preset.kind === 'dirt' ? P.dirt : P.grass;
}

/** Repeat a tile nx by ny times (for seam inspection). */
function repeat(tile, nx, ny) {
  nx = nx || 2; ny = ny || nx;
  const out = new Canvas(tile.width * nx, tile.height * ny, { mode: tile.mode });
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) out.drawImage(tile, x * tile.width, y * tile.height);
  return out;
}

/**
 * Seamlessness metric. For each axis it compares the average colour jump across the wrap boundary
 * (right<->left for horizontal, bottom<->top for vertical) with the LARGEST average jump between any
 * pair of adjacent interior columns/rows. Structured textures (plank gaps, mortar lines) legitimately
 * contain big jumps, so the seam is fine when it is no stronger than the strongest interior feature.
 * ratio <= ~1.25 means the wrap looks like an ordinary part of the texture.
 */
function seamScore(tile) {
  const W = tile.width, H = tile.height;
  const diff = (x0, y0, x1, y1) => {
    const a = tile.getPixel(x0, y0), b = tile.getPixel(x1, y1);
    return (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3;
  };
  const cols = [];
  for (let x = 0; x < W - 1; x++) { let s = 0; for (let y = 0; y < H; y++) s += diff(x, y, x + 1, y); cols.push(s / H); }
  let s = 0;
  for (let y = 0; y < H; y++) s += diff(W - 1, y, 0, y);
  const seamX = s / H;
  const rows = [];
  for (let y = 0; y < H - 1; y++) { let t = 0; for (let x = 0; x < W; x++) t += diff(x, y, x, y + 1); rows.push(t / W); }
  s = 0;
  for (let x = 0; x < W; x++) s += diff(x, H - 1, x, 0);
  const seamY = s / W;
  const maxCol = Math.max(...cols), maxRow = Math.max(...rows);
  const mean = (a) => a.reduce((p, q) => p + q, 0) / a.length;
  return {
    horizontal: { seam: seamX, maxInterior: maxCol, interior: mean(cols), ratio: seamX / (maxCol || 1e-6) },
    vertical: { seam: seamY, maxInterior: maxRow, interior: mean(rows), ratio: seamY / (maxRow || 1e-6) },
  };
}

return { tileable, repeat, seamScore, PRESETS };
});
