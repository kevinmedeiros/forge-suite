// Asset Forge 2D - reads a turnaround sheet by itself: finds the four views, checks that the sheet can be used, and measures
// the body (seams, joints, edges of the limbs). Nothing has to be measured by hand.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./turnaround'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.sheetread = factory(root.AF2D.turnaround); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (turn) {
'use strict';
const { cutout, runs, along, clamp, lerp, smooth, sample } = turn;
const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const pct = (v) => Math.round(v * 100) + '%';

/** Separate drawings of a cutout, from left to right: { x0, x1, y0, y1 }. Loose things smaller than a part of the largest drawing are ignored. */
function figures(img, least) {
  const { width: W, height: H, data: d } = img, ink = new Uint32Array(W);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] >= 128) ink[x]++;
  const list = [];
  let start = -1, last = -1, gap = Math.max(3, Math.round(W * 0.004));
  const close = () => { if (start >= 0) list.push({ x0: start, x1: last }); start = -1; };
  for (let x = 0; x < W; x++) if (ink[x]) { if (start >= 0 && x - last > gap) close(); if (start < 0) start = x; last = x; }
  close();
  for (const f of list) {
    f.y0 = H; f.y1 = 0; f.area = 0;
    for (let y = 0; y < H; y++) for (let x = f.x0; x <= f.x1; x++) if (d[(y * W + x) * 4 + 3] >= 128) { f.area++; if (y < f.y0) f.y0 = y; if (y > f.y1) f.y1 = y; }
  }
  const big = Math.max(0, ...list.map((f) => f.area));
  return list.filter((f) => f.area > big * (least || 0.12));
}

/** Put drawings side by side with the same height and the same ground, whatever the layout of the picture was. */
function arrange(img, figs, height) {
  const gap = 24, pad = 24, scale = figs.map((f) => { const k = height / (f.y1 - f.y0 + 1); return Math.abs(k - 1) < 0.004 ? 1 : k; });
  const wide = figs.map((f, i) => Math.ceil((f.x1 - f.x0 + 1) * scale[i])), W = wide.reduce((a, b) => a + b + gap, gap), H = height + pad * 2, base = pad + height - 1, data = new Uint8ClampedArray(W * H * 4), c = [0, 0, 0, 0], out = [];
  let x0 = gap;
  figs.forEach((f, i) => {
    const k = scale[i];
    for (let y = 0; y < H; y++) for (let x = -2; x < wide[i] + 2; x++) {
      const X = f.x0 + x / k, Y = f.y1 - (base - y) / k, o = (y * W + x0 + x) * 4;
      if (X < f.x0 - 2 || X > f.x1 + 2 || Y < f.y0 - 2 || Y > f.y1 + 2) continue;
      if (k === 1) { const q = (Math.round(Y) * img.width + X) * 4; for (let e = 0; e < 4; e++) data[o + e] = img.data[q + e] || 0; } else { sample(img, X + 0.5, Y + 0.5, c); for (let e = 0; e < 4; e++) data[o + e] = e < 3 ? c[e] : c[3] * 255; }
    }
    out.push({ x0, x1: x0 + wide[i] - 1, y0: Math.round(base - (f.y1 - f.y0) * k), y1: base });
    x0 += wide[i] + gap;
  });
  return { image: { width: W, height: H, data }, figures: out, base };
}

// ---------- hair over the shoulders ----------

/** The colours that fill a place of the picture, without the drawn lines: [[r, g, b], ...]. share: how much of the place a colour and its near shades fill. */
function colorsOf(img, x0, y0, x1, y1, thin, share, leave) {
  const { width: W, data: d } = img, bins = new Map(); let n = 0;
  for (let y = Math.max(thin, Math.round(y0)); y < Math.min(img.height - thin, y1); y += 2) for (let x = Math.max(thin, Math.round(x0)); x < Math.min(W - thin, x1); x += 2) {
    const i = (y * W + x) * 4;
    if (d[i + 3] < 128) continue;
    let flat = true;
    for (const o of [-thin * 4, thin * 4, -thin * W * 4, thin * W * 4]) { const q = i + o; if (d[q + 3] < 128 || Math.abs(d[q] - d[i]) + Math.abs(d[q + 1] - d[i + 1]) + Math.abs(d[q + 2] - d[i + 2]) > 60) { flat = false; break; } }
    if (!flat || (leave && leave(d[i], d[i + 1], d[i + 2]))) continue;
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4); let b = bins.get(k);
    if (!b) bins.set(k, (b = [0, 0, 0, 0]));
    b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++; n++;
  }
  const list = [...bins.values()].map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3], b[3]]);
  return list.filter((c) => list.reduce((s, e) => s + (Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]) < 32 ? e[3] : 0), 0) > n * share && c[3] > n * share * 0.1);
}
const nearest = (list, r, g, b) => { let m = Infinity; for (const c of list) { const v = Math.hypot(c[0] - r, c[1] - g, c[2] - b); if (v < m) m = v; } return m; };
const likeTone = (c, r, g, b, far) => { const l = r + g + b || 1, m = c[0] + c[1] + c[2] || 1; return l > m * 0.42 && Math.hypot(r / l - c[0] / m, g / l - c[1] / m) < far; };

/** Colours of the clothes: the middle of the chest in the front view, and all the views below the longest hair. Hair of the same colour cannot be told from them. */
const clothesOf = (img, V, x, cut, U) => { const thin = Math.max(2, Math.round(U * 0.006)); return [colorsOf(img, x - U * 0.1, cut + U * 0.05, x + U * 0.1, cut + U * 0.25, thin, 0.12)].concat(Object.values(V).map((b) => colorsOf(img, b.x0, cut + U * 0.37, b.x1, cut + U * 0.8, thin, 0.008))).flat(); };

