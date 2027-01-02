// Asset Forge 2D - effects of skills in pixel art: energy wave, spin, explosion, ice, lightning, magic circle, projectile and healing light.
// They use the fields of light of effects.js: flat areas with clean edges, a few colours, and shapes that move on their own curves.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../canvas'), require('../core'), require('./effects'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.skills = factory(root.AF2D.canvas, root.AF2D.core, root.AF2D.effects); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (canvasMod, core, fx) {
'use strict';
const { Canvas } = canvasMod, { clamp, lerp } = core, { Field, result, rampOf, grain, random, smooth } = fx, TAU = 2 * Math.PI, rad = (a) => (a * Math.PI) / 180, part = (v) => v - Math.floor(v);

/** Options of an effect; a wrong name is refused. */
function read(opts, rest) {
  const o = Object.assign({ size: 128, seed: 1, ms: 50 }, rest, opts), have = [...new Set(['size', 'seed', 'ms'].concat(Object.keys(rest)))], odd = Object.keys(opts || {}).filter((k) => !have.includes(k));
  if (odd.length) throw new Error('Unknown option: ' + odd.join(', ') + ' (have ' + have.join(', ') + ')');
  if (!(o.size >= 16 && o.size <= (Field.smooth ? 3072 : 1024)) /* smooth: drawn three times larger */ || !(o.frames >= 1 && o.frames <= 120)) throw new Error('An effect needs size from 16 to 1024 and frames from 1 to 120');
  o.ramp = rampOf(o.colors);
  return o;
}
/** loop: t goes from 0 to 1 without the 1, which is the first frame again. */
const film = (o, loop, draw) => result(Array.from({ length: o.frames }, (_, f) => draw(loop ? f / o.frames : o.frames > 1 ? f / (o.frames - 1) : 0.4, f)), o.ms);
const put = (to, from) => { const a = to.data, b = from.data; for (let i = 0; i < a.length; i += 4) if (b[i + 3]) { a[i] = b[i]; a[i + 1] = b[i + 1]; a[i + 2] = b[i + 2]; a[i + 3] = b[i + 3]; } return to; };
/** Star of four points, the sparkle of pixel art. */
const sparkle = (F, x, y, r, s) => { if (r < 0.4) return; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) F.streak(x, y, x + i * r, y + j * r, Math.max(0.6, r * 0.24), s); F.disc(x, y, Math.max(0.9, r * 0.42), s * 1.3); };

/** Crescent of energy that flies. angle: where it goes (degrees, 0 right, 90 up). It opens, flies and breaks; the game moves the picture. */
function wave(opts) {
  const o = read(opts, { frames: 9, colors: 'arcane', angle: 0, ms: 45 }), G = grain(o.seed), S = o.size, c = Math.cos(rad(o.angle)), s = Math.sin(rad(o.angle));
  return film(o, false, (t) => {
    const F = new Field(S, S, 2), open = smooth(-0.12, 0.22, t), gone = smooth(0.62, 1, t), R = S * 0.45 * (0.55 + 0.45 * open), A = S * 0.34, W = S * 0.17 * (0.35 + 0.65 * open) * (1 - gone * 0.75), tail = S * 0.5 * smooth(0, 0.4, t) * (1 - gone * 0.6);
    F.put(0, 0, S, S, (x, y) => {
      const dx = x - S / 2, dy = y - S / 2, u = dx * c - dy * s, v = dx * s + dy * c, q = v / R;
      if (Math.abs(q) >= 1) return 0;
      const edge = A * Math.sqrt(1 - q * q) - S * 0.02 + S * 0.06, d = edge - u, w = W * Math.pow(1 - q * q, 0.8) + 0.5, g = G((v / S) * 16 + 30, (u / S) * 3 + 20 - t * 5);
      if (d < 0) return 0;
      if (d < w) return g + (1 - d / w) * 0.5 < gone * 1.15 ? 0 : 1.15 - 0.85 * Math.pow(d / w, 0.8);
      const l = (d - w) / (tail * (0.3 + g * 1.1) * (1 - q * q * 0.8) + 0.01);
      return l < 1 && g > 0.5 + gone * 0.3 ? (0.52 - 0.34 * l) * (1 - gone * 0.5) : 0;
    });
    return F.paint(o.ramp, { low: 0.1 });
  });
}

