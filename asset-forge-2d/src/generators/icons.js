// Asset Forge 2D - stylized item icons (potions, sword, shield, gem, key, scroll) drawn with vector primitives.
// Icons are rendered antialiased at the requested size with a consistent outline and top-left light.
'use strict';
const core = require('../core');
const { Canvas } = require('../canvas');
const { shade, mix, parseColor, clamp } = core;

const GLASS = { outline: '#1a1410', glass: '#cfe6ee', glassDark: '#8fb4c4', cork: '#a8743e', corkDark: '#6e4526', shine: '#ffffff' };

/**
 * Potion bottle icon.
 * opts: { size=64, liquid='#d83a3a', shape='round'|'flask'|'tall'|'diamond', fill=0.72, glow=false, bubbles=true, label=false, mode }
 */
function potion(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64);
  const k = S / 64; // design units
  const mode = opts.mode || 'smooth';
  const liquid = parseColor(opts.liquid || '#d83a3a');
  const shape = opts.shape || 'round';
  const fill = opts.fill == null ? 0.72 : opts.fill;
  const c = new Canvas(S, S, { mode, seed: opts.seed });
  const X = (v) => v * k;

  // body silhouette as SDF
  let body, top, neckTop = 12, neckHalf = 5;
  if (shape === 'flask') {
    const pts = [[32 - neckHalf, 20], [32 + neckHalf, 20], [32 + neckHalf, 30], [50, 52], [46, 57], [18, 57], [14, 52], [32 - neckHalf, 30]];
    body = (px, py) => Math.min(sdPoly(px, py, pts.map(([a, b]) => [X(a), X(b)])), neckSDF(px, py, X));
    top = 30;
  } else if (shape === 'tall') {
    body = (px, py) => sdRR(px, py, X(32), X(39), X(12), X(18), X(6));
    top = 22;
  } else if (shape === 'diamond') {
    const pts = [[32, 20], [50, 39], [32, 58], [14, 39]];
    body = (px, py) => sdPoly(px, py, pts.map(([a, b]) => [X(a), X(b)]));
    top = 22;
  } else {
    body = (px, py) => Math.hypot(px - X(32), py - X(39)) - X(19);
    top = 22;
  }
  const neck = (px, py) => sdRR(px, py, X(32), X((neckTop + 26) / 2), X(neckHalf), X((26 - neckTop) / 2 + 1), X(1.5));
  const bottle = (px, py) => Math.min(body(px, py), neck(px, py));

  if (opts.glow) {
    const g = new Canvas(S, S, { mode });
    g.fillSDF(bottle, mix(liquid, '#ffffff', 0.3), { alpha: 0.9 });
    g.glow(liquid, Math.max(2, Math.round(4 * k)), 0.9);
    c.drawImage(g, 0, 0);
  }

  // outline
  const ow = Math.max(1.2, 2.2 * k);
  c.fillSDF((px, py) => bottle(px, py) - ow, GLASS.outline);
  // glass
  c.fillSDF(bottle, GLASS.glassDark);
  c.fillSDF((px, py) => bottle(px + X(1.2), py + X(1.2)) + X(0.6), GLASS.glass);

  // liquid: inside bottle and below surface line
  const ys = top + (57 - top) * (1 - fill) + (shape === 'round' ? 0 : 0);
  const liquidSDF = (px, py) => Math.max(bottle(px, py) + X(1.6), X(ys) - py + Math.sin(px / X(4)) * X(0.6));
  c.fillSDF(liquidSDF, shade(liquid, -0.25));
  c.fillSDF((px, py) => liquidSDF(px + X(1.5), py + X(1.0)) + X(1.2), liquid);
  c.fillSDF((px, py) => Math.max(liquidSDF(px, py), Math.abs(py - X(ys) - X(1.2)) - X(0.9)), mix(liquid, '#ffffff', 0.45));
  if (opts.bubbles !== false) {
    c.circle(X(27), X(ys + 8), X(1.6), mix(liquid, '#ffffff', 0.6));
    c.circle(X(36), X(ys + 13), X(1.1), mix(liquid, '#ffffff', 0.5));
    c.circle(X(31), X(ys + 16), X(0.8), mix(liquid, '#ffffff', 0.4));
  }
  // glass shine
  if (shape === 'round') {
    c.bezier([X(20), X(36)], [X(20), X(28)], [X(25), X(24)], [X(29), X(23)], GLASS.shine, Math.max(1, 2.2 * k), { alpha: 0.85 });
  } else {
    c.line(X(23), X(50), X(28), X(36), GLASS.shine, Math.max(1, 2 * k), { alpha: 0.7 });
  }
  // cork
  const corkTop = 5;
  c.roundedRect(X(32 - neckHalf - 1.5), X(corkTop), X((neckHalf + 1.5) * 2), X(neckTop - corkTop + 2), X(1.5), GLASS.outline);
  c.roundedRect(X(32 - neckHalf - 0.3), X(corkTop + 1.2), X((neckHalf + 0.3) * 2), X(neckTop - corkTop - 0.2), X(1), GLASS.cork);
  c.rect(X(32 - neckHalf + 0.5), X(corkTop + 2), X(2), X(neckTop - corkTop - 2), shade(GLASS.cork, 0.3));
  c.rect(X(32 - neckHalf - 0.3), X(neckTop - 1.2), X((neckHalf + 0.3) * 2), X(1.2), GLASS.corkDark);
  return c;
}

