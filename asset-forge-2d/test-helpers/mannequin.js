'use strict';
// A turnaround sheet drawn by code, like one that a person or an image generator would draw: four views of one figure on flat green,
// with contour lines. The tests of forge.figure use it, so that no artwork is needed in the repository.
const forge = require('../src/index');

const BODY = { skin: [224, 172, 138], hair: [70, 46, 36], chest: [224, 172, 138], gloves: [224, 172, 138], legs: [224, 172, 138], boots: [224, 172, 138], belt: [90, 96, 120] };
const ROBE = { cloth: [170, 40, 60], trim: [230, 200, 60] };
const STEEL = { skin: [224, 172, 138], hair: [128, 138, 152], chest: [60, 92, 150], gloves: [196, 150, 40], legs: [66, 120, 74], boots: [120, 62, 44], belt: [40, 40, 52] };

/**
 * o: { height: pixels of the figure, colors, grow: extra width of the clothes, head: size of the head, arm: degrees between arm and body,
 *      hang: how far the hand goes to the front in the profiles, legs: distance between the legs (below 0.04 they touch), locks: length of hair that hangs over the shoulders, robe: height of the hem of a robe that covers the legs (0 = none), swap: profiles in the other order, same: both profiles look left, scales: [4 sizes], drop: how much each
 *      view goes down, background, noise, gap: pixels between the views, margin, figures: which views are drawn }
 */
function sheet(o) {
  const s = Object.assign({ height: 700, colors: BODY, grow: 0, head: 1, arm: 15, hang: 0, legs: 0.052, locks: 0, robe: 0, swap: false, same: false, scales: [1, 1, 1, 1], drop: [0, 0, 0, 0], background: [0, 255, 0], noise: 0, gap: 0.14, margin: 0.06, seed: 1 }, o);
  const H = s.height, wide = Math.round(H * 0.62), space = Math.round(H * s.gap), pad = Math.round(H * s.margin), order = s.figures || ['front', s.swap ? 'right' : 'left', 'back', s.same ? 'left' : s.swap ? 'left' : 'right'];
  const W = pad * 2 + wide * order.length + space * (order.length - 1), T = H + pad * 2 + Math.round(Math.max(...s.drop) * H), c = forge.createCanvas(W, T, { mode: 'pixel' }), d = c.data, line = Math.max(2, Math.round(H * 0.0045));
  for (let i = 0; i < W * T; i++) { d[i * 4] = s.background[0]; d[i * 4 + 1] = s.background[1]; d[i * 4 + 2] = s.background[2]; d[i * 4 + 3] = 255; }
  const P = s.colors, g = s.grow, rad = (s.arm * Math.PI) / 180;
  order.forEach((view, n) => {
    const k = H * s.scales[n], cx = pad + n * (wide + space) + wide / 2, base = pad + H - 1 + s.drop[n] * H, dot = (x, y, col, shade) => { const X = Math.round(x), Y = Math.round(y); if (X < 0 || Y < 0 || X >= W || Y >= T) return; const i = (Y * W + X) * 4; for (let e = 0; e < 3; e++) d[i + e] = col[e] * shade; };
    // one shape: for each height the left and the right edge; drawn with a dark line around it
    const shape = (y0, y1, edges, col) => {
      const a = Math.round(base - y1 * k), b = Math.round(base - y0 * k);
      for (let y = a; y <= b; y++) {
        const t = (base - y) / k, e = edges(Math.min(y1, Math.max(y0, t)));
        if (!e || e[1] <= e[0]) continue;
        const x0 = cx + e[0] * k, x1 = cx + e[1] * k, cc = typeof col === 'function' ? col(t) : col;
        for (let x = Math.round(x0); x <= x1; x++) { const u = (x - x0) / (x1 - x0 || 1), rim = x - x0 < line || x1 - x < line || y - a < line || b - y < line; dot(x, y, rim ? [34, 26, 30] : cc, rim ? 1 : 1.08 - Math.abs(u - 0.42) * 0.42); }
      }
    };
    const round = (y0, y1, x, r) => (t) => { const v = (2 * (t - y0)) / (y1 - y0) - 1, w = r * Math.sqrt(Math.max(0, 1 - v * v * v * v)); return [x - w, x + w]; };
    const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t)), R = 0.062 * s.head, chin = 0.872, top = chin + 0.128 * s.head, K = 1 / top; // the whole figure is always as tall as H
    const at = (y0, y1, fn, col) => shape(y0 * K, y1 * K, (t) => { const e = fn(t / K); return e && [e[0] * K, e[1] * K]; }, typeof col === 'function' ? (t) => col(t / K) : col);
    const limb = (t) => (t < 0.33 ? P.boots : P.legs), sleeve = (t) => (t < 0.585 ? P.gloves : P.chest);
    // a cone from the waist to a hem that is lower in the middle, with a trim
    const robe = (wide) => s.robe && at(s.robe, 0.58, (t) => { const w = lerp(wide, 0.09, (t - s.robe) / (0.58 - s.robe)) * Math.sqrt(Math.min(1, 0.25 + (t - s.robe) / 0.02)); return [-w, w]; }, (t) => (t < s.robe + 0.03 ? ROBE.trim : ROBE.cloth));
    if (view === 'front' || view === 'back') {
      for (const S of [-1, 1]) {
        at(0, 0.5, (t) => { const m = S * (s.legs + 0.012 * (1 - t / 0.5)), w = lerp(0.034, 0.05, t / 0.5) + (t < 0.05 ? 0.008 : 0) + g * 0.5, lim = S * (s.legs < 0.04 ? -0.002 : 0.006); return S > 0 ? [Math.max(lim, m - w), m + w] : [m - w, Math.min(lim, m + w)]; }, limb);
      }
      at(0.845, 0.885, () => [-0.032, 0.032], P.skin);
      at(0.47, 0.85, (t) => { const w = t > 0.82 ? lerp(0.135, 0.045, (t - 0.82) / 0.03) : t > 0.62 ? lerp(0.088, 0.112, (t - 0.62) / 0.14) : lerp(0.1, 0.088, (t - 0.47) / 0.15); return [-w - g, w + g]; }, (t) => (t < 0.57 && t > 0.54 ? P.belt : P.chest));
      robe(0.17);
      for (const S of [-1, 1]) at(0.46, 0.835, (t) => { const down = 0.815 - t, m = S * (0.118 + Math.max(0, down) * Math.tan(rad)), w = (t > 0.815 ? 0.034 * Math.sqrt(Math.max(0, 1 - ((t - 0.815) / 0.02) ** 2)) : t < 0.51 ? 0.03 : lerp(0.024, 0.035, (t - 0.51) / 0.3)) + g * 0.5; return [m - w, m + w]; }, sleeve);
      at(chin, top, round(chin, top, 0, R), view === 'front' ? (t) => (t > chin + (top - chin) * 0.62 ? P.hair : P.skin) : P.hair);
      if (view === 'front') for (const S of [-1, 1]) at(chin + (top - chin) * 0.42, chin + (top - chin) * 0.5, () => [S * R * 0.42 - 0.008, S * R * 0.42 + 0.008], [40, 40, 60]);
    } else {
      const z = view === 'left' ? -1 : 1, e2 = (a, b) => (z < 0 ? [-b, -a] : [a, b]); // a = behind, b = in front
      at(0, 0.5, (t) => (t < 0.045 ? e2(-0.045 - g, 0.105) : e2(-lerp(0.036, 0.062, t / 0.5) - g, lerp(0.034, 0.058, t / 0.5) + g)), limb);
      at(0.845, 0.885, () => e2(-0.03, 0.026), P.skin);
      at(0.47, 0.85, (t) => (t > 0.82 ? e2(-0.05, 0.045) : e2(-0.068 - g, lerp(0.058, 0.075, (t - 0.5) / 0.25) + g)), (t) => (t < 0.57 && t > 0.54 ? P.belt : P.chest));
      robe(0.14);
      at(0.46, 0.83, (t) => { const m = t > 0.66 ? lerp(-0.048, -0.03, (t - 0.66) / 0.17) : lerp(0.014 + s.hang, -0.048, (t - 0.47) / 0.19), w = (t < 0.51 ? 0.032 : 0.033) + g * 0.5; return e2(m - w, m + w); }, sleeve);
      at(chin, top, (t) => { const q = round(chin, top, 0, R * 1.08)(t); return e2(q[0], q[1]); }, (t) => (t > chin + (top - chin) * 0.62 ? P.hair : P.skin));
    }
    if (s.locks) for (const m of view === 'back' ? [-0.055, -0.02, 0.02, 0.055] : view === 'front' ? [-0.06, 0.06] : view === 'left' ? [0.02, 0.055] : [-0.055, -0.02]) at(chin - s.locks, chin + 0.12, (t) => { const w = 0.019 * Math.sqrt(Math.min(1, Math.max(0, (t - chin + s.locks) / 0.03))); return [m - w, m + w]; }, P.hair);
  });
  if (s.noise) { const r = forge.rng(s.seed); for (let i = 0; i < W * T * 4; i++) if (i % 4 !== 3) d[i] = Math.max(0, Math.min(255, d[i] + r.range(-s.noise, s.noise))); }
  return c;
}

