// Asset Forge 2D - sprite generator: pixel maps, layered parts, symmetry, outline, shading ramps, sprite sheets.
'use strict';
const core = require('../core');
const { Canvas } = require('../canvas');
const { parseColor, shade, makeRamp, createRng, hashSeed } = core;

/**
 * Parse a pixel map (array of strings) with a char->color legend into a Canvas.
 * '.' and ' ' are transparent. opts: { scale, mode, outline, outlineColor, symmetry }
 */
function fromPixelMap(rows, legend, opts) {
  opts = opts || {};
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const c = new Canvas(w, h, { mode: 'pixel', seed: opts.seed });
  for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) {
    const ch = rows[y][x];
    if (ch === '.' || ch === ' ') continue;
    const col = legend[ch];
    if (col == null) throw new Error('fromPixelMap: char "' + ch + '" missing in legend');
    c.setPixel(x, y, col);
  }
  if (opts.symmetry) c.mirrorLeftToRight();
  if (opts.shading) autoShade(c, opts.shading === true ? {} : opts.shading);
  if (opts.outline) c.outline(opts.outlineColor || '#1a1410', { width: typeof opts.outline === 'number' ? opts.outline : 1 });
  return opts.scale && opts.scale > 1 ? c.scaleNearest(opts.scale) : c;
}

/**
 * Automatic pixel-art shading from a top-left light.
 * For each opaque pixel, if the pixel towards the light is empty -> highlight; if the pixel away from light is empty -> shadow.
 * Uses each pixel's own color to derive highlight/shadow tones (ramp), so multi-material sprites keep their hues.
 * opts: { light: [-1,-1], highlight: 0.28, shadow: 0.3, rim: false, bands: true }
 */
function autoShade(c, opts) {
  opts = opts || {};
  const lx = opts.light ? opts.light[0] : -1, ly = opts.light ? opts.light[1] : -1;
  const hi = opts.highlight == null ? 0.28 : opts.highlight;
  const sh = opts.shadow == null ? 0.3 : opts.shadow;
  const src = c.clone();
  const opaque = (x, y) => x >= 0 && y >= 0 && x < c.width && y < c.height && src.data[(y * c.width + x) * 4 + 3] > 127;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4;
    if (src.data[i + 3] <= 127) continue;
    const base = [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]];
    const towardLight = !opaque(x + lx, y + ly);
    const awayLight = !opaque(x - lx, y - ly);
    const sideLight = !opaque(x + lx, y) || !opaque(x, y + ly);
    const sideDark = !opaque(x - lx, y) || !opaque(x, y - ly);
    let col = base;
    if (towardLight) col = shade(base, hi);
    else if (sideLight && !awayLight) col = shade(base, hi * 0.5);
    if (awayLight) col = shade(col, -sh);
    else if (sideDark && !towardLight) col = shade(col, -sh * 0.5);
    c.data[i] = col[0]; c.data[i + 1] = col[1]; c.data[i + 2] = col[2];
  }
  return c;
}

/**
 * Layered sprite: parts drawn back-to-front, optional symmetry, per-part shading, global outline.
 * def: {
 *   width, height, seed, symmetry: true,
 *   palette: { key: color },
 *   parts: [ { map: [strings], legend?: {ch: key|color}, offset?: [x,y], shade?: bool|opts, mirror?: bool } ],
 *   outline: true | width, outlineColor,
 *   scale
 * }
 * When symmetry is on, parts are authored for the LEFT half and mirrored (center column kept).
 */
function layeredSprite(def) {
  const W = def.width || Math.max(...def.parts.map((p) => Math.max(...p.map.map((r) => r.length)) + ((p.offset || [0, 0])[0])));
  const H = def.height || Math.max(...def.parts.map((p) => p.map.length + ((p.offset || [0, 0])[1])));
  const c = new Canvas(W, H, { mode: 'pixel', seed: def.seed });
  const pal = def.palette || {};
  for (const part of def.parts) {
    const legend = {};
    const src = part.legend || {};
    const layer = new Canvas(W, H, { mode: 'pixel', seed: def.seed });
    const [ox, oy] = part.offset || [0, 0];
    for (let y = 0; y < part.map.length; y++) for (let x = 0; x < part.map[y].length; x++) {
      const ch = part.map[y][x];
      if (ch === '.' || ch === ' ') continue;
      let col = src[ch] != null ? src[ch] : pal[ch];
      if (col == null) throw new Error('layeredSprite: unknown key "' + ch + '"');
      if (pal[col] != null) col = pal[col];
      layer.setPixel(x + ox, y + oy, col);
    }
    if (part.shade) autoShade(layer, part.shade === true ? {} : part.shade);
    c.drawImage(layer, 0, 0);
  }
  if (def.symmetry) c.mirrorLeftToRight();
  if (def.shading) autoShade(c, def.shading === true ? {} : def.shading);
  if (def.outline) c.outline(def.outlineColor || '#1a1410', { width: typeof def.outline === 'number' ? def.outline : 1 });
  return def.scale && def.scale > 1 ? c.scaleNearest(def.scale) : c;
}

// ---------- built-in base sprites (original pixel maps for this replica) ----------

const HERO_PALETTE = {
  o: '#1a1410', s: '#e8b88a', S: '#b8825a', h: '#6b4428', H: '#9c6b3c', t: '#3f6b8a', T: '#2a4a66',
  b: '#5a3a22', B: '#3b2a20', p: '#3a3f55', k: '#2a2f45', e: '#1a1410', w: '#f4e8c8', g: '#d8a83a',
};

