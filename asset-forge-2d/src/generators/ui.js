// Asset Forge 2D - UI generator: 9-slice panels, buttons (normal/hover/pressed/disabled), bars, slots.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../core'), require('../noise'), require('../canvas'), require('../font'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.ui = factory(root.AF2D.core, root.AF2D.noise, root.AF2D.canvas, root.AF2D.font); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core, noise, canvasMod, font) {
'use strict';
const { Canvas, sdRoundRect } = canvasMod;
const { parseColor, shade, mix, clamp, hashSeed } = core;

/**
 * UI themes. frame: 'wood' | 'metal' | 'stone'; fill: 'parchment' | 'dark' | 'leather' | 'stone'
 */
const THEMES = {
  parchment: {
    frame: 'wood', fill: 'parchment',
    frameColors: ['#2a1a10', '#4a2e1a', '#6e4526', '#8f5e33', '#b07a45', '#cc9a60'],
    fillColors: ['#8a6438', '#b08a52', '#cfa972', '#e2c592', '#f0dcb0'],
    border: '#1e120a', highlight: '#f0d49a', shadow: '#3a2414',
    text: '#3a2414', textShadow: '#f6e8c8', accent: '#a8322a',
  },
  dark: {
    frame: 'metal', fill: 'dark',
    frameColors: ['#1a1b20', '#2e3138', '#474b55', '#646975', '#8a909c', '#b4bac4'],
    fillColors: ['#14151a', '#1d1f26', '#262932', '#30343e', '#3a3f4a'],
    border: '#0b0b0e', highlight: '#c9a24a', shadow: '#0a0a0c',
    text: '#efe3c4', textShadow: '#0b0b0e', accent: '#c9a24a',
  },
  stone: {
    frame: 'stone', fill: 'stone',
    frameColors: ['#1e1f24', '#33363d', '#4c5058', '#676c75', '#838993', '#a3a8b0'],
    fillColors: ['#23252b', '#2f323a', '#3b3f48', '#474c56', '#545a64'],
    border: '#101115', highlight: '#a3a8b0', shadow: '#15161a',
    text: '#e6e2d6', textShadow: '#101115', accent: '#6aa0d8',
  },
  forest: {
    frame: 'wood', fill: 'leather',
    frameColors: ['#1f2414', '#33401f', '#4a5a2a', '#62743a', '#7f914c', '#9cae66'],
    fillColors: ['#2b3320', '#38432a', '#465434', '#54643e', '#627448'],
    border: '#12160b', highlight: '#c8d890', shadow: '#1a2010',
    text: '#f0f0d8', textShadow: '#12160b', accent: '#e0b84a',
  },
};

function themeOf(t) {
  if (!t) return THEMES.parchment;
  if (typeof t === 'string') { if (!THEMES[t]) throw new Error('Unknown UI theme: ' + t); return THEMES[t]; }
  return Object.assign({}, THEMES[t.base || 'parchment'], t);
}

function fillMaterial(fill, theme, seed, opts) {
  const S = fill.width;
  const colors = opts.fillColors || theme.fillColors;
  const ramp = new core.Ramp(colors, { intensity: opts.ramp_intensity == null ? 1 : opts.ramp_intensity });
  const sd = hashSeed(seed);
  if (opts.fill === 'wood') {
    const tex = noise.woodPlanks({ seed, resolution: S, plank_count: opts.plank_count || 4, colors: theme.frameColors });
    fill.drawImage(tex, 0, 0);
    return;
  }
  const dark = theme.fill !== 'parchment';
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const n = noise.fbm(u * 4, v * 4, sd + 1, { octaves: 4 });
    const fib = noise.valueNoise(x * 0.35, y * 0.12, sd + 2);
    let t = 0.62 + (n - 0.5) * 0.28 + (fib - 0.5) * 0.08;
    const ex = Math.min(x, S - 1 - x) / (S / 2), ey = Math.min(y, S - 1 - y) / (S / 2);
    t -= (1 - core.smoothstep(0, 0.35, Math.min(ex, ey))) * (dark ? 0.18 : 0.22);
    t += (1 - v) * 0.06 - 0.03;
    fill.setPixel(x, y, ramp.sample(t));
  }
}