/** Blade that goes around the figure. pitch: degrees of the camera; turns; part: 'all', or 'back' and 'front' to draw one behind and one before the figure. */
function spin(opts) {
  const o = read(opts, { frames: 12, colors: 'steel', pitch: 26, turns: 1.6, part: 'all', ms: 40 }), S = o.size, flat = clamp(Math.sin(rad(o.pitch)) * 1.15, 0.2, 1), c = S / 2, G = grain(o.seed);
  if (!['all', 'back', 'front'].includes(o.part)) throw new Error('part must be all, back or front');
  return film(o, false, (t) => {
    const F = new Field(S, S, 2), k = 1 - Math.pow(1 - t, 1.6), head = -0.1 - k * o.turns, long = 0.72 * smooth(-0.05, 0.3, t) * (1 - smooth(0.6, 1, t) * 0.75), gone = smooth(0.66, 1, t);
    F.put(0, 0, S, S, (x, y) => {
      const dx = x - c, dy = (y - c) / flat; if ((o.part === 'back' && dy > 0) || (o.part === 'front' && dy <= 0)) return 0;
      const r = Math.hypot(dx, dy) / (S * 0.47), behind = part(Math.atan2(dy, dx) / TAU - head) / (long || 1e-3); // 0 at the blade, 1 at the end of the trail
      if (behind > 1 || r > 1) return 0;
      const inner = lerp(0.5, 0.95, Math.pow(behind, 0.7)), v = (r - inner) / (1 - inner);
      if (v < 0) return 0;
      const g = G(behind * 9 + 4, r * 14);
      return g < gone * 0.9 - 0.1 ? 0 : (1.25 - behind * 1.05) * (0.3 + 0.9 * Math.pow(v, 1.5)) * (1 - gone * 0.35);
    });
    return F.paint(o.ramp, { low: 0.1 });
  });
}

/** Ball of fire that opens, cools and turns into smoke. */
function explosion(opts) {
  const o = read(opts, { frames: 14, colors: 'blast', puffs: 11, sparks: 16, ms: 50 }), R = random(o.seed), G = grain(o.seed + 3), S = o.size, c = S / 2, puffs = [], bits = [];
  for (let i = 0; i < o.puffs; i++) { const a = (i / o.puffs) * TAU + R() * 0.5; puffs.push({ a, far: i ? 0.11 + R() * 0.09 : 0, r: 0.135 + R() * 0.055, late: R() * 0.1, turn: R() * 40, heat: 0.85 + R() * 0.3 }); }
  for (let i = 0; i < o.sparks; i++) bits.push([R() * TAU, 0.6 + R() * 0.4, 0.5 + R() * 0.4, 0.011 + R() * 0.012]);
  return film(o, false, (t) => {
    const F = new Field(S, S, 2);
    for (const p of puffs) {
      const u = clamp((t - p.late) / (1 - p.late), 0, 1), grow = 1 - Math.pow(1 - u, 4.5), x = c + Math.cos(p.a) * S * p.far * grow * 1.25, y = c + Math.sin(p.a) * S * p.far * grow - S * 0.1 * u * u, r = S * p.r * (0.62 + 0.55 * grow), heat = p.heat * (1.4 - u * 2.1), gone = smooth(0.5, 1.02, u) * 1.3 - 0.3;
      F.put(x - r, y - r, x + r, y + r, (X, Y) => {
        const nx = (X - x) / r, ny = (Y - y) / r, d = nx * nx + ny * ny, g = G((X / S) * 9 + p.turn, (Y / S) * 9 + t * 1.6);
        if (d + (g - 0.5) * 0.8 > 1 || g + (1 - d) * 0.3 < gone) return 0;
        return clamp(0.12 + (1 - d) * 0.3 - ny * 0.1 + (g - 0.5) * 0.5 + Math.max(-0.12, heat * (1 - d * 0.55)), 0.13, 1.2);
      });
    }
    if (t < 0.1) F.disc(c, c, S * lerp(0.2, 0.3, t / 0.1), 1.9);
    for (const [a, v, life, w] of bits) { if (t > life) continue; const q = (k) => S * 0.6 * v * (1 - Math.pow(1 - k, 2.4)), x = Math.cos(a), y = Math.sin(a), b = Math.max(0, t - 0.1), fall = S * 0.16; F.streak(c + x * q(t), c + y * q(t) + fall * t * t, c + x * q(b), c + y * q(b) + fall * b * b, S * w, 1.05 - 0.5 * (t / life)); }
    return F.paint(o.ramp, { low: 0.1 });
  });
}

