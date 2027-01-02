// Asset Forge 2D - animated combat effects in pixel art: sword trail, impact, dust, flame and shockwave.
// Every effect is a field of light: shapes add their strength to each pixel, and a short ramp of colours turns the strength
// into flat areas with clean edges, like an effect drawn by hand. No blur, no half transparent haze.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../canvas'), require('../core'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.effects = factory(root.AF2D.canvas, root.AF2D.core); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (canvasMod, core) {
'use strict';
const { Canvas } = canvasMod;
const { clamp, lerp, createRng, parseColor } = core;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Colours of an effect, from the weakest to the strongest light. The last one is the core. */
const RAMPS = {
  steel: ['#4a5a72', '#8ea3ba', '#dbe6ee', '#ffffff'],
  ember: ['#7a2410', '#d2550f', '#ffa500', '#ffe08a', '#fffbe6'],
  gold: ['#8a5a12', '#e0a92c', '#ffe27a', '#fffdf0'],
  arcane: ['#2a1f7a', '#4c4fe0', '#8fb4ff', '#f2f7ff'],
  poison: ['#1f4a1c', '#4f9a2c', '#b6e25a', '#f7ffe0'],
  blood: ['#4a0d12', '#9a1a1f', '#d8443c'],
  dust: ['#857862', '#a5977d', '#c2b598', '#dcd2b8'],
  snow: ['#8597ad', '#b8c8d8', '#e4edf4', '#ffffff'],
  fire: ['#6b1414', '#c2300f', '#f5761a', '#ffc13d', '#fff3b0', '#ffffff'],
  blast: ['#2a2230', '#4b3d48', '#8c2415', '#e2560f', '#ffa51f', '#ffe27a', '#fffdf0'],
  ice: ['#123a66', '#2f7fc2', '#5cc0ea', '#a9e8fb', '#ffffff'],
  storm: ['#3b1f8f', '#6a5cf0', '#8fd0ff', '#e8fbff', '#ffffff'],
  holy: ['#a8641a', '#f0b43a', '#ffe68a', '#fffbe0', '#ffffff'],
  shadow: ['#1d0f2e', '#4a1f73', '#8a3cc2', '#d48cf5', '#fbeaff'],
  nature: ['#0f5238', '#1fa35a', '#6fe07a', '#d6ffb0', '#ffffff'],
  water: ['#0f3f73', '#1c78c0', '#45b5ea', '#b5f0ff', '#ffffff'],
  rose: ['#5e0f2e', '#b81f4f', '#f2567f', '#ffb0c4', '#fff0f4'],
};
function rampOf(colors) {
  const list = typeof colors === 'string' ? RAMPS[colors] : colors;
  if (!Array.isArray(list) || !list.length) throw new Error('Unknown effect colours: ' + colors + ' (have ' + Object.keys(RAMPS).join(', ') + ', or a list of colours from weak to strong)');
  return list.map((c) => parseColor(c));
}