/**
 * Create a 9-slice panel SOURCE image (square texture with fixed corners) and its margins.
 * opts: { theme, size=48, border=8 (frame thickness), corner (margin size), seed=1, radius, mode, rivets=true, inset=true }
 * Returns { image, margins: {left,right,top,bottom}, theme, border }
 */
function panelSource(opts) {
  opts = opts || {};
  const theme = themeOf(opts.theme);
  const S = Math.round(opts.size || 48);
  const b = Math.round(opts.border == null ? 8 : opts.border);
  const seed = opts.seed == null ? 1 : opts.seed;
  const mode = opts.mode || 'smooth';
  const radius = opts.radius == null ? Math.max(2, Math.round(b * 0.5)) : opts.radius;
  const c = new Canvas(S, S, { mode, seed });
  const border = parseColor(theme.border);
  const px0 = mode === 'pixel';

  c.roundedRect(0, 0, S, S, radius, border);

  const frame = new Canvas(S, S, { mode, seed });
  if (theme.frame === 'wood') {
    frame.drawImage(noise.woodPlanks({ seed, resolution: S, plank_count: 3, segments: 1, colors: theme.frameColors, grain: 0.7, scratches: 0.25, bevel: 0.2, knots: 0 }), 0, 0);
  } else if (theme.frame === 'stone') {
    frame.drawImage(noise.stoneTiles({ seed, resolution: S, rows: 2, cols: 2, colors: theme.frameColors, cracks: 0.2 }), 0, 0);
  } else {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = noise.valueNoise(x * 0.9, y * 0.15, hashSeed(seed) + 3);
      frame.setPixel(x, y, new core.Ramp(theme.frameColors).sample(0.5 + (n - 0.5) * 0.25 + (0.5 - y / S) * 0.25));
    }
  }
  const outer = sdRoundRect(S / 2, S / 2, S / 2 - 1, S / 2 - 1, Math.max(0, radius - 1));
  const inner = sdRoundRect(S / 2, S / 2, S / 2 - b, S / 2 - b, Math.max(0, radius - b * 0.5));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = x + 0.5, py = y + 0.5;
    const co = px0 ? (outer(px, py) < 0 ? 1 : 0) : clamp(0.5 - outer(px, py), 0, 1);
    const ci = px0 ? (inner(px, py) < 0 ? 1 : 0) : clamp(0.5 - inner(px, py), 0, 1);
    const cov = co * (1 - ci);
    if (cov <= 0) continue;
    let col = frame.getPixel(x, y);
    const dOut = -outer(px, py);
    const dIn = inner(px, py);
    const lit = py < S / 2 || px < S / 2;
    if (dOut < 2) col = mix(col, lit ? theme.highlight : theme.shadow, 0.4);
    if (dIn < 1.5 && ci < 0.5) col = mix(col, theme.shadow, 0.5);
    c.blendPixel(x, y, col, cov);
  }

  const fill = new Canvas(S, S, { mode, seed });
  fillMaterial(fill, theme, seed, opts);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = x + 0.5, py = y + 0.5;
    const ci = px0 ? (inner(px, py) < -0.5 ? 1 : 0) : clamp(-inner(px, py), 0, 1);
    if (ci <= 0) continue;
    let col = fill.getPixel(x, y);
    if (opts.inset !== false) {
      const d = -inner(px, py);
      const k = 1 - core.smoothstep(0, b * 0.6, d);
      col = mix(col, theme.shadow, k * 0.35 * (py < S / 2 ? 1 : 0.55));
    }
    c.blendPixel(x, y, col, ci);
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = inner(x + 0.5, y + 0.5);
    if (Math.abs(d + 0.5) < 0.6) c.blendPixel(x, y, border, px0 ? 1 : 0.8);
  }

  if (opts.rivets !== false) {
    const r = Math.max(1.2, b * 0.22);
    const p = b / 2 + 0.5;
    const rivetCol = theme.frame === 'wood' ? '#c9a24a' : theme.highlight;
    for (const [rx, ry] of [[p, p], [S - p, p], [p, S - p], [S - p, S - p]]) {
      c.circle(rx + 0.4, ry + 0.5, r + 0.6, border);
      c.circle(rx, ry, r, shade(rivetCol, -0.25));
      c.circle(rx - r * 0.25, ry - r * 0.3, r * 0.55, shade(rivetCol, 0.35));
    }
  }
  const m = Math.round(opts.corner || b + Math.max(3, Math.round(b * 0.5)));
  return { image: c, margins: { left: m, right: m, top: m, bottom: m }, theme, border: b };
}

