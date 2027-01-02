// Asset Forge 2D - the hand that holds something, and the hand that opens. A sheet shows closed hands that hold nothing; around a handle the program makes a real
// fist: the back of the hand, four fingers that go around the handle, and the thumb that closes over them, in the size and the colours of
// the drawn hand. It is made in the place of the sheet: the arm hangs, and the handle goes from the back (-z) to the front (+z), where the thumb is.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./turnaround'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.hand = factory(root.AF2D.turnaround); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (T) {
'use strict';
const { clamp, lerp, smooth } = T, RAD = Math.PI / 180;
const ellipse = (k) => Math.sqrt(Math.max(0, 1 - k * k)), curve = (stops, x) => { let i = 0; while (i < stops.length - 2 && x > stops[i + 1][0]) i++; const k = smooth(stops[i][0], stops[i + 1][0], x); return stops[i][1].map((v, e) => lerp(v, stops[i + 1][1][e], k)); };

/**
 * Sizes of the fist. o: { side: 1 left, -1 right, wrist, at: middle of the handle in the hand, both [x, y, z], radius: of the handle, 0 for an empty fist,
 * wide: the four fingers side by side, deep and broad: the wrist from the front and from the side, open: 0 = a fist, 1 = the fingers are straight and apart }
 */
function shape(o) {
  const w = o.wide / 4, R = o.radius ? clamp(o.radius, w * 0.45, w * 1.9) : w * 0.3, F = clamp(w * 1.06, 0.008, 0.05);
  return { w, R, F, out: R + F, high: Math.max(o.wrist[1] - o.at[1], R + F * 0.9) };
}

/**
 * The surfaces of the fist: [{ name, mesh }]. o: see shape, and { inks: { palm, finger, tip } each [line, shadow, middle, light], flat: whole tones
 * and not a mixture, pixels: height of the figure, fine: how many points of paint for each point of the surface }.
 */