/** Strength of the light in every sample of a picture. */
class Field {
  constructor(width, height, ss) { this.box = [Infinity, Infinity, -1, -1]; this.ss = ss || 2; this.width = width; this.height = height; this.W = width * this.ss; this.H = height * this.ss; this.v = new Float32Array(this.W * this.H); this.z = null; }
  put(x0, y0, x1, y1, fn) {
    const s = this.ss, X0 = Math.max(0, Math.floor(x0 * s)), X1 = Math.min(this.W - 1, Math.ceil(x1 * s)), Y0 = Math.max(0, Math.floor(y0 * s)), Y1 = Math.min(this.H - 1, Math.ceil(y1 * s)), b = this.box;
    if (X1 < X0 || Y1 < Y0) return;
    if (X0 < b[0]) b[0] = X0; if (Y0 < b[1]) b[1] = Y0; if (X1 > b[2]) b[2] = X1; if (Y1 > b[3]) b[3] = Y1;
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const n = fn((x + 0.5) / s, (y + 0.5) / s), o = y * this.W + x; if (n > this.v[o]) { this.v[o] = n; if (this.z) this.z[o] = this.near; } }
  }
  /** Round light: full strength in the middle, 0 at the radius. */
  disc(x, y, r, strength) { if (r > 0) this.put(x - r, y - r, x + r, y + r, (X, Y) => strength * (1 - (Math.hypot(X - x, Y - y) / r) ** 2)); }
  /** Line that is wide at the first point and ends in a tip. */
  streak(x0, y0, x1, y1, w, strength, end) {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1e-6, e = end == null ? 0 : end;
    this.put(Math.min(x0, x1) - w, Math.min(y0, y1) - w, Math.max(x0, x1) + w, Math.max(y0, y1) + w, (X, Y) => {
      const t = clamp(((X - x0) * dx + (Y - y0) * dy) / l2, 0, 1), r = lerp(w, e, t), d = Math.hypot(X - x0 - dx * t, Y - y0 - dy * t);
      return d < r ? strength * (1 - t * 0.55) * (1 - (d / r) ** 2 * 0.6) : 0;
    });
  }
  /** Four-sided shape with a strength in each corner: [x, y, strength, depth] x 4, in order around it. */
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  tri(a, b, c) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-6) return;
    this.put(Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), (X, Y) => {
      const u = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / area, v = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / area;
      if (u < -0.001 || v < -0.001 || u + v > 1.001) return 0;
      if (this.z) this.near = a[3] * (1 - u - v) + b[3] * u + c[3] * v;
      return a[2] * (1 - u - v) + b[2] * u + c[2] * v;
    });
  }
  /** Canvas with one colour of the ramp in each pixel. keep(x, y, depth): false where something hides the effect. smooth: for large pictures, soft light with clean edges, and the weak light lets the game show through. */
  paint(ramp, opt) {
    const o = opt || {}, c = new Canvas(this.width, this.height, { mode: 'pixel' }), ss = this.ss, low = o.low == null ? 0.12 : o.low, n = ramp.length;
    const b = this.box, Y1 = Math.floor(b[3] / ss), X1 = Math.floor(b[2] / ss);
    const glow = o.smooth || Field.smooth, soft = glow && Array.from({ length: 65 }, (_, i) => { const v = (i / 64) * (n - 1), a = Math.min(n - 2, Math.floor(v)), f = smooth(0.15, 0.85, v - a); return n < 2 ? ramp[0] : [0, 1, 2].map((e) => lerp(ramp[a][e], ramp[a + 1][e], f)); });
    if (glow) for (let y = Math.floor(b[1] / ss); y <= Y1; y++) for (let x = Math.floor(b[0] / ss); x <= X1; x++) {
      let m = 0, z = 0, R = 0, G = 0, B = 0, A = 0;
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const p = (y * ss + j) * this.W + x * ss + i, v = this.v[p]; if (v > low) { const w = clamp((v - low) / (1 - low), 0, 1), c1 = soft[Math.round(w * 64)], a = smooth(-0.08, 0.34, w); m++; A += a; R += c1[0] * a; G += c1[1] * a; B += c1[2] * a; if (this.z) z += this.z[p]; } }
      if (!m || (o.keep && !o.keep(x, y, z / m))) continue;
      const k = (y * this.width + x) * 4; c.data[k] = R / A; c.data[k + 1] = G / A; c.data[k + 2] = B / A; c.data[k + 3] = (255 * A) / (ss * ss);
    }
    else for (let y = Math.floor(b[1] / ss); y <= Y1; y++) for (let x = Math.floor(b[0] / ss); x <= X1; x++) {
      let sum = 0, m = 0, z = 0;
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const v = this.v[(y * ss + j) * this.W + x * ss + i]; if (v > low) { sum += v; m++; if (this.z) z += this.z[(y * ss + j) * this.W + x * ss + i]; } }
      if (m * 2 < ss * ss || (o.keep && !o.keep(x, y, z / m))) continue;
      const v = (sum / m - low) / (1 - low), col = ramp[clamp(Math.floor(v * n), 0, n - 1)], k = (y * this.width + x) * 4;
      c.data[k] = col[0]; c.data[k + 1] = col[1]; c.data[k + 2] = col[2]; c.data[k + 3] = o.alpha && v * n < 1 ? Math.round(255 * o.alpha) : 255;
    }
    return c;
  }
}