/** 9-slice panel of any size. opts: panelSource opts + { scale (corner scale), tile, source } */
function panel(w, h, opts) {
  opts = opts || {};
  const src = opts.source || panelSource(opts);
  const c = new Canvas(w, h, { mode: opts.mode || 'smooth', seed: opts.seed });
  c.nineSlice(src.image, 0, 0, w, h, src.margins, { scale: opts.scale || 1, mode: opts.tile ? 'tile' : 'stretch' });
  c.nineSliceInfo = { source: src.image, margins: src.margins };
  return c;
}

/**
 * Button. opts: { theme, state: 'normal'|'hover'|'pressed'|'disabled', label, labelScale, seed, mode, radius, border, icon, depth }
 */
function button(w, h, opts) {
  opts = opts || {};
  const state = opts.state || 'normal';
  const theme = Object.assign({}, themeOf(opts.theme));
  const b = Math.round(opts.border == null ? Math.max(3, Math.round(h * 0.16)) : opts.border);
  const mode = opts.mode || 'smooth';
  const c = new Canvas(w, h, { mode, seed: opts.seed });
  const lip = state !== 'pressed' && opts.depth !== false ? Math.max(1, Math.round(h * 0.08)) : 0;
  const lift = state === 'pressed' ? Math.max(1, Math.round(h * 0.06)) : 0;
  const bh = h - lip;
  const src = panelSource(Object.assign({}, opts, { theme, size: Math.max(24, b * 4 + 8), border: b, rivets: false, radius: opts.radius == null ? Math.round(bh * 0.22) : opts.radius }));

  if (lip) {
    const lipCanvas = new Canvas(w, h, { mode });
    lipCanvas.nineSlice(src.image, 0, lip, w, bh, src.margins, { scale: 1 });
    tint(lipCanvas, '#000000', 0.45);
    c.drawImage(lipCanvas, 0, 0);
  }
  const body = new Canvas(w, h, { mode });
  body.nineSlice(src.image, 0, lift, w, bh, src.margins, { scale: 1 });
  if (state === 'hover') tint(body, '#ffffff', 0.14);
  if (state === 'pressed') tint(body, '#000000', 0.18);
  if (state === 'disabled') desaturate(body, 0.75, 0.9);
  c.drawImage(body, 0, 0);

  if (opts.icon) {
    const ic = opts.icon;
    c.drawImage(ic, Math.round(bh * 0.3), Math.round((bh - ic.height) / 2) + lift);
  }
  if (opts.label) {
    const scale = opts.labelScale || Math.max(1, Math.floor(bh / 16));
    const m = font.measureText(opts.label, scale);
    const ty = Math.round((bh - m.h) / 2) + lift;
    const tx = Math.round(w / 2 + (opts.icon ? bh * 0.3 : 0));
    font.drawText(c, opts.label, tx, ty + scale, { scale, align: 'center', color: theme.textShadow });
    font.drawText(c, opts.label, tx, ty, { scale, align: 'center', color: state === 'disabled' ? mix(theme.text, '#888888', 0.6) : theme.text });
  }
  return c;
}

/** All four states side by side. Returns { image, frames } */
function buttonStates(w, h, opts) {
  opts = opts || {};
  const states = ['normal', 'hover', 'pressed', 'disabled'];
  const gap = opts.gap == null ? 4 : opts.gap;
  const vertical = opts.vertical;
  const c = new Canvas(vertical ? w : states.length * w + (states.length - 1) * gap, vertical ? states.length * h + (states.length - 1) * gap : h, { mode: opts.mode || 'smooth' });
  const frames = {};
  states.forEach((s, i) => {
    const img = button(w, h, Object.assign({}, opts, { state: s }));
    const x = vertical ? 0 : i * (w + gap), y = vertical ? i * (h + gap) : 0;
    c.drawImage(img, x, y);
    frames[s] = { x, y, w, h };
  });
  return { image: c, frames };
}