/** Crystals that break out of the ground and shatter. The ground is at 82% of the height. */
function ice(opts) {
  const o = read(opts, { frames: 16, colors: 'ice', spikes: 7, ms: 50 }), R = random(o.seed), S = o.size, y0 = S * 0.82, list = [], bits = [], n1 = o.ramp.length, C = n1 >= 5 ? o.ramp : Array.from({ length: 5 }, (_, i) => { const k = (i / 4) * (n1 - 1), a = o.ramp[Math.floor(k)], b = o.ramp[Math.ceil(k)]; return a.map((v, e) => Math.round(lerp(v, b[e], k % 1))); }); // the faces of a crystal need five tones
  for (let i = 0; i < o.spikes; i++) { const k = o.spikes > 1 ? (i / (o.spikes - 1)) * 2 - 1 : 0; list.push({ x: S / 2 + k * S * 0.3 + (R() - 0.5) * S * 0.04, h: S * (0.68 - Math.abs(k) * 0.4 + (R() - 0.5) * 0.12), w: S * (0.085 - Math.abs(k) * 0.025 + R() * 0.02), lean: k * 0.34 + (R() - 0.5) * 0.14, late: Math.abs(k) * 0.12 + R() * 0.03, y: y0 + (1 - Math.abs(k)) * S * 0.035 }); }
  list.sort((a, b) => a.y - b.y);
  for (const p of list) for (let j = 0; j < 4; j++) { const up = 0.15 + R() * 0.8; bits.push({ x: p.x + p.lean * p.h * up, y: p.y - p.h * up, vx: (R() - 0.5) * 0.36 + p.lean * 0.3, vy: -0.1 - R() * 0.35, r: S * (0.014 + R() * 0.022), a: R() * TAU, s: (R() - 0.5) * 9 }); }
  const BREAK = 0.66;
  return film(o, false, (t) => {
    const c = new Canvas(S, S, { mode: 'pixel' }), poly = (pts, col) => c.polygon(pts, col), F = new Field(S, S, 2);
    if (t < BREAK) for (const p of list) {
      const u = clamp((t - p.late) / 0.17, 0, 1); if (!u) continue;
      const k = u < 0.7 ? smooth(0, 0.7, u) * 1.1 : lerp(1.1, 1, smooth(0.7, 1, u)), h = p.h * k, w = p.w * (0.6 + 0.4 * k), at = (side, up) => [p.x + p.lean * h * up + side * w, p.y - h * up], tip = at(0, 1), ll = at(-1, 0), rr = at(1, 0), sl = at(-0.95, 0.5), sr = at(0.95, 0.56), ridge = at(0.18, 0.62), foot = at(0.1, -0.03);
      const grow = 1.2, out = (q, dx, dy) => [q[0] + dx * grow, q[1] + dy * grow];
      poly([out(tip, 0, -1.4), out(sr, 1, 0), out(rr, 1, 0), out(foot, 0, 0.8), out(ll, -1, 0), out(sl, -1, 0)], C[0]);
      poly([tip, sl, ll, foot, ridge], C[3]); poly([tip, ridge, foot, rr, sr], C[1]); poly([at(0.3, 0.6), at(0.72, 0.5), at(0.62, 0.02), at(0.24, 0)], C[2]);
      poly([at(-0.55, 0.55), at(-0.3, 0.58), at(-0.38, 0.14), at(-0.66, 0.12)], C[4]); if (w > 3) poly([tip, at(-0.3, 0.76), at(0.02, 0.7)], C[4]);
    }
    for (const b of bits) { const u = (t - BREAK) / (1 - BREAK); if (u <= 0) continue; const x = b.x + b.vx * S * 0.5 * u, y = Math.min(y0 + S * 0.05, b.y + b.vy * S * 0.5 * u + S * 0.75 * u * u), r = b.r * (1.25 - u * 0.9) + 0.4, p = [0, 2.1, 4.2].map((e) => [x + Math.cos(b.a + e + b.s * u) * r * 1.5, y + Math.sin(b.a + e + b.s * u) * r]); poly(p.map(([X, Y]) => [X + (X - x) * 0.5, Y + (Y - y) * 0.5]), C[0]); poly(p, C[b.a > 3 ? 3 : 4]); }
    // cold light on the ground, and a white flash when they come out and when they break
    const flash = (from, r) => { const u = (t - from) / 0.16; if (u >= 0 && u < 1) F.put(0, 0, S, S, (x, y) => { const d = Math.hypot(x - S / 2, (y - y0) / 0.34) / (S * r * (0.5 + 0.5 * Math.sqrt(u))); return d < 1 && d > u * 0.95 ? 0.95 - u * 0.5 : 0; }); };
    flash(0, 0.44); flash(BREAK, 0.46);
    const ground = F.paint(C.slice(1), { low: 0.1 });
    return put(ground, c);
  });
}