/** Smooth random values, the same for the same seed. */
function grain(seed) {
  const r = createRng(seed), T = new Float32Array(4096); for (let i = 0; i < 4096; i++) T[i] = typeof r === 'function' ? r() : r.next();
  const at = (x, y) => T[((x & 63) + (y & 63) * 64)], s = (t) => t * t * (3 - 2 * t);
  const one = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), u = s(x - X), v = s(y - Y); return lerp(lerp(at(X, Y), at(X + 1, Y), u), lerp(at(X, Y + 1), at(X + 1, Y + 1), u), v); };
  return (x, y) => one(x, y) * 0.6 + one(x * 2 + 17, y * 2 + 5) * 0.28 + one(x * 4 + 3, y * 4 + 41) * 0.12;
}
const random = (seed) => { const r = createRng(seed); return typeof r === 'function' ? r : () => r.next(); };

const ready = (opts, rest) => { const o = Object.assign({ size: 96, seed: 1, colors: 'steel' }, rest), have = Object.keys(o), odd = Object.keys(opts || {}).filter((k) => !have.includes(k)); if (odd.length) throw new Error('Unknown option: ' + odd.join(', ') + ' (have ' + have.join(', ') + ')'); Object.assign(o, opts); o.ramp = rampOf(o.colors); if (!(o.size >= 8) || !(o.frames >= 1)) throw new Error('An effect needs size >= 8 and frames >= 1'); return o; };
const each = (o, draw, paint) => { const list = []; for (let f = 0; f < o.frames; f++) { const F = new Field(o.size, o.size, 2); draw(F, o.frames > 1 ? f / (o.frames - 1) : 0.4 /* alone, the frame where there is something to see */, f); list.push(F.paint(o.ramp, paint)); } return result(list, o.ms); };

/** Frames of an effect, with the row of frames ready to save. */
function result(frames, ms) {
  const size = frames[0].width, h = frames[0].height, image = new Canvas(size * frames.length, h, { mode: 'pixel' });
  frames.forEach((c, i) => { for (let y = 0; y < h; y++) image.data.set(c.data.subarray(y * size * 4, (y + 1) * size * 4), (y * image.width + i * size) * 4); });
  return { frames, image, frameSize: size, ms };
}

/**
 * Blow: a flash in the shape of a star that opens from the middle and throws sparks.
 * opts: { size, frames=7, colors, angle: where the sparks go (degrees, 0 = right, 90 = up), spread=360, sparks=14, tilt: turn of the star, ring=false, seed }
 */