// 16x20 hero facing front. Authored full; symmetry optional.
const HERO = [
  '................',
  '.....hhhhhh.....',
  '....hhHHHHhh....',
  '...hhHHhhHHhh...',
  '...hhsssssshh...',
  '...hssssssssh...',
  '...hsesssses h..'.replace(' ', 'h'),
  '....ssssssss....',
  '....sSssssSs....',
  '.....sSSSSs.....',
  '...tttttttttt...',
  '..sttTttttTtts..',
  '..stttttttttts..',
  '..SsttggggttsS..',
  '...bbbbbbbbbb...',
  '....pppppppp....',
  '....ppp..ppp....',
  '....ppp..ppp....',
  '...BBBB..BBBB...',
  '................',
];

const SLIME_PALETTE = { g: '#5fae4a', G: '#3f7f33', l: '#a8dc7a', e: '#1a1410', w: '#ffffff' };
const SLIME = [
  '................',
  '................',
  '................',
  '................',
  '......gggg......',
  '....ggllllgg....',
  '...ggllllllgg...',
  '..ggllllllllgg..',
  '..gggggggggggg..',
  '.ggggeggggegggg.',
  '.ggggewgggewggg.',
  '.gggggggggggggg.',
  '.gGggggggggggGg.',
  '.gGGggggggggGGg.',
  '..GGGGGGGGGGGG..',
  '...GGGGGGGGGG...',
];

const COIN_PALETTE = { g: '#e8b83a', G: '#b8862a', l: '#fff0a0', d: '#7a5418' };
const COIN = [
  '................',
  '.....dddddd.....',
  '...ddlllllldd...',
  '..dllgggggglld..',
  '..dlggGGGGggld..',
  '.dlggGGllGGggld.',
  '.dlggGGllGGggld.',
  '.dlggGGllGGggld.',
  '.dlggGGllGGggld.',
  '.dGggGGllGGggGd.',
  '..dGggGGGGggGd..',
  '..ddGggggggGdd..',
  '...dddGGGGddd...',
  '.....dddddd.....',
  '................',
  '................',
];

const HEART_PALETTE = { r: '#d83a3a', R: '#8e1f2a', l: '#ff8a80', d: '#4a1018' };
const HEART = [
  '................',
  '..dddd...dddd...',
  '.dlllrd.drrrrd..',
  '.dlrrrddrrrrr d.'.replace(' ', 'r'),
  '.dlrrrrrrrrrrd..',
  '.drrrrrrrrrrrd..',
  '..drrrrrrrrrd...',
  '...drrrrrrrd....',
  '....drrrrrd.....',
  '.....drrrd......',
  '......drd.......',
  '.......d........',
  '................',
  '................',
  '................',
  '................',
];

const TEMPLATES = {
  hero: { map: HERO, palette: HERO_PALETTE },
  slime: { map: SLIME, palette: SLIME_PALETTE },
  coin: { map: COIN, palette: COIN_PALETTE },
  heart: { map: HEART, palette: HEART_PALETTE },
};

/**
 * Render a built-in template ('hero' | 'slime' | 'coin' | 'heart') with options.
 * opts: { palette (overrides), outline=true, outlineColor, shading=false, scale=1, recolor: {key: color} }
 */
function template(name, opts) {
  opts = opts || {};
  const t = TEMPLATES[name];
  if (!t) throw new Error('Unknown sprite template: ' + name + ' (have ' + Object.keys(TEMPLATES).join(', ') + ')');
  const legend = Object.assign({}, t.palette, opts.palette || {}, opts.recolor || {});
  return fromPixelMap(t.map, legend, { outline: opts.outline !== false, outlineColor: opts.outlineColor || legend.o || '#1a1410', shading: opts.shading, scale: opts.scale, seed: opts.seed });
}

/**
 * Pack sprites into a sheet. items: array of Canvas or { name, image }.
 * opts: { columns, padding=0, layout='grid'|'row' }
 * Returns { image: Canvas, frames: { name: { x, y, w, h } } }
 */
function packSheet(items, opts) {
  opts = opts || {};
  const list = items.map((it, i) => (it instanceof Canvas ? { name: 'frame_' + i, image: it } : it));
  const pad = opts.padding || 0;
  const cols = opts.layout === 'row' ? list.length : (opts.columns || Math.ceil(Math.sqrt(list.length)));
  const rows = Math.ceil(list.length / cols);
  const cw = Math.max(...list.map((it) => it.image.width));
  const ch = Math.max(...list.map((it) => it.image.height));
  const mode = list[0].image.mode;
  const sheet = new Canvas(cols * (cw + pad) + pad, rows * (ch + pad) + pad, { mode });
  const frames = {};
  list.forEach((it, i) => {
    const cx = i % cols, cy = Math.floor(i / cols);
    const x = pad + cx * (cw + pad) + (opts.align === 'topleft' ? 0 : Math.floor((cw - it.image.width) / 2));
    const y = pad + cy * (ch + pad) + (opts.align === 'topleft' ? 0 : ch - it.image.height); // bottom aligned (feet)
    sheet.drawImage(it.image, x, y);
    frames[it.name] = { x, y, w: it.image.width, h: it.image.height };
  });
  return { image: sheet, frames, cell: { w: cw, h: ch }, columns: cols, rows };
}

/**
 * Simple idle/bob animation frames of a sprite (pixel-art friendly: 1px bob + squash).
 * Returns array of canvases with identical size (sprite + 2px margin).
 */
function bobFrames(sprite, count) {
  count = count || 4;
  const out = [];
  const offsets = [0, -1, 0, 1];
  for (let i = 0; i < count; i++) {
    const c = new Canvas(sprite.width + 2, sprite.height + 2, { mode: sprite.mode });
    c.drawImage(sprite, 1, 1 + offsets[i % 4]);
    out.push(c);
  }
  return out;
}

module.exports = { fromPixelMap, layeredSprite, autoShade, template, packSheet, bobFrames, TEMPLATES };