const BAR_FILLS = {
  health: ['#4a0f14', '#7a1a1e', '#a8262a', '#d03a36', '#f06a58'],
  mana: ['#0f1f4a', '#1a347a', '#264fa8', '#3a70d0', '#6aa0f0'],
  xp: ['#3a2a08', '#6a4e10', '#9a7818', '#c8a428', '#f0d860'],
  stamina: ['#143a14', '#22601f', '#348a2c', '#52b040', '#8adc6a'],
};

/**
 * Progress bar (health/mana/xp/stamina).
 * opts: { value=1, kind, theme, fillColors, segments, label, labelScale, mode, seed, gloss=true }
 */
function bar(w, h, opts) {
  opts = opts || {};
  const value = clamp(opts.value == null ? 1 : opts.value, 0, 1);
  const kind = opts.kind || 'health';
  const theme = themeOf(opts.theme || 'dark');
  const mode = opts.mode || 'smooth';
  const px0 = mode === 'pixel';
  const c = new Canvas(w, h, { mode, seed: opts.seed });
  const b = Math.max(2, Math.round(h * 0.18));
  const radius = Math.round(h * 0.3);
  const border = parseColor(theme.border);

  c.roundedRect(0, 0, w, h, radius, border);
  const frameRamp = new core.Ramp(theme.frameColors);
  const outer = sdRoundRect(w / 2, h / 2, w / 2 - 1, h / 2 - 1, Math.max(0, radius - 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = outer(x + 0.5, y + 0.5);
    const cov = px0 ? (d < 0 ? 1 : 0) : clamp(0.5 - d, 0, 1);
    if (cov > 0) c.blendPixel(x, y, frameRamp.sample(0.55 + (0.5 - y / h) * 0.5), cov);
  }
  const ix = b, iy = b, iw = w - 2 * b, ih = h - 2 * b;
  const track = sdRoundRect(ix + iw / 2, iy + ih / 2, iw / 2, ih / 2, Math.max(0, radius - b));
  c.fillSDF(track, shade(theme.shadow, -0.2));
  const fw = Math.round(iw * value);
  const fillRamp = new core.Ramp(opts.fillColors || BAR_FILLS[kind] || BAR_FILLS.health);
  if (fw > 0) {
    for (let y = iy; y < iy + ih; y++) for (let x = ix; x < ix + fw; x++) {
      const d = track(x + 0.5, y + 0.5);
      const cov = px0 ? (d < 0 ? 1 : 0) : clamp(0.5 - d, 0, 1);
      if (cov <= 0) continue;
      const v = (y - iy) / ih;
      let t = v < 0.35 ? 0.85 - v * 0.4 : 0.7 - (v - 0.35) * 0.6;
      if (opts.gloss === false) t = 0.6;
      c.blendPixel(x, y, fillRamp.sample(t), cov);
    }
    if (opts.gloss !== false && ih >= 4) {
      for (let x = ix + 1; x < ix + fw - 1; x++) if (track(x + 0.5, iy + 1.5) < 0) c.blendPixel(x, iy + 1, fillRamp.sample(1), 0.55);
    }
    if (fw < iw && fw > 2) for (let y = iy; y < iy + ih; y++) if (track(ix + fw - 0.5, y + 0.5) < 0) c.blendPixel(ix + fw - 1, y, fillRamp.sample(0.1), 0.5);
  }
  if (opts.segments) {
    for (let s = 1; s < opts.segments; s++) {
      const x = Math.round(ix + (iw * s) / opts.segments);
      for (let y = iy; y < iy + ih; y++) c.blendPixel(x, y, border, 0.55);
    }
  }
  if (opts.label) {
    let scale = opts.labelScale || Math.max(1, Math.floor(ih / 8));
    let m = font.measureText(opts.label, scale);
    // accents need room above/below the letters: use a smaller text if they would be cut off
    const fits = () => m.above + m.h + m.below <= h;
    while (!opts.labelScale && scale > 1 && !fits()) m = font.measureText(opts.label, --scale);
    let y = Math.round((h - m.h) / 2);
    if (fits()) y = clamp(y, m.above, h - m.h - m.below);
    if (m.h <= ih + 2) font.drawText(c, opts.label, w / 2, y, { scale, align: 'center', color: '#ffffff', outline: '#1a0a0a' });
  }
  return c;
}

/** Inventory slot. opts: { theme, state: 'normal'|'hover'|'selected', icon, mode, seed, rarity, selectedColor } */
function slot(size, opts) {
  opts = opts || {};
  const theme = themeOf(opts.theme || 'dark');
  const mode = opts.mode || 'smooth';
  const px0 = mode === 'pixel';
  const state = opts.state || 'normal';
  const c = new Canvas(size, size, { mode, seed: opts.seed });
  const b = Math.max(2, Math.round(size * 0.08));
  const radius = Math.max(2, Math.round(size * 0.1));
  const border = parseColor(theme.border);
  c.roundedRect(0, 0, size, size, radius, border);
  const outer = sdRoundRect(size / 2, size / 2, size / 2 - 1, size / 2 - 1, radius - 1);
  const frameRamp = new core.Ramp(theme.frameColors);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = outer(x + 0.5, y + 0.5);
    const cov = px0 ? (d < 0 ? 1 : 0) : clamp(0.5 - d, 0, 1);
    if (cov > 0) c.blendPixel(x, y, frameRamp.sample(0.5 + (0.5 - (x + y) / (2 * size)) * 0.5), cov);
  }
  const inner = sdRoundRect(size / 2, size / 2, size / 2 - b, size / 2 - b, Math.max(0, radius - b * 0.5));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = inner(x + 0.5, y + 0.5);
    const cov = px0 ? (d < 0 ? 1 : 0) : clamp(0.5 - d, 0, 1);
    if (cov <= 0) continue;
    const n = noise.fbm((x / size) * 3, (y / size) * 3, hashSeed(opts.seed || 1) + 8, { octaves: 3 });
    let col = new core.Ramp(theme.fillColors).sample(0.35 + n * 0.2);
    const depth = -d;
    if (depth < b * 0.9) {
      const topLeft = x + y < size;
      col = mix(col, topLeft ? '#000000' : theme.highlight, topLeft ? 0.45 * (1 - depth / b) : 0.18 * (1 - depth / b));
    }
    c.blendPixel(x, y, col, cov);
  }
  if (opts.rarity) c.roundedRect(b - 1, b - 1, size - 2 * b + 2, size - 2 * b + 2, Math.max(1, radius - 1), opts.rarity, { strokeWidth: Math.max(1.5, Math.round(size * 0.04)) });
  if (state === 'hover') tint(c, '#ffffff', 0.12);
  if (opts.icon) {
    const ic = opts.icon;
    const maxIn = size - 2 * b - 2;
    const s = Math.max(1, Math.floor(Math.min(maxIn / ic.width, maxIn / ic.height)));
    c.drawImage(ic, Math.round((size - ic.width * s) / 2), Math.round((size - ic.height * s) / 2), { scale: s });
  }
  if (state === 'selected') c.roundedRect(0.5, 0.5, size - 1, size - 1, radius, opts.selectedColor || '#f0d060', { strokeWidth: Math.max(1.5, size * 0.05) });
  return c;
}

function tint(c, color, amount) {
  const t = parseColor(color);
  for (let i = 0; i < c.data.length; i += 4) {
    if (c.data[i + 3] === 0) continue;
    for (let k = 0; k < 3; k++) c.data[i + k] = Math.round(c.data[i + k] + (t[k] - c.data[i + k]) * amount);
  }
  return c;
}

function desaturate(c, amount, brightness) {
  for (let i = 0; i < c.data.length; i += 4) {
    if (c.data[i + 3] === 0) continue;
    const l = 0.2126 * c.data[i] + 0.7152 * c.data[i + 1] + 0.0722 * c.data[i + 2];
    for (let k = 0; k < 3; k++) c.data[i + k] = Math.round((c.data[i + k] + (l - c.data[i + k]) * amount) * (brightness == null ? 1 : brightness));
  }
  return c;
}

return { THEMES, themeOf, panelSource, panel, button, buttonStates, bar, slot, tint, desaturate, BAR_FILLS, drawText: font.drawText, measureText: font.measureText };
});