function neckSDF(px, py, X) { return sdRR(px, py, X(32), X(19), X(5), X(8), X(1.5)); }

function sdRR(px, py, cx, cy, hw, hh, r) {
  r = Math.min(r, hw, hh);
  const qx = Math.abs(px - cx) - hw + r, qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdPoly(px, py, pts) { return require('../canvas').sdPolygon(px, py, pts); }

const OUTLINE = '#1a1410';

function sword(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64), k = S / 64;
  const c = new Canvas(S, S, { mode: opts.mode || 'smooth' });
  const blade = opts.blade || '#c8d0dc', hilt = opts.hilt || '#8f5e33';
  const X = (v) => v * k;
  // diagonal sword from bottom-left to top-right
  const P = (x, y) => [X(x), X(y)];
  const bladePts = [P(20, 46), P(46, 12), P(54, 8), P(51, 17), P(25, 50)];
  c.polygon(bladePts, OUTLINE, { strokeWidth: Math.max(1.5, 4 * k) });
  c.polygon(bladePts, shade(blade, -0.2));
  c.polygon([P(22, 46), P(47, 13), P(50, 12), P(25, 48)], blade);
  c.line(X(24), X(46), X(48), X(14), '#ffffff', Math.max(1, 1.2 * k), { alpha: 0.8 });
  // guard
  const guard = [P(14, 38), P(30, 54)];
  c.line(guard[0][0], guard[0][1], guard[1][0], guard[1][1], '#d8a83a', Math.max(1.5, 5 * k));
  // grip
  c.line(X(17), X(49), X(10), X(56), OUTLINE, Math.max(2, 7 * k));
  c.line(X(17), X(49), X(10), X(56), hilt, Math.max(1, 4 * k));
  c.circle(X(8), X(58), X(3.5), OUTLINE);
  c.circle(X(8), X(58), X(2.2), '#d8a83a');
  return c;
}

function shield(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64), k = S / 64;
  const c = new Canvas(S, S, { mode: opts.mode || 'smooth' });
  const X = (v) => v * k;
  const base = opts.color || '#3f6b8a';
  const pts = [[12, 8], [52, 8], [52, 32], [32, 58], [12, 32]].map(([a, b]) => [X(a), X(b)]);
  c.polygon(pts, OUTLINE, { strokeWidth: Math.max(1.5, 4.5 * k) });
  c.polygon(pts, '#b8bec8');
  const inner = [[16, 12], [48, 12], [48, 31], [32, 53], [16, 31]].map(([a, b]) => [X(a), X(b)]);
  c.polygon(inner, shade(base, -0.3));
  c.polygon([[16, 12], [32, 12], [32, 53], [16, 31]].map(([a, b]) => [X(a), X(b)]), base);
  // emblem
  c.polygon([[32, 18], [36, 28], [46, 28], [38, 34], [41, 44], [32, 38], [23, 44], [26, 34], [18, 28], [28, 28]].map(([a, b]) => [X(a), X(b)]), '#e8c85a');
  c.line(X(18), X(14), X(30), X(14), '#ffffff', Math.max(1, 1.5 * k), { alpha: 0.5 });
  return c;
}

