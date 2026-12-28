// Asset Forge 2D - core math (seeded PRNG, colors, palettes, ramps).
// Pure JS, no dependencies. Works in Node (require) and in the browser (<script> -> window.AF2D).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.AF2D = root.AF2D || {}; root.AF2D.core = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function hashSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) return (seed >>> 0) || 0x9e3779b9;
    const s = String(seed == null ? 1 : seed);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function hashInt(n) {
    n = n >>> 0;
    n ^= n >>> 16; n = Math.imul(n, 0x7feb352d);
    n ^= n >>> 15; n = Math.imul(n, 0x846ca68b);
    n ^= n >>> 16;
    return n >>> 0;
  }

  /** Seeded PRNG (mulberry32). Same seed => same sequence on every platform. */
  function createRng(seed) {
    let a = hashSeed(seed);
    const rng = function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    rng.range = (lo, hi) => lo + (hi - lo) * rng();
    rng.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * rng());
    rng.pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];
    rng.chance = (p) => rng() < p;
    rng.fork = (salt) => createRng((hashSeed(seed) ^ hashInt(hashSeed(salt))) >>> 0);
    return rng;
  }

  /** Deterministic 2D integer hash -> [0,1). */
  function hash2(x, y, seed) {
    const h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(((seed | 0) + 0x9e3779b9) | 0, 0x85ebca6b);
    return hashInt(h) / 4294967296;
  }

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0 || 1e-9), 0, 1); return t * t * (3 - 2 * t); };
  const mod = (a, n) => ((a % n) + n) % n;

  /** Parse '#rgb', '#rgba', '#rrggbb', '#rrggbbaa', [r,g,b(,a)], {r,g,b,a} -> [r,g,b,a] (0..255). */
  function parseColor(c, alpha) {
    let out;
    if (c == null) out = [0, 0, 0, 0];
    else if (typeof c === 'string') {
      let s = c.trim().toLowerCase();
      if (s === 'transparent' || s === 'none') out = [0, 0, 0, 0];
      else {
        if (s[0] === '#') s = s.slice(1);
        if (s.length === 3 || s.length === 4) s = s.split('').map((ch) => ch + ch).join('');
        if (!/^([0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) throw new Error('Invalid color: ' + c + ' (expected #rgb, #rgba, #rrggbb or #rrggbbaa)');
        out = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16), s.length === 8 ? parseInt(s.slice(6, 8), 16) : 255];
      }
    } else if (Array.isArray(c)) out = [Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), c.length > 3 ? Math.round(c[3]) : 255];
    else if (typeof c === 'object') out = [Math.round(c.r), Math.round(c.g), Math.round(c.b), c.a == null ? 255 : Math.round(c.a)];
    else throw new Error('Invalid color: ' + c);
    if (alpha != null) out[3] = Math.round(out[3] * alpha);
    return out;
  }

  function toHex(c, withAlpha) {
    const p = parseColor(c);
    const h = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return '#' + h(p[0]) + h(p[1]) + h(p[2]) + (withAlpha ? h(p[3]) : '');
  }

  function mix(a, b, t) {
    const A = parseColor(a), B = parseColor(b);
    return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t), lerp(A[3], B[3], t)];
  }

  function rgbToHsl(c) {
    const p = parseColor(c);
    const r = p[0] / 255, g = p[1] / 255, b = p[2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l, p[3]];
  }

  function hslToRgb(h, s, l, a) {
    h = mod(h, 1);
    let r, g, b;
    if (s === 0) r = g = b = l;
    else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      const f = (t) => { t = mod(t, 1); if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
      r = f(h + 1 / 3); g = f(h); b = f(h - 1 / 3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), a == null ? 255 : a];
  }

  /** Lighten (amount>0) / darken (amount<0) with a hue shift: shadows go cooler, lights warmer (hand-painted look). */
  function shade(c, amount, hueShift) {
    const [h, s, l, a] = rgbToHsl(c);
    const hs = hueShift == null ? (amount < 0 ? -0.035 : 0.02) : hueShift;
    const k = Math.abs(amount);
    const nl = amount < 0 ? l * (1 - clamp(k, 0, 1)) : l + (1 - l) * clamp(k, 0, 1);
    const ns = clamp(s + (amount < 0 ? 0.08 : -0.06) * k, 0, 1);
    return hslToRgb(h + hs * Math.min(1, k * 2), ns, nl, a);
  }

  function luminance(c) { const p = parseColor(c); return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255; }

  /** Build an n-step shading ramp from a base color (dark -> light). */
  function makeRamp(base, steps, opts) {
    opts = opts || {};
    steps = Math.max(2, steps | 0 || 5);
    const spread = opts.spread == null ? 0.55 : opts.spread;
    const out = [];
    for (let i = 0; i < steps; i++) {
      const t = (i / (steps - 1)) * 2 - 1;
      out.push(shade(base, t * spread, opts.hueShift == null ? undefined : t * opts.hueShift));
    }
    return out;
  }

  /**
   * Color ramp: maps t in [0,1] to a color by interpolating a list of colors.
   * intensity (default 1) stretches/compresses contrast around the middle.
   * steps > 1 posterizes into that many bands (hard-cut shading).
   */
  class Ramp {
    constructor(colors, opts) {
      opts = opts || {};
      this.colors = colors.map((c) => parseColor(c));
      this.intensity = opts.intensity == null ? 1 : opts.intensity;
      this.steps = opts.steps || 0;
    }
    sample(t) {
      t = clamp(t, 0, 1);
      t = clamp(0.5 + (t - 0.5) * this.intensity, 0, 1);
      if (this.steps > 1) t = Math.min(this.steps - 1, Math.floor(t * this.steps)) / (this.steps - 1);
      const n = this.colors.length;
      if (n === 1) return this.colors[0].slice();
      const f = t * (n - 1);
      const i = Math.min(n - 2, Math.floor(f));
      return mix(this.colors[i], this.colors[i + 1], f - i);
    }
    toArray(n) { const out = []; for (let i = 0; i < n; i++) out.push(this.sample(n === 1 ? 0 : i / (n - 1))); return out; }
  }

  /** Nearest color in a palette (weighted RGB distance). Returns index. */
  function nearestIndex(p, palette) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const q = palette[i];
      const rm = (p[0] + q[0]) / 2;
      const dr = p[0] - q[0], dg = p[1] - q[1], db = p[2] - q[2];
      const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  const PALETTES = {
    // Original palettes made for this replica (not copied from any third-party palette).
    forge16: ['#1a1410', '#3b2a20', '#6b4428', '#9c6b3c', '#c9975a', '#e8c88a', '#f4e8c8', '#ffffff',
      '#2d3b2a', '#4f6b3a', '#7a9a4a', '#a8c46a', '#2a2f45', '#44507a', '#6e7fb0', '#a4b3d8'],
    parchment: ['#3a2616', '#6b4a2a', '#9c7444', '#c49a62', '#e0c08a', '#f1dcb0', '#fbf1d8'],
    wood: ['#2a1a10', '#4a2e1a', '#6e4526', '#8f5e33', '#b07a45', '#cc9a60', '#e2bc84'],
    stone: ['#1e1f24', '#33363d', '#4c5058', '#676c75', '#838993', '#a3a8b0', '#c6cad0'],
    grass: ['#1d3318', '#2f4f22', '#446e2c', '#5d8c38', '#7cab48', '#9cc65e', '#c2de84'],
    dirt: ['#2b1d12', '#46301d', '#64462a', '#825e38', '#a07a4c', '#bd9866', '#d6b888'],
    ember: ['#2a0d0a', '#5e1a10', '#9c2f14', '#d4551c', '#f08a2a', '#f8c050', '#fff1b0'],
  };

  return { createRng, hashSeed, hashInt, hash2, clamp, lerp, smoothstep, mod, parseColor, toHex, mix, shade, luminance,
    rgbToHsl, hslToRgb, makeRamp, Ramp, nearestIndex, PALETTES };
});