/** Lightning that falls to the ground at 85% of the height. A new path in every second frame. */
function lightning(opts) {
  const o = read(opts, { frames: 10, colors: 'storm', forks: 4, ms: 45 }), S = o.size, y0 = S * 0.85, c = S / 2;
  const bolt = (R, a, b, rough, out) => { let pts = [a, b]; for (let k = 0; k < 5; k++) { const next = [pts[0]]; for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = (R() - 0.5) * l * rough; next.push([(p[0] + q[0]) / 2 - ((q[1] - p[1]) / (l || 1)) * m, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / (l || 1)) * m], q); } pts = next; } out.push(pts); return pts; };
  return film(o, false, (t, f) => {
    const F = new Field(S, S, 2), R = random(o.seed * 97 + (f >> 1)), left = f % 2 && t > 0.3 ? 0.62 : 1, power = (1 - smooth(0.45, 0.95, t)) * left, paths = [], main = bolt(R, [c + (R() - 0.5) * S * 0.16, -2], [c, y0], 0.62, paths);
    for (let i = 0; i < o.forks; i++) { const p = main[4 + Math.floor(R() * (main.length - 12))], side = i % 2 ? 1 : -1; bolt(R, p, [p[0] + side * S * (0.12 + R() * 0.13), p[1] + S * (0.12 + R() * 0.16)], 0.7, paths); }
    if (power > 0.05) paths.forEach((path, n) => { const pts = path.map(([x, y]) => [clamp(x, S * 0.05, S * 0.95), y]), w = S * (n ? 0.016 : 0.036) * (0.4 + 0.6 * power); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], e = n ? w * (1 - i / pts.length) + 0.35 : w; F.streak(a[0], a[1], b[0], b[1], e * 1.9 + 0.8, 0.34, e * 1.9 + 0.8); F.streak(a[0], a[1], b[0], b[1], e, n ? 0.95 : 1.9, e); } });
    const r = S * (0.12 + 0.24 * Math.sqrt(t)), w = S * 0.07 * (1 - t) + 0.7;
    F.put(0, y0 - S * 0.2, S, S, (x, y) => { const d = Math.hypot(x - c, (y - y0) / 0.34), q = Math.abs(d - r) / w; return Math.max(q < 1 && t < 0.85 ? (0.85 - t * 0.6) * (1 - q * 0.6) : 0, d < S * 0.17 * power ? 1.3 - d / (S * 0.17) : 0); });
    for (let i = 0; i < 9; i++) { const R2 = random(o.seed * 31 + i), a = -Math.PI * (0.1 + 0.8 * R2()), v = S * (0.2 + R2() * 0.24), k = 1 - Math.pow(1 - t, 2), b = Math.max(0, k - 0.16), x = Math.cos(a) * v, y = Math.sin(a) * v; if (t < 0.5 + R2() * 0.35) F.streak(c + x * k, y0 + y * k + S * 0.2 * t * t, c + x * b, y0 + y * b + S * 0.17 * t * t, S * 0.013 + 0.4, 1.1 - t * 0.7); }
    return F.paint(o.ramp, { low: 0.1 });
  });
}