function impact(opts) {
  const o = ready(opts, { frames: 7, ms: 45, angle: 0, spread: 360, sparks: 14, tilt: 24, ring: false, colors: 'ember' }), R = random(o.seed), S = o.size, c = S / 2, rays = [], bits = [];
  for (let i = 0; i < 8; i++) rays.push([((i / 8) * 360 + o.tilt + (R() - 0.5) * 16) * Math.PI / 180, i % 4 === 0 ? 1 : i % 2 ? 0.42 + R() * 0.16 : 0.66 + R() * 0.1]);
  for (let i = 0; i < o.sparks; i++) { const a = ((o.angle + (R() - 0.5) * o.spread) * Math.PI) / 180; bits.push([Math.cos(a), -Math.sin(a), 0.45 + R() * 0.55, 0.55 + R() * 0.45, 0.014 + R() * 0.014]); }
  return each(o, (F, t, f) => {
    const burst = 1 - smooth(0.05, 0.62, t), open = 0.72 + 0.28 * smooth(0, 0.2, t);
    if (burst > 0.02) for (const [a, l] of rays) {
      // the light leaves the middle first, and the points of the star last
      const L = S * 0.47 * l * open, from = L * 0.82 * smooth(0.1, 0.6, t), x = Math.cos(a), y = -Math.sin(a), mid = lerp(from, L, 0.25);
      F.streak(c + x * mid, c + y * mid, c + x * L, c + y * L, S * 0.062 * burst, 1.25 * burst + 0.15); F.streak(c + x * mid, c + y * mid, c + x * from, c + y * from, S * 0.062 * burst, 1.25 * burst + 0.15);
    }
    if (f < 2) F.disc(c, c, S * (f ? 0.12 : 0.19), 1.7);
    const r = S * (0.10 + 0.34 * Math.sqrt(t)), w = S * 0.03 * (1 - t);
    if (o.ring && t > 0.1 && t < 0.8) F.put(c - r - w, c - r - w, c + r + w, c + r + w, (x, y) => { const d = Math.abs(Math.hypot(x - c, y - c) - r); return d < w ? 0.55 * (1 - t) * (1 - d / w) + 0.15 : 0; });
    for (const [x, y, v, life, w2] of bits) {
      if (t > life || f === 0) continue;
      const k = 1 - Math.pow(1 - t, 2.2), q = S * 0.5 * v * k, fall = S * 0.16 * t * t, k0 = Math.max(0, k - 0.2), q0 = S * 0.5 * v * k0, left = 1 - t / life;
      F.streak(c + x * q, c + y * q + fall, c + x * q0, c + y * q0 + fall * 0.6, S * w2 * (0.6 + left), 0.5 + 0.75 * left);
    }
  });
}

/** Dust that leaves the ground: a low cloud that opens, goes up a little and breaks. The ground is at 80% of the height. opts: { size, frames=9, colors='dust', way: -1 left, 1 right, 0 both sides, puffs=7, seed } */
function dust(opts) {
  const o = ready(opts, { frames: 9, ms: 65, way: 0, puffs: 7, colors: 'dust' }), R = random(o.seed), G = grain(o.seed + 7), S = o.size, y0 = S * 0.8, puffs = [];
  for (let i = 0; i < o.puffs; i++) {
    const side = o.way || (i % 2 ? 1 : -1), far = (i + R()) / o.puffs, lobes = [];
    for (let j = 0; j < 4; j++) { const a = R() * 2 * Math.PI; lobes.push([Math.cos(a) * 0.62, Math.sin(a) * 0.42, 0.45 + R() * 0.3]); }
    puffs.push({ vx: side * (0.05 + far * 0.30), vy: 0.03 + R() * 0.13 * (1.2 - far), r: 0.085 + (1 - far) * 0.05, late: R() * 0.16, turn: R() * 50, lobes: lobes.concat([[0, 0, 0.72]]) });
  }
  return each(o, (F, t) => {
    for (const p of puffs) {
      const u = (t - p.late) / (1 - p.late);
      if (u < 0) continue;
      const k = 1 - Math.pow(1 - u, 2.6), x = S / 2 + S * p.vx * k, r = S * p.r * (0.5 + 0.75 * Math.sqrt(u)), y = y0 - r * 0.45 - S * p.vy * k, gone = smooth(0.25, 1, u) * 1.5 - 0.35;
      for (const [lx, ly, lr] of p.lobes) {
        const cx = x + lx * r, cy = y + ly * r, q = r * lr;
        F.put(cx - q, cy - q, cx + q, Math.min(y0 + 1, cy + q), (X, Y) => {
          const nx = (X - cx) / q, ny = (Y - cy) / q, d = nx * nx + ny * ny, g = G((X / S) * 11 + p.turn, (Y / S) * 11 + t * 2.5);
          // the edge is eaten by the grain, and the cloud opens from below
          if (d + (g - 0.5) * 0.9 > 1 || Y > y0 || g + (1 - d) * 0.35 < gone) return 0;
          return 0.14 + 0.8 * clamp(0.62 - ((Y - y) / r) * 0.34 - ((X - x) / r) * 0.12 - ny * 0.16 + (g - 0.5) * 0.3 - u * 0.25, 0.02, 1);
        });
      }
    }
  }, { low: 0.1 });
}