/**
 * Hair that hangs below the neck belongs to the head, and not to the shoulder under it. Finds it by its colour, from the head down.
 * view: { box, x: middle of the neck, cut: row of the neck, throat: true when the neck itself is in front of the hair }, U: size of the body, skin: colour, clothes: colours of clothesOf. Returns null or { has(x, y), bottom, deep, clean(img) }.
 */
function hanging(img, view, U, skin, clothes) {
  const { width: W, data: d } = img, { box } = view, cut = Math.round(view.cut), thin = Math.max(2, Math.round(U * 0.006)), limit = Math.round(U * 0.36), isSkin = (r, g, b) => likeTone(skin, r, g, b, 0.045);
  const x0 = Math.max(0, box.x0 - 2), x1 = Math.min(W - 1, box.x1 + 2), w = x1 - x0 + 1, h = Math.min(img.height - 1 - cut, limit) + 1;
  const hair = colorsOf(img, x0, cut - U * 0.09, x1, cut - U * 0.01, thin, 0.04, isSkin);
  if (!hair.length) return null;
  const memo = new Map(), isHair = (r, g, b) => { const k = (r << 16) | (g << 8) | b; let v = memo.get(k); if (v === undefined) { const a = nearest(hair, r, g, b); memo.set(k, (v = a < 26 && nearest(clothes, r, g, b) > a + 24 && !isSkin(r, g, b))); } return v; };
  const mask = new Uint8Array(w * h), at = (x, y) => ((y + cut) * W + x + x0) * 4, stack = [], wants = (x, y) => { const i = at(x, y); return d[i + 3] >= 128 && !(view.throat && !y && Math.abs(x + x0 - view.x) < U * 0.06) && isHair(d[i], d[i + 1], d[i + 2]); };
  const add = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h && !mask[y * w + x] && wants(x, y)) { mask[y * w + x] = 1; stack.push(y * w + x); } };
  for (let x = 0; x < w; x++) add(x, 0);
  let n = 0, deep = 0;
  while (stack.length) { const q = stack.pop(), x = q % w, y = (q - x) / w; if (y > 0) { n++; if (y > deep) deep = y; } for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [0, -1]]) add(x + a, y + b); }
  if (deep < 2 || n < 12 || deep >= limit - 1) return null; // nothing, or the clothes have the colour of the hair
  // the dark line around it goes with it
  const dark = (x, y) => { const i = at(x, y); return d[i + 3] >= 128 && d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 95 && !isSkin(d[i], d[i + 1], d[i + 2]); };
  for (let k = 0; k < thin * 3; k++) { const more = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!mask[y * w + x] && ((y && mask[(y - 1) * w + x]) || (k <= thin && ((x && mask[y * w + x - 1]) || (x < w - 1 && mask[y * w + x + 1])))) && dark(x, y)) more.push(y * w + x); for (const q of more) mask[q] = 1; }
  let bottom = 0; for (let q = 0; q < mask.length; q++) if (mask[q]) bottom = Math.max(bottom, Math.floor(q / w));
  const has = (x, y) => x >= x0 && x <= x1 && y >= cut && y < cut + h && mask[(y - cut) * w + x - x0] === 1;
  /** The body without this hair: the colour below goes up to a line from the neck to the shoulder, and above it there is nothing. */
  const clean = (out) => {
    const o = out.data, under = new Int32Array(w).fill(-1);
    for (let x = 0; x < w; x++) { let y = bottom; while (y >= 0 && !mask[y * w + x]) y--; if (y < 0) continue; for (let k = y + 1; k < Math.min(h, y + U * 0.03); k++) { const i = at(x, k); if (d[i + 3] >= 128 && !(k < y + U * 0.02 && dark(x, k))) { under[x] = k; break; } } }
    const c = view.x - x0, half = U * 0.05, edge = (s) => { for (let x = s < 0 ? 0 : w - 1; s < 0 ? x < c - half : x > c + half; x -= s) if (under[x] >= 0) return [x, under[x]]; return [c + s * half, 0]; }, L = edge(-1), R = edge(1);
    const roof = (x) => (x < c - half ? lerp(0, L[1], clamp((c - half - x) / (c - half - L[0] || 1), 0, 1)) : x > c + half ? lerp(0, R[1], clamp((x - c - half) / (R[0] - c - half || 1), 0, 1)) : 0);
    for (let x = 0; x < w; x++) for (let y = 0; y <= bottom; y++) {
      if (!mask[y * w + x]) continue;
      const i = at(x, y);
      if (under[x] < 0 || y < roof(x)) { o[i + 3] = 0; continue; }
      const q = at(x, under[x]); for (let e = 0; e < 3; e++) o[i + e] = d[q + e];
    }
    return out;
  };
  return { has, bottom: cut + bottom, deep: deep / U, clean };
}

/** The border of a picture that is not green, as a problem; null when the picture can be used. */
function backgroundOf(image) {
  const { width: W, height: H, data: src } = image;
  let green = 0, n = 0;
  const corner = (x, y) => { const i = (y * W + x) * 4, a = src[i + 3]; n++; if (a < 20 || src[i + 1] - Math.max(src[i], src[i + 2]) > 90) green++; };
  for (let x = 0; x < W; x += 7) { corner(x, 0); corner(x, H - 1); } for (let y = 0; y < H; y += 7) { corner(0, y); corner(W - 1, y); }
  return green < n * 0.9 ? { level: 'error', code: 'background', text: 'The border of the picture is not flat green (only ' + pct(green / n) + ' of it is).', fix: 'Ask for a flat pure green background (#00FF00), without floor, shadow, gradient or frame.' } : null;
}