/** Objects on green: a sword, a scabbard and a cape, from left to right. */
function objects(o) {
  const s = Object.assign({ height: 420 }, o), H = s.height, c = forge.createCanvas(Math.round(H * 1.2), H + 40, { mode: 'pixel' }), W = c.width, d = c.data;
  for (let i = 0; i < W * c.height; i++) { d[i * 4 + 1] = 255; d[i * 4 + 3] = 255; }
  const box = (x0, y0, x1, y1, col) => { for (let y = Math.round(y0 * H) + 20; y < Math.round(y1 * H) + 20; y++) for (let x = Math.round(x0 * H); x < Math.round(x1 * H); x++) { const i = (y * W + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; } };
  box(0.13, 0, 0.17, 0.78, [200, 208, 220]); box(0.05, 0.78, 0.25, 0.82, [150, 110, 50]); box(0.135, 0.82, 0.165, 1, [90, 50, 40]);
  box(0.4, 0.05, 0.47, 0.95, [110, 70, 44]);
  box(0.62, 0.02, 1.1, 0.98, [150, 40, 46]);
  return c;
}

/** A shield on green: a blue rectangle with a light rim. */
function shield() {
  const c = forge.createCanvas(200, 260, { mode: 'pixel' }), d = c.data;
  for (let y = 0; y < 260; y++) for (let x = 0; x < 200; x++) { const i = (y * 200 + x) * 4, inside = Math.min(x - 30, 169 - x, y - 30, 229 - y); d.set(inside < 0 ? [0, 255, 0, 255] : inside < 12 ? [220, 224, 230, 255] : [40, 70, 190, 255], i); }
  return c;
}

module.exports = { sheet, objects, shield, BODY, STEEL, ROBE };