/** Flame that rises from the bottom; a loop. opts: { size, frames=8, colors='ember', width=0.5, seed } */
function flame(opts) {
  const o = ready(opts, { frames: 8, ms: 70, width: 0.5, colors: 'ember' }), G = grain(o.seed), S = o.size, base = S * 0.92;
  const list = [];
  for (let f = 0; f < o.frames; f++) {
    const F = new Field(S, S, 2), t = f / o.frames;
    // two copies of the rising noise that replace each other: the end meets the beginning
    F.put(0, 0, S, base, (x, y) => {
      const h = (base - y) / (S * 0.84), u = (x - S / 2) / (S * 0.5 * o.width);
      if (h > 1 || Math.abs(u) > 1.5) return 0;
      const n = (q) => G((x / S) * 7 + 9 * q, (y / S) * 5 + (t + q) * 5 + 20), g = lerp(n(0), n(-1), t), bendx = (g - 0.5) * 0.9 * h;
      const w = Math.pow(1 - h, 0.75) * (0.55 + 0.45 * smooth(0, 0.16, h)) + 0.02, d = Math.abs(u + bendx) / w;
      return d > 1 ? 0 : clamp((1 - d * d) * (1.25 - h * 0.9) + (g - 0.52) * 1.3 * (0.35 + h), 0, 1.2);
    });
    list.push(F.paint(o.ramp, { low: 0.16 }));
  }
  return result(list, o.ms);
}

/** Wave on the ground, seen by the camera of the game. opts: { size, frames=8, colors, pitch=26 (degrees of the camera), seed } */
function shockwave(opts) {
  const o = ready(opts, { frames: 8, ms: 50, pitch: 26, colors: 'ember' }), G = grain(o.seed), S = o.size, flat = Math.max(0.12, Math.sin((o.pitch * Math.PI) / 180)), c = S / 2;
  return each(o, (F, t) => {
    const r = S * (0.08 + 0.40 * (1 - Math.pow(1 - t, 2))), w = S * 0.085 * (1 - t) + 0.8;
    F.put(0, 0, S, S, (x, y) => {
      const dx = x - c, dy = (y - c) / flat, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), g = G(Math.cos(a) * 3 + 8, Math.sin(a) * 3 + 8 + t), q = (r - d) / w;
      // a wall of light that rises from the ring and breaks
      const wall = clamp(1 - Math.abs(q) * 1.1, 0, 1) * (1.15 - t * 0.5), cut = smooth(0.3, 1, t) * 1.1;
      return g + wall * 0.4 < cut ? 0 : Math.max(wall, q > 0 && q < 3 ? (0.34 - q * 0.1) * (1 - t) : 0);
    });
  });
}

/**
 * Trail of a blade. path: [[heel, tip], ...], each one [x, y, depth] in pixels, from old to new, with many steps per frame.
 * opts: { width, height, colors, inner=0.35: where the trail begins (0 heel, 1 tip), keep(x, y, depth) } Returns one Canvas.
 */
function trail(path, opts) {
  const o = Object.assign({ colors: 'steel', inner: 0.35, smooth: false }, opts), F = new Field(o.width, o.height, o.smooth ? 3 : 2), n = path.length - 1, ramp = rampOf(o.colors);
  F.z = new Float32Array(F.v.length);
  for (let i = 0; i < n; i++) {
    const at = (j, v) => { const [a, b] = path[j]; return [0, 1, 2].map((c) => lerp(a[c] || 0, b[c] || 0, v)); }, a0 = i / n, a1 = (i + 1) / n;
    // new light is wide and white, old light is a thin line near the tip
    const from = (a) => lerp(0.97, o.inner, Math.pow(a, 0.8)), power = (a) => Math.pow(a, 1.15) * 1.15;
    for (let k = 0; k < 4; k++) {
      const v0 = k / 4, v1 = (k + 1) / 4, q = (a, j, v) => { const s = lerp(from(a), 1, v), e = at(j, s); return [e[0], e[1], power(a) * (0.16 + 0.95 * Math.pow(v, 1.6)), e[2]]; };
      F.quad(q(a0, i, v0), q(a1, i + 1, v0), q(a1, i + 1, v1), q(a0, i, v1));
    }
  }
  return F.paint(ramp, { keep: o.keep, low: 0.1, smooth: o.smooth });
}