/** A picture with drawings that are not measured: the diagonal views ('diagonal', always 4) or separate objects ('items', as many as were asked for). */
function readLoose(image, kind, count) {
  const wrong = backgroundOf(image), problems = wrong ? [wrong] : [], figs = wrong ? [] : figures(cutout(image), kind === 'diagonal' ? 0.12 : 0.01), want = kind === 'diagonal' ? 4 : count;
  if (!wrong && (want ? figs.length !== want : !figs.length)) problems.push({ level: 'error', code: 'figures', text: 'Found ' + figs.length + ' separate drawing(s)' + (want ? ', and this sheet has ' + want : '') + '.', fix: 'Ask for ' + (kind === 'diagonal' ? 'four full-body figures' : want ? want + ' separate object(s)' : 'the objects') + ' in one row with a wide green space between them, and nothing else in the picture.' });
  else if (figs.some((f) => f.x0 < 2 || f.y0 < 2 || f.x1 > image.width - 3 || f.y1 > image.height - 3)) problems.push({ level: 'error', code: 'cut', text: 'A drawing touches the edge of the picture.', fix: 'Ask for every drawing complete, with a green margin around it.' });
  else if (kind === 'diagonal') {
    const tall = median(figs.map((f) => f.y1 - f.y0 + 1)), wide = figs.findIndex((f) => { const q = (f.y1 - f.y0 + 1) / (f.x1 - f.x0 + 1); return q < 1.05 || q > 7; });
    if (tall < 200) problems.push({ level: 'error', code: 'small', text: 'The figures are only ' + tall + ' px tall.', fix: 'Use a picture with figures of 600 px or more.' });
    else if (wide >= 0) problems.push({ level: 'error', code: 'shape', text: 'The drawing number ' + (wide + 1) + ' does not have the shape of a standing figure.', fix: 'Ask for four full-body views of the same character, standing in the same pose as in the turnaround sheet.' });
  }
  return { ok: !problems.length, problems, figures: figs };
}

/**
 * A robe or a long skirt: cloth that covers the legs and ends above the boots. Its hem is the end of the picture beside the boots, and the drawn line
 * over them. m: measures of read(). Returns null when there is none, { problem } when it cannot be used, or { hem: { front, left, back, right:
 * (x) -> row }, even: the same hem without the curve of the drawing, level: its middle row, low, high: lowest and highest row of the hem, edge: { view: last row with the whole width } }.
 */
function robeOf(img, V, m) {
  const { width: W, data: d } = img, { by, U } = m, solid = (x, y) => d[(y * W + x) * 4 + 3] >= 128, hem = {}, own = {}, mean1 = [], edge = {}, share = {};
  const lum = (x, y) => { const i = (y * W + x) * 4; return d[i + 3] < 128 ? -1 : d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; }, near = Math.max(2, Math.round(U * 0.0052)), floor = by(0.045), from = Math.round(by(0.36));
  let low = 0, high = Infinity;
  for (const v of ['front', 'left', 'back', 'right']) {
    // the lowest point of each column: cloth, or a boot when it is near the ground
    const ends = [], all = [];
    for (let x = V[v].x0; x <= V[v].x1; x++) { let y = Math.round(m.base); while (y > from && !solid(x, y)) y--; if (y <= from) continue; all.push(x); if (y < floor) ends.push([x, y]); }
    if (!all.length) return null;
    const ys = ends.map((e) => e[1]).sort((a, b) => a - b), mid = ys[ys.length >> 1], free = ends.filter((e) => Math.abs(e[1] - mid) < U * 0.05);
    share[v] = free.length / all.length;
    if (free.length < 8) { hem[v] = null; continue; }
    const x0 = free[0][0], x1 = free[free.length - 1][0], rows = new Float32Array(x1 - x0 + 1).fill(-1); for (const [x, y] of free) rows[x - x0] = y;
    // over a boot: the line that joins the two sides, moved to the drawn line
    for (let a = 1; a < rows.length; a++) {
      if (rows[a] >= 0) continue;
      let b = a; while (rows[b] < 0) b++;
      const ya = rows[a - 1], yb = rows[b], R = Math.round(U * 0.022), w = 2 * R + 1, cost = [], back = [];
      for (let x = a; x < b; x++) {
        const g = lerp(ya, yb, (x - a + 1) / (b - a + 1)), c = new Float32Array(w), k = new Int16Array(w);
        for (let j = 0; j < w; j++) {
          const y = Math.round(g + j - R), l = lum(x + x0, y), up = lum(x + x0, y - near * 2), down = lum(x + x0, y + near * 2), ink = l < 0 ? 0 : clamp((Math.min(up < 0 ? l + 50 : up, down < 0 ? l + 50 : down) - l) / 60, 0, 1);
          let best = 0, bj = j; if (x > a) { best = Infinity; for (let q = -2; q <= 2; q++) { const e = j + q; if (e >= 0 && e < w && cost[x - a - 1][e] + 0.12 * q * q < best) { best = cost[x - a - 1][e] + 0.12 * q * q; bj = e; } } }
          c[j] = best + 1 - ink + 0.3 * ((j - R) / R) ** 2; k[j] = bj;
        }
        cost.push(c); back.push(k);
      }
      let j = 0; const last = cost[cost.length - 1]; last.forEach((c, i) => { if (c < last[j]) j = i; });
      for (let x = b - 1; x >= a; x--) { rows[x] = lerp(ya, yb, (x - a + 1) / (b - a + 1)) + j - R; j = back[x - a][j]; }
      a = b;
    }
    const calm = rows.map((_, i) => { let s = 0, n = 0; for (let q = -3; q <= 3; q++) if (rows[i + q] !== undefined) { s += rows[i + q]; n++; } return s / n; });
    hem[v] = (x) => calm[clamp(Math.round(x) - x0, 0, calm.length - 1)];
    edge[v] = Math.min(calm[0], calm[calm.length - 1]) - U * 0.006;
    // a hem is drawn as a curve in every view, as if seen from above: that curve is not a part of the cloth, but its points and waves are
    const n = calm.length, X = (i) => (n > 1 ? (2 * i) / (n - 1) - 1 : 0), part = (fn) => { let a = 0, b = 0; calm.forEach((c, i) => { a += c * fn(X(i)); b += fn(X(i)) ** 2; }); return a / (b || 1); }, f2 = (x) => x * x - 1 / 3, k = [part(() => 1), part((x) => x), part(f2)];
    mean1.push(k[0]); own[v] = (x) => { const i = clamp(Math.round(x) - x0, 0, n - 1); return calm[i] - k[0] - k[1] * X(i) - k[2] * f2(X(i)); };
    low = Math.max(low, ...calm); high = Math.min(high, ...calm);
  }
  const wide = m.row('front', Math.min(high, by(0.06)) - U * 0.03).reduce((a, q) => Math.max(a, q[1] - q[0]), 0);
  if (!(share.front > 0.25) || wide < m.hips * 0.92) return null; // trousers
  if (['left', 'back', 'right'].some((v) => !(share[v] > 0.15))) return { problem: 'The forge cannot find the hem of the robe in every view.' };
  if (low - high > U * 0.09) return { problem: 'The hem of the robe is not at the same height in every view.' };
  const level = mean(mean1);
  return { hem, even: Object.fromEntries(Object.entries(own).map(([v, fn]) => [v, (x) => level + fn(x)])), level, edge, low, high };
}