function fist(o) {
  const { w, R, F, high } = shape(o), { side, at, wrist } = o, count = o.flat && w * o.pixels < 2.4 ? 3 : 4, wide = (w * 4) / count, line = o.flat ? clamp(1 - 0.95 / (wide * o.pixels), 0.4, 0.85) : 0, put = (x, y, z) => [at[0] + side * x, at[1] + y, at[2] + z], out = [], open = o.open || 0;
  const ink = (list, v) => { const k = clamp(v, 0, 1) * 3, i = Math.min(2, Math.floor(k)); return o.flat ? list[Math.round(k)] : list[i].map((c, e) => lerp(c, list[i + 1][e], k - i)); };
  const add = (name, rows, columns, point, paint) => out.push({ name, mesh: T.solid({ rows: o.flat ? rows * 2 : rows, columns: o.flat ? columns * 2 : columns, detail: o.flat ? null : [o.fine, o.fine], point, paint }) });
  // the back of the hand: from the wrist to the knuckles, outside of the handle; its heel closes the top of the handle. [middle, half] across and along the handle
  const from = (wrist[0] - at[0]) * side, back = [[-R * 0.5, [R + F * 0.55, F * 0.4, 0, o.wide * 0.44]], [R * 0.35, [R + F * 0.42, F * 0.62, 0, o.wide * 0.49]], [R + F * 0.35, [F * 0.16, R + F * 0.84, 0, o.wide * 0.48]], [high * 0.9, [from * 0.9, o.deep * 0.4, (wrist[2] - at[2]) * 0.9, o.broad * 0.4]]];
  add('palm', 12, 16, (t, a) => { const y = lerp(back[3][0], back[0][0], t), [x, hx, z, hz] = curve(back, y), e = ellipse(Math.max(0, t - 0.82) / 0.18) * ellipse(Math.max(0, 0.1 - t) / 0.1), p = 0.8, c = Math.cos(a), s = Math.sin(a); return put(x + Math.sign(c) * Math.abs(c) ** p * hx * e, y, z + Math.sign(s) * Math.abs(s) ** p * hz * e); },
    (t, a) => ink(o.inks.palm, 0.72 + 0.14 * Math.cos(a) - 0.3 * smooth(0.72, 1, Math.abs(Math.sin(a))) - 0.45 * smooth(0.86, 1, t)));
  // the fingers: first, middle, ring and little. They begin at the knuckles and go under the handle to the palm.
  // in the smallest pixel art four fingers would melt into one: there are three, each with a dark line beside it
  const long = [0.96, 1, 0.97, 0.86], end = [-212, -220, -216, -205], round = (v) => { const c = Math.abs(Math.cos(v)), s = Math.abs(Math.sin(v)); return (c ** 3 + s ** 3) ** (-1 / 3); };
  for (let i = 0; i < count; i++) {
    const z = ((count - 1) / 2 - i) * wide, thick = (F / 2) * (i === 3 ? 0.9 : 1), begin = 22;
    add('finger' + i, 14, 10, (t, a) => {
      const q = lerp(begin, end[i], t) * RAD, k = (R + F * 0.5) * (1 + (round(q) - 1) * 0.55) * long[i], e = ellipse(Math.max(0, 0.12 - t) / 0.12) * ellipse(Math.max(0, t - 0.88) / 0.12), r = k + Math.cos(a) * thick * lerp(1, 0.84, t) * e;
      if (open) { // the same finger with less bend: from the knuckle it goes on to the other side of the wrist
        const bent = 1 - 0.9 * open, v = lerp(begin, begin + (end[i] - begin) * bent, t) * RAD, l = (R + F * 0.5) * long[i], u = begin * RAD, c = Math.cos(a) * thick * lerp(1, 0.8, t) * e;
        return put(Math.cos(u) * l + ((Math.cos(v) - Math.cos(u)) * l) / bent + Math.cos(v) * c, Math.sin(u) * l + ((Math.sin(v) - Math.sin(u)) * l) / bent + Math.sin(v) * c, z * (1 + 0.42 * open * t) + Math.sin(a) * wide * 0.5 * lerp(1, 0.82, t) * e);
      }
      return put(Math.cos(q) * r, Math.sin(q) * r, z + Math.sin(a) * wide * 0.53 * lerp(1, 0.9, t) * e);
    }, (t, a) => {
      const q = lerp(begin, end[i], t), joint = Math.max(0, 1 - Math.abs(q + 28) / 16, 1 - Math.abs(q + 128) / 16); // light on the knuckles
      return ink(t < 0.42 ? o.inks.finger : o.inks.tip, 0.68 + 0.26 * joint - (line ? (Math.abs(Math.sin(a)) > line ? 0.4 + 0.26 * joint : 0) : 0.66 * smooth(0.62, 0.98, Math.abs(Math.sin(a)))) - 0.3 * smooth(0.9, 1, t));
    });
  }
  // the thumb: from the front of the wrist over the handle, and it lies on the first two fingers
  const A = [-R * 0.1, R + F * 0.62, w * 1.35], B = [-(R + F * 1.0), R + F * 0.55, w * 1.85], C = [-(R + F * 1.18), -R * 0.45, w * 0.7], far = [[-R * 0.5, R + F * 0.1, w * 2.7], [-R * 0.3, -R * 0.9, w * 3.5]], bend = (t, e) => (1 - t) ** 2 * A[e] + 2 * t * (1 - t) * B[e] + t * t * C[e], go = (t, e) => 2 * (1 - t) * (B[e] - A[e]) + 2 * t * (C[e] - B[e]);
  if (open) for (let e = 0; e < 3; e++) { B[e] = lerp(B[e], far[0][e], open); C[e] = lerp(C[e], far[1][e], open); } // an open hand has its thumb apart
  add('thumb', 12, 10, (t, a) => {
    const d = [0, 1, 2].map((e) => go(t, e)), l = Math.hypot(...d), n = d.map((v) => v / l), k = -n[0], u0 = [-1 - n[0] * k, -n[1] * k, -n[2] * k], m = Math.hypot(...u0) || 1, u = u0.map((v) => v / m), v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const e = ellipse(Math.max(0, 0.1 - t) / 0.1) * ellipse(Math.max(0, t - 0.84) / 0.16), r = F * lerp(0.6, 0.47, t) * e, c = Math.cos(a) * r * 0.9, s = Math.sin(a) * r * 1.08;
    return put(...[0, 1, 2].map((i) => bend(t, i) + u[i] * c + v[i] * s));
  }, (t, a) => ink(t < 0.5 ? o.inks.finger : o.inks.tip, 0.8 + 0.08 * Math.cos(a) - 0.62 * smooth(0.7, 1, Math.abs(Math.sin(a))) - 0.25 * smooth(0.92, 1, t)));
  return out;
}

return { shape, fist };
});