/** Straight thrust: a needle of light from one point to another. age 0 = now, 1 = gone. opts: { width, height, colors, thick=5, keep(x, y, depth) } */
function pierce(from, to, age, opts) {
  const o = Object.assign({ colors: 'steel', thick: 5, smooth: false }, opts), F = new Field(o.width, o.height, o.smooth ? 3 : 2), dx = to[0] - from[0], dy = to[1] - from[1], l = Math.hypot(dx, dy) || 1, n = [-dy / l, dx / l], left = 1 - age;
  F.z = new Float32Array(F.v.length);
  const line = (a, b, side, w, p) => { // wide at 70% of the way, thin at both ends
    const at = (v, e) => [from[0] + dx * v + n[0] * (side + e), from[1] + dy * v + n[1] * (side + e), 0, lerp(from[2] || 0, to[2] || 0, v)], m = lerp(a, b, 0.7), q = (v, e, s) => { const k = at(v, e); k[2] = s; return k; };
    for (const e of [-w, w]) { F.tri(q(a, 0, 0.1 * p), q(m, 0, p), q(m, e, 0.12 * p)); F.tri(q(m, 0, p), q(b, 0, p * 1.1), q(m, e, 0.12 * p)); }
  };
  const s = lerp(0, 0.75, age);
  line(s, 1, 0, o.thick * (0.4 + 0.6 * left), 0.5 + 0.9 * left);
  line(s + 0.18 * left, 0.86, o.thick * 1.7, o.thick * 0.28, 0.25 + 0.6 * left); line(s + 0.28 * left, 0.78, -o.thick * 1.7, o.thick * 0.28, 0.25 + 0.6 * left);
  return F.paint(rampOf(o.colors), { keep: o.keep, low: 0.1, smooth: o.smooth });
}

const EFFECTS = { impact, dust, flame, shockwave };
function effect(name, opts) {
  if (!Object.prototype.hasOwnProperty.call(EFFECTS, name)) throw new Error('Unknown effect: ' + name + ' (have ' + Object.keys(EFFECTS).join(', ') + ')');
  return smoothly(EFFECTS[name], opts);
}

/** A picture k times smaller: each pixel is the mean of its area, so hard edges become clean ones. */
function reduce(im, k) {
  const W = Math.floor(im.width / k), H = Math.floor(im.height / k), out = new Canvas(W, H, { mode: 'pixel' }), d = im.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let R = 0, G = 0, B = 0, A = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const p = ((y * k + j) * im.width + x * k + i) * 4, a = d[p + 3]; R += d[p] * a; G += d[p + 1] * a; B += d[p + 2] * a; A += a; }
    if (A) { const q = (y * W + x) * 4; out.data[q] = R / A; out.data[q + 1] = G / A; out.data[q + 2] = B / A; out.data[q + 3] = A / (k * k); }
  }
  return out;
}
/** An effect with the option smooth: drawn three times larger and then made small, for a game with large pictures. */
function smoothly(make, opts) {
  const { smooth: on, ...o } = opts || {}; if (!on) return make(o);
  let big; Field.smooth = true; try { big = make(Object.assign({}, o, { size: (o.size || 96) * 3 })); } finally { Field.smooth = false; }
  return Object.assign({}, big, result(big.frames.map((f) => reduce(f, 3)), big.ms));
}

return { impact, dust, flame, shockwave, trail, pierce, effect, smoothly, reduce, result, Field, EFFECTS, RAMPS, rampOf, grain, random, smooth };
});