/** Circle of runes on the ground; a loop that turns. pitch: degrees of the camera. open: 0 to 1, for a circle that is still appearing. */
function circle(opts) {
  const o = read(opts, { frames: 24, colors: 'arcane', pitch: 26, open: 1, ms: 60 }), S = o.size, flat = Math.max(0.2, Math.sin(rad(o.pitch))), R = random(o.seed + 11), c = S / 2, N = 16, thin = Math.max(0.011, 0.9 / S);
  // four signs that repeat, so that a quarter of a turn closes the loop
  const signs = Array.from({ length: 4 }, () => { const bits = []; for (let i = 0; i < 6; i++) bits.push(R() > 0.42); bits[0] = bits[0] || !bits[3]; return bits; }), star = Array.from({ length: 8 }, (_, i) => (i / 8) * TAU).map((a, i, l) => [[Math.cos(a) * 0.66, Math.sin(a) * 0.66], [Math.cos(l[(i + 3) % 8]) * 0.66, Math.sin(l[(i + 3) % 8]) * 0.66]]);
  const near = (x, y, [p, q]) => { const dx = q[0] - p[0], dy = q[1] - p[1], t = clamp(((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy), 0, 1); return Math.hypot(x - p[0] - dx * t, y - p[1] - dy * t); };
  return film(o, true, (t) => {
    const F = new Field(S, S, 3), turn = (t * TAU) / 4, glow = 0.72 + 0.28 * Math.cos(t * TAU), ca = Math.cos(turn), sa = Math.sin(turn), thick = (d, w, s) => (d < w ? s * (1 - 0.35 * (d / w)) : 0);
    F.put(0, 0, S, S, (X, Y) => {
      const x = (X - c) / (S * 0.48), y = (Y - c) / (S * 0.48) / flat, r = Math.hypot(x, y); if (r > 1.02) return 0;
      const a = part((Math.atan2(y, x) - turn) / TAU); if (a > o.open) return 0;
      let v = Math.max(thick(Math.abs(r - 0.97), thin * 2.1, 0.9), thick(Math.abs(r - 0.75), thin * 1.5, 0.75), thick(Math.abs(r - 0.3), thin * 1.6, 0.8));
      if (r > 0.79 && r < 0.93) { const q = a * N, i = Math.floor(q), u = (q - i - 0.5) * 3, w = (r - 0.86) / 0.05, b = signs[i % 4]; // a sign is made of two posts and their bars
        if (Math.abs(u) < 0.95 && Math.abs(w) < 1) { const s = 0.2 + thin * 4; if ((b[0] && Math.abs(u + 0.6) < s) || (b[1] && Math.abs(u - 0.6) < s) || (b[2] && Math.abs(w + 0.75) < 0.3) || (b[3] && Math.abs(w) < 0.3) || (b[4] && Math.abs(w - 0.75) < 0.3) || (b[5] && Math.abs(u) < s)) v = Math.max(v, 0.62 + 0.4 * glow); } }
      if (r < 0.75) { const xr = x * ca + y * sa, yr = -x * sa + y * ca; for (const e of star) v = Math.max(v, thick(near(xr, yr, e), thin * 1.25, 0.55)); }
      if (r < 0.3) v = Math.max(v, thick(Math.abs(r - 0.16 * glow), thin * 1.8, 1.1), r < 0.07 ? 1.2 : 0);
      return Math.max(v, r < 0.97 && r > 0.75 ? 0.14 : 0);
    });
    return F.paint(o.ramp, { low: 0.1 });
  });
}

/** Ball of energy that flies; a loop. angle: where it goes (degrees, 0 right, 90 up). */
function orb(opts) {
  const o = read(opts, { frames: 10, colors: 'fire', angle: 0, ms: 50 }), G = grain(o.seed), S = o.size, c = Math.cos(rad(o.angle)), s = Math.sin(rad(o.angle)), x0 = S / 2 + c * S * 0.22, y0 = S / 2 - s * S * 0.22, r = S * 0.17;
  return film(o, true, (t) => {
    const F = new Field(S, S, 2), noise = (x, y) => lerp(G(x + 9 * t, y), G(x + 9 * (t - 1), y), t);
    F.put(0, 0, S, S, (x, y) => {
      const dx = x - x0, dy = y - y0, u = (dx * c - dy * s) / r, v = (dx * s + dy * c) / r, d = Math.hypot(u, v), g = noise((u + 20) * 0.9, (v + 20) * 1.9);
      const a = Math.atan2(v, u), arm = Math.cos(a * 2 + d * 3.4 + t * TAU * 1) * 0.5 + 0.5;
      let p = d < 1 ? (d < 0.5 ? 1.25 - d * 0.5 : 0.66 + arm * 0.5 - (d - 0.5) * 0.35) : 0;
      if (u < 0.2) { const l = -u / 3.6, w = (1 - l) * 0.98 * (0.72 + 0.5 * g), q = Math.abs(v + (g - 0.5) * 1.1 * l) / (w || 1e-3); if (l < 1 && q < 1) p = Math.max(p, (1 - q * q) * (1.05 - l * 0.95) + (g - 0.5) * 0.7 * (0.3 + l)); }
      return Math.max(p, d < 1.16 + (g - 0.5) * 0.3 ? 0.16 : 0);
    });
    for (let i = 0; i < 5; i++) { const k = part(t + i / 5), q = (i * 0.37) % 1, along = lerp(-0.6, -3.4, k), side = Math.sin(i * 2.4) * (0.7 + 0.5 * k); sparkle(F, x0 + (along * c + side * s) * r, y0 + (-along * s + side * c) * r, S * 0.03 * (1 - k) * (0.7 + q), 1); }
    return F.paint(o.ramp, { low: 0.1 });
  });
}

/** Light that rises around the figure: healing, a stronger level, a blessing. A loop. The ground is at 79% of the height. */
function heal(opts) {
  const o = read(opts, { frames: 16, colors: 'nature', pitch: 26, rays: 9, sparks: 12, ms: 60 }), R = random(o.seed), S = o.size, y0 = S * 0.79, c = S / 2, flat = Math.max(0.2, Math.sin(rad(o.pitch))), rays = [], bits = [];
  for (let i = 0; i < o.rays; i++) { const a = (i / o.rays) * TAU + R() * 0.3; rays.push([Math.cos(a) * 0.36, Math.sin(a) * 0.36 * flat, R(), 0.3 + R() * 0.28, 0.018 + R() * 0.014]); }
  for (let i = 0; i < o.sparks; i++) { const a = R() * TAU, r = Math.sqrt(R()) * 0.38; bits.push([Math.cos(a) * r, Math.sin(a) * r * flat, R(), 0.45 + R() * 0.3, 0.022 + R() * 0.028, R() * TAU]); }
  return film(o, true, (t) => {
    const F = new Field(S, S, 2), beat = 0.5 + 0.5 * Math.cos(t * TAU);
    F.put(0, 0, S, S, (x, y) => { const r = Math.hypot(x - c, (y - y0) / flat) / (S * 0.42), q = Math.abs(r - 0.94), e = Math.abs(r - part(t) * 0.9); return Math.max(q < 0.055 ? 0.9 - q * 6 : 0, e < 0.05 && r < 0.9 ? 0.5 * (1 - part(t)) + 0.1 : 0, r < 0.9 ? 0.13 + 0.05 * beat : 0); });
    for (const [x, y, late, h, w] of rays) { const k = part(t + late), up = Math.sin(k * Math.PI), X = c + x * S, Y = y0 + y * S, H = S * h * up; if (H < 1) continue; F.put(X - S * w, Y - H, X + S * w, Y, (px, py) => { const q = Math.abs(px - X) / (S * w), v = (Y - py) / H; return q < 1 - v * 0.55 ? (0.72 - 0.5 * v) * (1 - q * 0.45) * (0.5 + 0.5 * up) + 0.12 : 0; }); }
    for (const [x, y, late, h, r, a] of bits) { const k = part(t + late); sparkle(F, c + x * S + Math.sin(k * 5 + a) * S * 0.025, y0 + y * S - h * S * k, S * r * Math.sin(k * Math.PI) * (0.8 + 0.3 * Math.sin(k * 14 + a)), 1.05); }
    return F.paint(o.ramp, { low: 0.1 });
  });
}

/** loop: the last frame goes on to the first. at: the place of the effect in its picture, from 0 to 1 (the ground, or the middle). */
const INFO = { impact: {}, dust: { at: [0.5, 0.8] }, flame: { loop: true, at: [0.5, 0.92] }, shockwave: {}, wave: {}, spin: {}, explosion: {}, ice: { at: [0.5, 0.82] }, lightning: { at: [0.5, 0.85] }, circle: { loop: true }, orb: { loop: true }, heal: { loop: true, at: [0.5, 0.79] } };
/** An effect as a game needs it: { image: sheet with rows of frames, frames, info: { cell, anchor, columns, lines, frames, ms, loop } }. maxSize: the widest sheet. */
function sheet(name, opts, maxSize) {
  const e = fx.effect(name, opts), S = e.frameSize, n = e.frames.length, about = INFO[name], columns = Math.max(1, Math.min(n, Math.floor((maxSize || 4096) / S))), lines = Math.ceil(n / columns), image = new Canvas(S * columns, S * lines, { mode: 'pixel' });
  e.frames.forEach((c, i) => { const X = (i % columns) * S, Y = Math.floor(i / columns) * S; for (let y = 0; y < S; y++) image.data.set(c.data.subarray(y * S * 4, (y + 1) * S * 4), ((Y + y) * image.width + X) * 4); });
  return { image, frames: e.frames, info: { cell: [S, S], anchor: (about.at || [0.5, 0.5]).map((v) => Math.round(v * S)), columns, lines, frames: n, ms: e.ms, loop: !!about.loop } };
}

Object.assign(fx.EFFECTS, { wave, spin, explosion, ice, lightning, circle, orb, heal });
return Object.assign(fx, { wave, spin, explosion, ice, lightning, circle, orb, heal, sheet, INFO });
});