/** One row of a figure as its outer edges. */
const outer = (r) => (r.length ? [r[0][0], r[r.length - 1][1]] : null);

/**
 * Measure a sheet. views: order of the drawings, 'front,left,back,right' by default (left = the figure looks to the left of the picture).
 * Returns { ok, problems: [{ level, code, text, fix }], rig, seam, arms, leg, hem, ... }. Measures are pixels of the sheet.
 */
function read(image, opts) {
  const o = Object.assign({ views: ['front', 'left', 'back', 'right'] }, opts), problems = [], bad = (level, code, text, fix) => problems.push({ level, code, text, fix });
  const { width: W, height: H } = image;
  const done = (extra) => Object.assign({ ok: !problems.some((p) => p.level === 'error'), problems }, extra);

  // the background
  const wrong = backgroundOf(image);
  if (wrong) { problems.push(wrong); return done(); }
  let img = cutout(image), fig = figures(img);
  if (fig.length !== 4) {
    bad('error', 'figures', 'Found ' + fig.length + ' separate drawing(s), and a sheet has 4.', fig.length < 4 ? 'Ask for four full-body views in one row with a wide green space between them; nothing may touch the figure beside it.' : 'Ask for only four figures: no text, no details, no weapon drawn apart.');
    return done({ figures: fig });
  }
  const V = Object.fromEntries(o.views.map((v, i) => [v, fig[i]])), heights = fig.map((f) => f.y1 - f.y0 + 1), tall = median(heights);
  if (fig.some((f) => f.x0 < 3 || f.y0 < 3 || f.x1 > W - 4 || f.y1 > H - 4)) bad('error', 'cut', 'A figure touches the edge of the picture.', 'Ask for the whole figure in every view, with a green margin around it.');
  if (tall < 300) bad('error', 'small', 'The figures are only ' + tall + ' px tall.', 'Use a picture with figures of 600 px or more.');
  const off = Math.max(...heights.map((h) => Math.abs(h - tall))) / tall;
  if (off > 0.05) bad('error', 'heights', 'The four views have different heights (up to ' + pct(off) + ').', 'Ask for the same scale in every view: same head height and same foot line.');
  else if (off > 0.02) bad('warning', 'heights', 'The heights of the views differ by ' + (off * 100).toFixed(1) + '%.', 'The forge corrects this; for the best result ask for the same head height and foot line.');
  const feet = Math.max(...fig.map((f) => Math.abs(f.y1 - median(fig.map((g) => g.y1))))) / tall;
  if (feet > 0.04) bad('error', 'feet', 'The feet are not on the same line (' + pct(feet) + ' of the height apart).', 'Ask for all the views standing on the same foot line.');

  if (problems.some((p) => p.level === 'error')) return done({ figures: fig });
  const flat = arrange(img, fig, tall), base = flat.base, height = tall - 1;
  img = flat.image; fig = flat.figures; o.views.forEach((v, i) => { V[v] = fig[i]; });
  const W2 = img.width, memo = new Map(), row = (v, y) => { const q = Math.round(clamp(y, 0, img.height - 1)), key = V[v].x0 * 8192 + q; let r = memo.get(key); if (!r) memo.set(key, (r = runs(img, q, V[v].x0, V[v].x1))); return r; };
  const at = (t) => base - t * height, rows = (a, b, fn) => { for (let y = at(a); y <= at(b); y++) if (fn(y) === true) return y; return null; };

  // a figure is one piece from the hair to the soles
  for (const v of o.views) { let gap = 0; for (let y = Math.round(at(0.96)); y < at(0.03) && gap < Math.max(2, height * 0.004); y++) gap = row(v, y).length ? 0 : gap + 1; if (gap >= Math.max(2, height * 0.004)) bad('error', 'broken', 'The view number ' + (o.views.indexOf(v) + 1) + ' is cut in two by the background.', 'Ask for a solid figure, without green on it. What is green in the character must be darker than the background.'); }
  if (problems.some((p) => p.code === 'broken')) return done({ figures: fig });

  // the neck is the narrowest place between the head and the arms. The rest of the body is measured from it: u = 1 for a tall
  // heroic figure, less for a big head on a small body
  const width = (r) => r[1] - r[0];
  const from = Math.round(at(0.985)), to = Math.round(at(0.4)), wides = []; let neck = null;
  for (let y = from; y <= to; y++) { const e = outer(row('front', y)); wides.push(e ? width(e) : 0); }
  // below a neck there are arms beside the body. Without that rule, a robe between the hands and its wide hem looks like a neck
  let hands = -1; for (let y = from; y < base; y++) if (row('front', y).filter((r) => width(r) > height * 0.02).length > 2) hands = y;
  const lowest = hands > at(0.75) ? hands - height * 0.1 : Infinity;
  for (let i = 1, above = 0, score = 0.95; i < wides.length; i++) { // the line of a neck has something wider above it and below it
    above = Math.max(above, wides[i - 1]);
    const below = Math.max(...wides.slice(i, i + Math.round(height * 0.14))), q = wides[i] / (Math.min(above, below) || 1);
    if (wides[i] && q < score && from + i >= at(0.93) && from + i < lowest) { score = q; neck = from + i; }
  }
  if (neck == null) neck = at(1);
  const u = (base - neck) / height / 0.858, U = height * u, by = (t) => at(t * u), body = (a, b, fn) => rows(a * u, b * u, fn);
  if (u > 1.065) { bad('error', 'neck', 'The forge cannot find the neck of the figure.', 'Ask for a visible neck: no tall pointed hat, no hood, no collar and no long hair that hides the line between head and shoulders.'); return done({ figures: fig }); }
  // the colour of the face, and the hair that hangs below the neck
  const whole = img, half0 = (fig[0].x1 - fig[0].x0) * 0.05, head = (neck - V.front.y0), nose = (V.front.x0 + V.front.x1) / 2, lums = [], skin = [0, 0, 0], hang = {};
  for (let y = Math.round(neck - head * 0.38); y < neck - head * 0.1; y++) for (let x = Math.round(nose - half0); x <= nose + half0; x++) { const i = (y * W2 + x) * 4; if (img.data[i + 3] >= 128) lums.push([img.data[i], img.data[i + 1], img.data[i + 2]]); }
  for (let e = 0; e < 3; e++) skin[e] = median(lums.map((c) => c[e]));
  // the same picture twice: the head of the back view is the one of the front view
  { const F = V.front, K = V.back; let n = 0, diff = 0; for (let y = Math.round(F.y0); y < neck; y += 2) for (let x = F.x0; x <= F.x1; x += 2) { const i = (y * W2 + x) * 4, j = (y * W2 + x - F.x0 + K.x0) * 4; if (img.data[i + 3] < 128) continue; n++; for (let e = 0; e < 3; e++) diff += Math.abs(img.data[i + e] - img.data[j + e]) / 3; }
    if (n && diff / n < 2.5) { bad('error', 'same', 'The back view is the same picture as the front view.', 'Ask for exact views in this order: front, left profile, back, right profile.'); return done({ figures: fig }); } }
  const clothes = clothesOf(whole, V, nose, neck, U);
  for (const v of o.views) { const e = outer(row(v, neck)); if (!e) continue; const h = (v === 'front' || v === 'back') ? (V[v].x0 + V[v].x1) / 2 : mean([0.5, 0.6].map((t) => mean(outer(row(v, by(t))) || [0, 0]))); hang[v] = hanging(whole, { box: V[v], x: h, cut: neck, throat: v === 'front' }, U, skin, clothes); }
  // long hair is seen from both sides; in one of them only, it is a part of the clothes with the same colour
  const deep = (v) => (hang[v] ? hang[v].deep : 0);
  if (Math.abs(deep('left') - deep('right')) > 0.06) hang.left = hang.right = null;
  if (Object.values(hang).some(Boolean)) { img = { width: W2, height: whole.height, data: Uint8ClampedArray.from(whole.data) }; for (const q of Object.values(hang)) if (q) q.clean(img); memo.clear(); }
  if (Math.max(...o.views.map(deep)) > 0.12) bad('warning', 'hair', 'The hair goes over the shoulders. It will move in one piece with the head.', 'For hair that swings, ask for hair that ends above the shoulders, and draw the long part as an item of the kind "hair".');
  const mid = (v) => { const l = []; rows(0.97, 0.8 * u, (y) => { const e = outer(row(v, y)); if (e) l.push((e[0] + e[1]) / 2); }); body(0.3, 0.12, (y) => { const e = outer(row(v, y)); if (e) l.push((e[0] + e[1]) / 2); }); return median(l); };
  const front = mid('front'), back = mid('back');

  const wideOf = (v) => median([0.62, 0.66, 0.7, 0.74].map((t) => width(outer(row(v, by(t))) || [0, 0]))), wf = wideOf('front');
  for (const v of ['left', 'right']) if (wideOf(v) > wf * 0.72) bad('error', 'views', 'The view number ' + (o.views.indexOf(v) + 1) + ' is not a profile.', 'Ask for exact views in this order: front, left profile, back, right profile. No three-quarter views.');
  if (Math.abs(wideOf('back') - wf) > wf * 0.15) bad('warning', 'back', 'The back view is not as wide as the front view.', 'Ask for the same pose in every view.');
  if (problems.some((p) => p.code === 'views')) return done({ figures: fig });
  // the toes show where a profile looks
  const looks = (v) => { const toe = median([0.01, 0.02, 0.03].map((t) => mean(outer(row(v, by(t))) || [0, 0]))), leg = median([0.1, 0.12, 0.14].map((t) => mean(outer(row(v, by(t))) || [0, 0]))); return toe < leg ? 'left' : 'right'; };
  if (looks('left') === 'right' && looks('right') === 'left') { const t = V.left; V.left = V.right; V.right = t; bad('note', 'swapped', 'The two profiles are in the other order. The forge changed them.', ''); }
  else if (looks('left') === looks('right')) { bad('error', 'direction', 'Both profiles look to the same side.', 'Ask for the left profile looking to the left edge of the picture and the right profile looking to the right edge.'); return done({ figures: fig }); }

  /** Width of the run that has the middle of the body. */
  const gap1 = (v, y) => { const r = row(v, y).find((q) => q[0] <= front && q[1] >= front); return r ? width(r) : 0; };
  // gaps of the front and back views: arm | torso | arm, and leg | leg
  const gap = (v, c) => {
    const s = { arms: [], legs: [] };
    body(0.8, 0.03, (y) => {
      const r = row(v, y), left = [], right = [];
      for (let i = 1; i < r.length; i++) { const g = [r[i - 1][1], r[i][0]]; if (g[1] - g[0] < U * 0.004) continue; (g[1] < c ? left : g[0] > c ? right : s.legs.push([y, g[0], g[1]]) && []).push([y, c - (g[0] + g[1]) / 2, g]); }
      if (left.length && right.length) s.arms.push([y, Math.abs(left[left.length - 1][1]), Math.abs(right[0][1])]);
    });
    return s;
  };
  const gf = gap('front', front), gb = gap('back', back), arms = gf.arms.filter((a) => a[0] < by(0.36));
  if (arms.length < U * 0.05) {
    bad('error', 'arms', 'The arms touch the body in the front view, so the forge cannot separate them.', 'Ask for a relaxed A-pose: arms straight, about 15 degrees away from the body, with green visible between the arm and the waist.');
    return done({ figures: fig });
  }
  const robe = !gf.legs.length || gf.legs[0][0] > by(0.36) ? robeOf(img, V, { row, by, base, U, front, hips: gap1('front', by(0.5)) }) : null;
  if (!robe && (!gf.legs.length || gf.legs.length < U * 0.15)) { bad('error', 'legs', 'The legs touch each other in the front view.', 'Ask for legs slightly apart, with green visible between them from the knees to the feet. If a robe or a long skirt covers them, ask for a hem at the height of the ankles, with both boots fully visible below it.'); return done({ figures: fig }); }
  if (robe && robe.problem) { bad('error', 'hem', robe.problem, 'Ask for a robe or skirt that is closed in front, with its hem at the height of the ankles in every view and both boots fully visible below it.'); return done({ figures: fig }); }
  if (robe) bad('note', 'robe', 'A robe or a long skirt covers the legs. It will move as cloth.', '');

  const fist = arms[arms.length - 1][0], pit = arms[0][0];
  // the end of the arms: the outer run goes on below the last gap while it stays narrow and in its place
  let hand = fist;
  for (let y = fist + 1; y < fist + U * 0.07; y++) { const r = row('front', y); if (r.length < 3 || width(r[0]) > U * 0.1) break; hand = y; }
  const crotch = robe ? by(0.43) : gf.legs[0][0]; // covered legs are where they usually are

  // the shoulder: where the line of the neck opens quickly
  let should = by(0.82);
  const half = (y) => { const e = outer(row('front', y)); return e ? width(e) / 2 : 0; };
  for (let y = neck; y < by(0.7); y++) if (half(y) > half(pit) * 0.72) { should = y; break; }

  // seam between arm and torso: the middle of the gap below the armpit, and above it a line to the shoulder
  const seam = arms.filter((_, i) => i % 6 === 0).map(([y, a, b]) => [y, (a + b) / 2]), first = seam[0][1], shoulderX = lerp(first, half(pit), -0.12);
  const above = [[lerp(should, pit, 0.08), shoulderX * 0.98], [lerp(should, pit, 0.45), shoulderX * 1.02], [lerp(should, pit, 0.8), first * 0.99]];
  const cut = above.concat(seam), last = seam[seam.length - 1];
  if (robe) cut.push([hand + U * 0.01, last[1]], [hand + U * 0.02, W2]); else cut.push([by(0.3), last[1]]); // below the hands there is only the cloth

  const wide = (y) => { const r = row('front', y).filter((q) => q[1] < front - along(cut, y) + U * 0.01); return r.length ? r[0] : null; };
  const armAt = (y) => { const e = outer(row('front', y)), s = along(cut, y), r = wide(y); return r && r[1] < front - s + U * 0.02 && r[1] > e[0] ? [front - r[0], front - Math.min(r[1], front - s)] : [front - e[0], s]; };
  const thick = (y) => { const a = armAt(y); return Math.max(4, a[0] - a[1]); }, centre = (y) => { const a = armAt(y); return (a[0] + a[1]) / 2; };

  // the wrist is the narrowest place above the fist
  let wrist = lerp(pit, hand, 0.8), slim = Infinity;
  for (let y = lerp(pit, hand, 0.6); y < hand - U * 0.062; y++) { const t = thick(y); if (t < slim) { slim = t; wrist = y; } }
  const top = lerp(should, pit, 0.22), elbow = lerp(top, wrist, 0.50);

  // ---------- profiles ----------
  // luminance of a point of the picture, -1 outside the figure
  const near = Math.max(2, Math.round(U * 0.0052));
  const lum = (v, x, y) => { const X = Math.round(x), Y = Math.round(y), i = (Y * W2 + X) * 4; return X < 0 || X >= W2 || Y < 0 || Y >= img.height || img.data[i + 3] < 128 ? -1 : img.data[i] * 0.3 + img.data[i + 1] * 0.59 + img.data[i + 2] * 0.11; };
  // how much a place looks like a drawn line: darker than both sides
  const inkAt = (v, x, y) => { const c = Math.min(lum(v, x, y), lum(v, x + 1, y)); if (c < 0) return 0; let a = lum(v, x - near, y), b = lum(v, x + near + 1, y); if (a < 0 && b < 0) return 0; if (a < 0) a = c + 50; if (b < 0) b = c + 50; return clamp((Math.min(a, b) - c) / 60, 0, 1) * 0.7 + clamp((Math.max(a, b) - c) / 90, 0, 1) * 0.3; };
  /** Line that goes down through the drawing near an expected place: guess(y) -> x. free = how far it can go. */
  const follow = (v, y0, y1, guess, free, pull) => {
    const step = 2, n = Math.max(2, Math.floor((y1 - y0) / step)), R = Math.round(free / step), w = 2 * R + 1, cost = [], from = [];
    for (let i = 0; i <= n; i++) {
      const y = y0 + i * step, g = guess(y), c = new Float32Array(w), k = new Int16Array(w);
      for (let j = 0; j < w; j++) {
        const x = g + (j - R) * step, own = 1 - inkAt(v, x, y) + pull * ((j - R) / R) ** 2;
        let best = 0, bj = j;
        if (i) { best = Infinity; for (let q = -2; q <= 2; q++) { const e = j + q; if (e < 0 || e >= w) continue; const t = cost[i - 1][e] + 0.10 * q * q; if (t < best) { best = t; bj = e; } } }
        c[j] = own + best; k[j] = bj;
      }
      cost.push(c); from.push(k);
    }
    let j = 0; cost[n].forEach((c, i) => { if (c < cost[n][j]) j = i; });
    const out = []; let sum = 0;
    for (let i = n; i >= 0; i--) { const y = y0 + i * step, x = guess(y) + (j - R) * step; out.push([y, x]); sum += inkAt(v, x, y); j = from[i][j]; }
    out.reverse();
    return { points: out, found: sum / (n + 1) };
  };
  const look = { left: -1, right: 1 }, axis = { left: 0, right: 0 }, side = (v, y) => outer(row(v, y)) || [V[v].x0, V[v].x1];
  // vertical axis of a profile: the middle of the neck and the head's back; the same point of the body in both profiles
  for (const v of ['left', 'right']) axis[v] = median([0.44, 0.46, 0.48, 0.5, 0.52].map((t) => mean(side(v, by(t)))));
  // both profiles are the same silhouette mirrored: the shift that joins them best
  const sum = (() => { let best = axis.left + axis.right, e = Infinity; for (let s = -12; s <= 12; s++) { let d = 0; for (let t = 0.04; t < 0.99; t += 0.02) { const a = side('left', by(t)), b = side('right', by(t)), m = axis.left + axis.right + s; d += Math.abs(m - a[0] - b[1]) + Math.abs(m - a[1] - b[0]); } if (d < e) { e = d; best = axis.left + axis.right + s; } } return best; })();
  axis.right = sum - axis.left;
  const J = { top, elbow, wrist, hand };
  // expected arm in the profile: where the arm of a relaxed pose hangs, with the thickness that the front view shows
  const armPrior = (v, e, h, w) => { // e, h: how far the elbow and the hand are from that place; w: thickness of the hand
    const s = look[v], line = [[J.top - U * 0.02, -0.036], [J.elbow, -0.052 + e], [lerp(J.elbow, J.wrist, 0.5), -0.030 + (e + h) / 2], [J.wrist, -0.002 + h], [J.hand, 0.018 + h]];
    return (y) => { const c = axis[v] + s * along(line, y) * U, d = (thick(y) * 0.5 + U * 0.010) * lerp(1, 0.92 * w, smooth(J.elbow, J.wrist, y)); return [c - s * d, c + s * d]; }; // [back, front]
  };
  /**
   * The place of the arm in this drawing. In the front and in the back view nothing lies behind the arm, so its colours in each row are known:
   * in the profile the arm is where those colours are, with a line at its two edges. Both profiles show the same arm.
   */
  const pose = (() => {
    const px = (x, y) => (Math.round(y) * W2 + Math.round(x)) * 4, ys = [], d = img.data, NX = 48, span = U * 0.24, maps = { left: [], right: [] };
    for (let y = lerp(J.top, J.elbow, 0.4); y < J.hand - U * 0.012; y += U * 0.011) ys.push(y);
    for (const y of ys) {
      const inks = [];
      for (const dy of [-0.016, -0.008, 0, 0.008, 0.016]) for (const m of [front, back]) for (const k of [-0.32, -0.16, 0, 0.16, 0.32]) for (const s of [-1, 1]) { const Y = clamp(y + dy * U, J.top, J.hand - U * 0.01), i = px(m + s * (centre(Y) + k * thick(Y)), Y); if (d[i + 3] > 200 && d[i] + d[i + 1] + d[i + 2] > 110) inks.push(i); }
      for (const v of ['left', 'right']) {
        const own = new Float32Array(NX), line = new Float32Array(NX);
        for (let j = 0; j < NX; j++) {
          const x = axis[v] + look[v] * (j / (NX - 1) - 0.5) * 2 * span, i = px(x, y);
          let best = 1e9; if (d[i + 3] > 128) for (const q of inks) { const e = Math.abs(d[i] - d[q]) + Math.abs(d[i + 1] - d[q + 1]) + Math.abs(d[i + 2] - d[q + 2]); if (e < best) best = e; }
          own[j] = d[i + 3] > 128 ? 1 - smooth(24, 90, best) : -0.5;
          for (let q = -3; q <= 3; q++) line[j] = Math.max(line[j], inkAt(v, x + q * U * 0.0026, y));
        }
        maps[v].push([own, line]);
      }
    }
    const score = (e, h, w) => {
      let sum = 0;
      for (const v of ['left', 'right']) {
        const g = armPrior(v, e, h, w), at = (x) => clamp(Math.round(((look[v] * (x - axis[v])) / span / 2 + 0.5) * (NX - 1)), 0, NX - 1);
        ys.forEach((y, n) => { const [a, b] = g(y).map(at), [own, line] = maps[v][n], near1 = Math.max(2, Math.round((b - a) * 0.3)); let i = 0, o = 0, m = 0; for (let j = a + 1; j < b; j++) i += own[j]; for (let j = 1; j <= near1; j++) for (const q of [a - j, b + j]) if (q >= 0 && q < NX) { o += Math.max(0, own[q]); m++; } sum += i / Math.max(1, b - a - 1) - (0.6 * o) / (m || 1) + 0.35 * (line[a] + line[b]); });
      }
      return sum / (2 * ys.length);
    };
    const still = score(0, 0, 1); let best = [0, 0, 1], top1 = still + 0.08; // the usual place has the hand in front of the hip: an arm can hang straighter, and a small gain is not enough to believe it
    for (let e = -0.02; e < 0.021; e += 0.01) for (let h = -0.11; h < 0.001; h += 0.01) for (const w of [1, 1.15]) { const s = score(e, h, w) - (Math.abs(e) + Math.abs(h)) * 0.5 - (w - 1) * 0.2; if (s > top1) { top1 = s; best = [e, h, w]; } }
    return Object.assign(best, { gain: top1 - still, still });
  })();
  const armLines = {};
  for (const v of ['left', 'right']) {
    const g = armPrior(v, ...pose), y0 = J.top - U * 0.01, y1 = J.hand - U * 0.006, sides = [0, 1].map((i) => follow(v, y0, y1, (y) => g(y)[i], U * 0.03, 0.5));
    const use = sides.map((q, i) => (q.found > 0.25 ? q.points : q.points.map(([y]) => [y, g(y)[i]])));
    const calm = (l, i) => mean([-6, -4, -2, 0, 2, 4, 6].map((d) => l[clamp(i + d, 0, l.length - 1)][1]));
    armLines[v] = use[0].map(([y], i) => { const a = calm(use[0], i), b = calm(use[1], i); return [y, Math.min(a, b), Math.max(a, b)]; });
    armLines[v].found = sides.map((q) => q.found);
  }
  // front edge of the nearer leg: the silhouette, or a line inside it when the other leg is drawn in front
  const legWidth = (y) => { const r = row('front', y).filter((q) => q[1] < front + U * 0.02); return r.length ? width(r[r.length - 1]) : U * 0.07; };
  const legLines = {};
  for (const v of ['left', 'right']) {
    const s = look[v], edge = (y) => { const e = side(v, y); return s < 0 ? e[0] : e[1]; }, backEdge = (y) => { const e = side(v, y); return s < 0 ? e[1] : e[0]; };
    const guess = (y) => { const e = edge(y), b = backEdge(y), full = Math.abs(e - b), w = clamp(legWidth(y) * 1.06, full * 0.55, full); return b + s * w; };
    const y1 = by(0.075), y0 = robe ? Math.min(robe.low + 2, y1 - 4) : crotch + U * 0.02, q = robe ? { points: [[y0, guess(y0)], [y1, guess(y1)]], found: 1 } : follow(v, y0, y1, guess, U * 0.03, 0.35);
    legLines[v] = q.points.map(([y, x]) => { const e = edge(y), g = q.found > 0.25 ? x : guess(y); return [y, s < 0 ? Math.max(g, e) : Math.min(g, e)]; });
    // the foot: from the ankle to the toes, which the lowest rows show (the other foot, drawn higher, is not there)
    const low = [0.005, 0.008, 0.011, 0.014].map((t) => { const r = row(v, by(t)); return r.length ? r[s < 0 ? r.length - 1 : 0][s < 0 ? 0 : 1] : edge(by(0.01)); }), toe = s < 0 ? Math.min(...low) : Math.max(...low), ankle = legLines[v][legLines[v].length - 1][1];
    for (let i = 1; i <= 10; i++) legLines[v].push([by(lerp(0.074, 0.024, i / 10)), lerp(ankle, toe, Math.pow(i / 10, 1.6))]);
    legLines[v].found = q.found;
  }
  return done({ robe, armPose: pose, armLines, legLines, axis, side, look, img, whole, hang, skin, clothes, figures: fig, V, row, at, base, height, front, back, neck, should, pit, crotch, hand, wrist, elbow, top, cut, thick, centre, half, outer, u, U, by });
}
return { figures, arrange, read, readLoose, hanging };
});