function gem(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64), k = S / 64;
  const c = new Canvas(S, S, { mode: opts.mode || 'smooth' });
  const X = (v) => v * k;
  const base = opts.color || '#3ac0d8';
  const pts = [[20, 10], [44, 10], [56, 26], [32, 56], [8, 26]].map(([a, b]) => [X(a), X(b)]);
  c.polygon(pts, OUTLINE, { strokeWidth: Math.max(1.5, 4 * k) });
  c.polygon(pts, shade(base, -0.35));
  c.polygon([[20, 10], [44, 10], [38, 26], [26, 26]].map(([a, b]) => [X(a), X(b)]), mix(base, '#ffffff', 0.35));
  c.polygon([[8, 26], [26, 26], [32, 56]].map(([a, b]) => [X(a), X(b)]), base);
  c.polygon([[26, 26], [38, 26], [32, 56]].map(([a, b]) => [X(a), X(b)]), shade(base, 0.12));
  c.polygon([[20, 10], [26, 26], [8, 26]].map(([a, b]) => [X(a), X(b)]), mix(base, '#ffffff', 0.15));
  c.polygon([[44, 10], [56, 26], [38, 26]].map(([a, b]) => [X(a), X(b)]), shade(base, -0.15));
  c.polygon([[38, 26], [56, 26], [32, 56]].map(([a, b]) => [X(a), X(b)]), shade(base, -0.25));
  c.line(X(22), X(13), X(27), X(22), '#ffffff', Math.max(1, 1.5 * k), { alpha: 0.8 });
  return c;
}

function key(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64), k = S / 64;
  const c = new Canvas(S, S, { mode: opts.mode || 'smooth' });
  const X = (v) => v * k;
  const gold = opts.color || '#e0b040';
  const shape = (px, py) => {
    const ring = Math.abs(Math.hypot(px - X(20), py - X(22)) - X(9)) - X(3.2);
    const shaft = sdRR(px, py, X(38), X(36), X(17), X(2.8), X(1));
    const t1 = sdRR(px, py, X(48), X(42), X(2.4), X(5), X(0.8));
    const t2 = sdRR(px, py, X(40), X(41), X(2.2), X(4), X(0.8));
    return Math.min(ring, shaft, t1, t2);
  };
  // rotate  - draw in diagonal by sampling rotated coords
  const rot = (px, py) => {
    const a = -Math.PI / 4, cx = X(32), cy = X(32);
    const dx = px - cx, dy = py - cy;
    return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
  };
  const sdf = (px, py) => { const [x, y] = rot(px, py); return shape(x, y); };
  c.fillSDF((px, py) => sdf(px, py) - Math.max(1.2, 2.2 * k), OUTLINE);
  c.fillSDF(sdf, shade(gold, -0.3));
  c.fillSDF((px, py) => sdf(px + X(1), py + X(1)) + X(0.8), gold);
  c.fillSDF((px, py) => sdf(px + X(1.8), py + X(1.8)) + X(1.8), mix(gold, '#ffffff', 0.45));
  return c;
}

function scroll(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64), k = S / 64;
  const c = new Canvas(S, S, { mode: opts.mode || 'smooth' });
  const X = (v) => v * k;
  c.roundedRect(X(12), X(10), X(40), X(44), X(3), OUTLINE, { strokeWidth: Math.max(1.5, 4 * k) });
  c.roundedRect(X(12), X(10), X(40), X(44), X(3), '#e8d4a8');
  c.roundedRect(X(8), X(6), X(48), X(9), X(4), OUTLINE, { strokeWidth: Math.max(1.5, 3.5 * k) });
  c.roundedRect(X(8), X(6), X(48), X(9), X(4), '#c9a46a');
  c.roundedRect(X(8), X(49), X(48), X(9), X(4), OUTLINE, { strokeWidth: Math.max(1.5, 3.5 * k) });
  c.roundedRect(X(8), X(49), X(48), X(9), X(4), '#c9a46a');
  for (let i = 0; i < 4; i++) c.line(X(19), X(22 + i * 7), X(45 - (i % 2) * 8), X(22 + i * 7), '#7a5a36', Math.max(1, 1.8 * k));
  c.circle(X(32), X(40), X(4), '#a8322a');
  return c;
}

const ICONS = { potion, sword, shield, gem, key, scroll };

function icon(name, opts) {
  if (!ICONS[name]) throw new Error('Unknown icon: ' + name + ' (have ' + Object.keys(ICONS).join(', ') + ')');
  return ICONS[name](opts);
}

module.exports = { potion, sword, shield, gem, key, scroll, icon, ICONS };
