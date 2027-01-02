// Asset Forge 2D - animated sprites from a turnaround sheet (front, left, back and right views of the same pose).
// The silhouettes of the four views give the volume of each body part, and the drawing itself is the paint: what you see
// in the sheet is what the sprite shows. A skeleton inside moves the volume, and an orthographic camera draws it from any
// direction. Sheets with the same pose share the skeleton, so their pieces of equipment can be exchanged.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../canvas'), require('../solids'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.turnaround = factory(root.AF2D.canvas, root.AF2D.solids); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (canvasMod, solids) {
'use strict';
const { Canvas } = canvasMod;
const { mul, apply, add, rotX, rotY, rotZ, euler, camera } = solids;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const transpose = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** Value of a line of points [[y, v], ...] at y. The points go in any order; outside them the nearest one counts. */
function along(points, y) {
  const p = points.sorted || (points.sorted = points.slice().sort((a, b) => a[0] - b[0]));
  if (y <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (y <= p[i][0]) return lerp(p[i - 1][1], p[i][1], (y - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1));
  return p[p.length - 1][1];
}

// ---------- the sheet ----------

/** Remove a flat green background: { width, height, data: RGBA } with clean edges. Green inside the drawing (eyes, clothes) stays. */
function cutout(img) {
  const { width: W, height: H } = img, src = img.data, data = new Uint8ClampedArray(src), reach = Math.max(2, Math.round(H * 0.0032)), far = new Uint8Array(W * H), key = (i) => src[i + 1] - Math.max(src[i], src[i + 2]);
  for (let q = 0; q < far.length; q++) far[q] = src[q * 4 + 3] < 8 || key(q * 4) >= 134 ? 0 : 255;
  for (let y = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++, q++) if (far[q]) far[q] = Math.min(far[q], (x ? far[q - 1] : 254) + 1, (y ? far[q - W] : 254) + 1);
  for (let y = H - 1, q = W * H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--, q--) if (far[q]) far[q] = Math.min(far[q], (x < W - 1 ? far[q + 1] : 254) + 1, (y < H - 1 ? far[q + W] : 254) + 1);
  for (let q = 0; q < far.length; q++) {
    if (far[q] > reach) continue;
    // full green is background; a little green beside it is the background showing through
    const i = q * 4, green = key(i);
    data[i + 1] = Math.min(src[i + 1], Math.max(src[i], src[i + 2])); data[i + 3] = src[i + 3] * (1 - clamp((green - 24) / 110, 0, 1));
  }
  return { width: W, height: H, data };
}

/**
 * Remove the dark line around the figure: pixels at less than `width` of the edge that are darker than the paint beside them
 * take the colour of that paint. The line belongs to the view of the sheet; each sprite gets its own.
 */
function unline(img, width) {
  const { width: W, height: H, data: d } = img, n = W * H, dist = new Uint8Array(n).fill(255), from = new Int32Array(n).fill(-1);
  const NEAR = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
  let line = [];
  for (let p = 0; p < n; p++) if (d[p * 4 + 3] < 128) { dist[p] = 0; }
  for (let p = W + 1; p < n - W - 1; p++) if (dist[p] === 0) { for (const q of NEAR) if (dist[p + q] === 255) { line.push(p); break; } }
  const edge = [];
  for (let s = 1; s <= width && line.length; s++) {
    const next = [];
    for (const p of line) for (const q of NEAR) { const o = p + q; if (o >= 0 && o < n && dist[o] === 255) { dist[o] = s; next.push(o); edge.push(o); } }
    line = next;
  }
  // from the paint inside back to the edge
  let wave = [];
  for (const p of line) for (const q of NEAR) { const o = p + q; if (o >= 0 && o < n && dist[o] === 255 && from[o] < 0) { from[o] = o; wave.push(o); } }
  for (let s = 0; s < width * 1.6 && wave.length; s++) {
    const next = [];
    for (const p of wave) for (const q of NEAR) { const o = p + q; if (o >= 0 && o < n && from[o] < 0 && dist[o] > 0 && dist[o] < 255) { from[o] = from[p]; next.push(o); } }
    wave = next;
  }
  const luma = (p) => d[p * 4] * 0.3 + d[p * 4 + 1] * 0.59 + d[p * 4 + 2] * 0.11, copy = [];
  for (const p of edge) if (from[p] >= 0 && luma(p) < luma(from[p]) * 0.8) copy.push(p);
  for (const p of copy) { const f = from[p] * 4; d[p * 4] = d[f]; d[p * 4 + 1] = d[f + 1]; d[p * 4 + 2] = d[f + 2]; }
  return img;
}

/** Bilinear colour of a cutout at (x, y) into out[0..3], without the colour of transparent pixels. */
function sample(img, x, y, out) {
  const { width: W, height: H, data: d } = img;
  if (img.crisp) { const k = (clamp(Math.floor(y), 0, H - 1) * W + clamp(Math.floor(x), 0, W - 1)) * 4; for (let e = 0; e < 4; e++) out[e] = d[k + e]; out[3] = out[3] < 128 ? 0 : 1; return; }
  x = clamp(x - 0.5, 0, W - 1.001); y = clamp(y - 0.5, 0, H - 1.001);
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const k = ((y0 + j) * W + x0 + i) * 4, w = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * d[k + 3];
    r += d[k] * w; g += d[k + 1] * w; b += d[k + 2] * w; a += w;
  }
  if (a > 0) { out[0] = r / a; out[1] = g / a; out[2] = b / a; } else out[0] = out[1] = out[2] = 0;
  out[3] = a / 255;
}

/** Runs of opaque pixels of one row between x0 and x1: [[first, last], ...]. Gaps of up to 3 pixels do not count. */
function runs(img, y, x0, x1) {
  const out = [], d = img.data, row = clamp(Math.round(y), 0, img.height - 1) * img.width;
  let start = -1, last = -9;
  for (let x = Math.max(0, x0); x <= Math.min(img.width - 1, x1); x++) {
    if (d[(row + x) * 4 + 3] < 128) continue;
    if (start < 0) start = x; else if (x - last > 3) { out.push([start, last]); start = x; }
    last = x;
  }
  if (start >= 0) out.push([start, last]);
  return out.filter((r) => r[1] - r[0] >= 3);
}

/** Half size copies until the figure has about the wanted height: the drawing is not sampled with gaps. */
function shrink(img, scale) {
  while (scale <= 0.5) {
    const W = img.width >> 1, H = img.height >> 1, d = img.data, out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const k = ((y * 2 + j) * img.width + x * 2 + i) * 4, w = d[k + 3];
        r += d[k] * w; g += d[k + 1] * w; b += d[k + 2] * w; a += w;
      }
      const o = (y * W + x) * 4;
      if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a / 4; }
    }
    img = { width: W, height: H, data: out };
    scale *= 2;
  }
  return img;
}

/** The colour of a list that is the most like a colour. Squares, with more weight on green, as the eye sees it. */
function closest(colors, r, g, b) { let at = 0, best = Infinity; for (let i = 0; i < colors.length; i++) { const c = colors[i], e = 2 * (c[0] - r) ** 2 + 4 * (c[1] - g) ** 2 + 3 * (c[2] - b) ** 2; if (e < best) { best = e; at = i; } } return at; }
const luma = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

/**
 * Flat tones, as a pixel artist works: every colour of a drawing becomes one of a few, and a small pixel takes the tone that wins in its area
 * and never a mixture of two. of(r, g, b) is the number of the tone; vote(numbers, n, weights) the winner. lines: a dark line and a small light count for more.
 */
function tones(colors, shown, lines) {
  const known = new Map(), L = colors.map(luma), sorted = L.slice().sort((a, b) => a - b), low = Math.min(70, sorted[sorted.length >> 2]), high = Math.max(215, sorted[Math.floor(sorted.length * 0.9)]), weight = L.map((l) => (!lines ? 1 : l <= low ? 1.5 : l >= high ? 1.35 : 1)), count = new Float32Array(colors.length);
  const of = (r, g, b) => { const k = (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b); let v = known.get(k); if (v === undefined) known.set(k, (v = closest(colors, r, g, b))); return v; };
  const far = colors.map((a) => Float32Array.from(colors, (b) => Math.sqrt(2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2))), seen = [];
  const vote = (list, n, special) => {
    seen.length = 0;
    for (let i = 0; i < n; i++) { const t = list[i]; if (!count[t]) seen.push(t); count[t] += special ? special[i] : weight[t]; }
    let best = seen[0], top = Infinity;
    // the tone that is nearest to all the others: in a rough place the middle tone, and not the dirt; at an edge the larger side
    if (seen.length > 1) for (const t of seen) { let s = 0; for (const o of seen) s += count[o] * far[t][o]; if (s < top - 1e-6) { top = s; best = t; } }
    for (const t of seen) count[t] = 0;
    return best;
  };
  return { colors: shown || colors, of, vote };
}

/** A colour with more contrast and more saturation. k: 0 changes nothing, 1 is a lot. */
function vivid(c, k) {
  const l = luma(c) / 255, want = lerp(l, l * l * (3 - 2 * l), k), f = l ? want / l : 1;
  return [0, 1, 2].map((i) => Math.round(clamp(want * 255 + (c[i] * f - want * 255) * (1 + 0.35 * k), 0, 255)));
}

/** A smaller drawing with only those tones. */
function posterize(img, scale, T) {
  const W = Math.max(1, Math.round(img.width * scale)), H = Math.max(1, Math.round(img.height * scale)), d = img.data, out = new Uint8ClampedArray(W * H * 4), list = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor((x * img.width) / W), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / W)), y0 = Math.floor((y * img.height) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / H));
    let n = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * img.width + i) * 4; if (d[k + 3] >= 128) list[n++] = T.of(d[k], d[k + 1], d[k + 2]); }
    if (n * 2 < (x1 - x0) * (y1 - y0)) continue;
    const o = (y * W + x) * 4; out.set(T.colors[T.vote(list, n)], o); out[o + 3] = 255;
  }
  return { width: W, height: H, data: out, crisp: true };
}

/**
 * Small picture of a part of a drawing, for the places where every pixel counts (a face). box: [x0, y0, x1, y1] of the drawing that is kept;
 * inside(x, y) leaves out what is not wanted. o: { scale, angle, pivot: [x, y], sway: { x, y, of(x, y) } } - sway moves what hangs (hair) by x and y pixels,
 * times of() from 0 to 1 at each place of the drawing. angle turns the drawing around the pivot, which falls in the middle
 * of a pixel. Each pixel takes more of what is special in its area (an eye, the line of the mouth) than of the plain skin around it.
 * Returns { width, height, data, pivot }.
 */
function miniature(img, box, o) {
  const k = o.scale, a = ((o.angle || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), [px, py] = o.pivot, corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => [((x - px) * c - (y - py) * s) * k, ((x - px) * s + (y - py) * c) * k]);
  const W1 = o.sway && (o.sway.x || o.sway.y) ? o.sway : null, more = W1 ? Math.ceil(Math.max(Math.abs(W1.x), Math.abs(W1.y))) : 0;
  const x0 = Math.floor(Math.min(...corners.map((p) => p[0]))) - 1 - more, y0 = Math.floor(Math.min(...corners.map((p) => p[1]))) - 1 - more, W = Math.ceil(Math.max(...corners.map((p) => p[0]))) + 2 + more - x0, H = Math.ceil(Math.max(...corners.map((p) => p[1]))) + 2 + more - y0;
  const n = Math.max(3, Math.ceil(1.25 / k)), P = o.tones, votes = [], special = [], d = img.data, mean = new Float32Array(W * H * 4), out = new Uint8ClampedArray(W * H * 4), cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const list = [], q = y * W + x; let R = 0, G = 0, B = 0, A = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let u = (x + x0 + (i + 0.5) / n - 0.5) / k, v = (y + y0 + (j + 0.5) / n - 0.5) / k, X = Math.round(px + u * c + v * s), Y = Math.round(py - u * s + v * c);
      if (W1) { const w = W1.of(X, Y) / k; if (w) { u -= W1.x * w; v -= W1.y * w; X = Math.round(px + u * c + v * s); Y = Math.round(py - u * s + v * c); } }
      if (X < box[0] || Y < box[1] || X > box[2] || Y > box[3] || (o.inside && !o.inside(X, Y))) continue;
      const e = (Y * img.width + X) * 4, w = d[e + 3];
      if (w < 128) continue;
      R += d[e]; G += d[e + 1]; B += d[e + 2]; A++; list.push(d[e], d[e + 1], d[e + 2]);
    }
    if (A) { mean[q * 4] = R / A; mean[q * 4 + 1] = G / A; mean[q * 4 + 2] = B / A; mean[q * 4 + 3] = A / (n * n); }
    cells.push(list);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = y * W + x; if (mean[q * 4 + 3] < 0.5) continue;
    // what the neighbourhood looks like
    const g = [0, 0, 0, 0]; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const e = (Y * W + X) * 4, w = mean[e + 3] * (i || j ? 1 : 2) * (i && j ? 0.5 : 1); for (let m = 0; m < 3; m++) g[m] += mean[e + m] * w; g[3] += w; }
    const list = cells[q], sum = [0, 0, 0, 0];
    if (P) { for (let i = 0; i < list.length; i += 3) { votes[i / 3] = P.of(list[i], list[i + 1], list[i + 2]); special[i / 3] = 0.12 + Math.hypot(list[i] - g[0] / g[3], list[i + 1] - g[1] / g[3], list[i + 2] - g[2] / g[3]) / 255; } out.set(P.colors[P.vote(votes, list.length / 3, special)], q * 4); out[q * 4 + 3] = 255; continue; }
    for (let i = 0; i < list.length; i += 3) { const w = 0.06 + Math.hypot(list[i] - g[0] / g[3], list[i + 1] - g[1] / g[3], list[i + 2] - g[2] / g[3]) / 255; for (let m = 0; m < 3; m++) sum[m] += list[i + m] * w; sum[3] += w; }
    for (let m = 0; m < 3; m++) out[q * 4 + m] = sum[m] / sum[3]; out[q * 4 + 3] = 255;
  }
  return { width: W, height: H, data: out, pivot: [-x0, -y0] };
}

/** A part of a drawing, ready for swing(): only the box, without what inside(x, y) leaves out, and not much larger than the wanted scale. */
function cut(img, box, inside, scale) {
  const w = box[2] - box[0] + 5, h = box[3] - box[1] + 5, data = new Uint8ClampedArray(w * h * 4), d = img.data;
  for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) { if (x < 0 || y < 0 || x >= img.width || y >= img.height || (inside && !inside(x, y))) continue; const k = (y * img.width + x) * 4, q = ((y - box[1] + 2) * w + x - box[0] + 2) * 4; data[q] = d[k]; data[q + 1] = d[k + 1]; data[q + 2] = d[k + 2]; data[q + 3] = d[k + 3]; }
  let m = 1; for (let s = scale; s <= 0.5; s *= 2) m /= 2;
  return Object.assign(shrink({ width: w, height: h, data }, scale), { at: [box[0] - 2, box[1] - 2], part: m, box });
}
/** The picture of cut(), turned and with its hair in the wind, one sample for each pixel: for a figure made of samples, where finish() makes the mean. o: as in miniature(). */
function swing(img, o) {
  const { box, at, part: m, width: w, height: h, data: d } = img, k = o.scale, a = ((o.angle || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), [px, py] = o.pivot, W1 = o.sway, more = W1 ? Math.ceil(Math.max(Math.abs(W1.x), Math.abs(W1.y))) : 0;
  const corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => [((x - px) * c - (y - py) * s) * k, ((x - px) * s + (y - py) * c) * k]), x0 = Math.floor(Math.min(...corners.map((p) => p[0]))) - 1 - more, y0 = Math.floor(Math.min(...corners.map((p) => p[1]))) - 1 - more;
  const W = Math.ceil(Math.max(...corners.map((p) => p[0]))) + 2 + more - x0, H = Math.ceil(Math.max(...corners.map((p) => p[1]))) + 2 + more - y0, out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let u = (x + x0) / k, v = (y + y0) / k, X = px + u * c + v * s, Y = py - u * s + v * c;
    if (W1) { const f = W1.of(Math.round(X), Math.round(Y)) / k; if (f) { u -= W1.x * f; v -= W1.y * f; X = px + u * c + v * s; Y = py - u * s + v * c; } }
    X = (X - at[0] + 0.5) * m - 0.5; Y = (Y - at[1] + 0.5) * m - 0.5;
    if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) continue;
    const i = X | 0, j = Y | 0, fx = X - i, fy = Y - j, p = (j * w + i) * 4, r = p + w * 4, a0 = (1 - fx) * (1 - fy) * d[p + 3], a1 = fx * (1 - fy) * d[p + 7], a2 = (1 - fx) * fy * d[r + 3], a3 = fx * fy * d[r + 7], A = a0 + a1 + a2 + a3;
    if (A < 127.5) continue;
    const q = (y * W + x) * 4; for (let e = 0; e < 3; e++) out[q + e] = (d[p + e] * a0 + d[p + 4 + e] * a1 + d[r + e] * a2 + d[r + 4 + e] * a3) / A; out[q + 3] = 255;
  }
  return { width: W, height: H, data: out, pivot: [-x0, -y0] };
}

// ---------- volumes ----------

/** Points [u, v, nu, nv] around a rounded rectangle of half sizes hx and hz, with the same distance between them. */
function ring(n, hx, hz, N) {
  const step = Math.round((Math.log(hx / hz) / Math.LN2) * 24), key = n + ':' + N + ':' + step, known = ring.known || (ring.known = {});
  if (known[key]) return known[key];
  hx = 2 ** (step / 24); hz = 1; // only the proportion counts, and it is the one of the key: the result does not depend on what was asked before
  const fine = 720, pts = [], len = [0];
  for (let i = 0; i <= fine; i++) {
    const t = (i / fine) * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
    pts.push([Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)]);
    if (i) len.push(len[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * hx, (pts[i][1] - pts[i - 1][1]) * hz));
  }
  const out = [];
  for (let j = 0, i = 0; j < N; j++) {
    const want = (len[fine] * j) / N;
    while (len[i + 1] < want) i++;
    const f = (want - len[i]) / (len[i + 1] - len[i] || 1), u = lerp(pts[i][0], pts[i + 1][0], f), v = lerp(pts[i][1], pts[i + 1][1], f);
    const nx = (Math.sign(u) * Math.pow(Math.abs(u), n - 1)) / hx, nz = (Math.sign(v) * Math.pow(Math.abs(v), n - 1)) / hz;
    out.push([u, v, Math.abs(nz) / (Math.hypot(nx, nz) || 1)]);
  }
  return (known[key] = out);
}

/** The ways to paint a surface: with the front and back views, with the side views, or with the one that sees each point best. */
const PAINTS = ['front', 'side', 'both'];

/**
 * The tone of what the arm covers in the side view, made equal to the one that is seen beside the arm: that paint comes from the front or the back view, where the
 * same place can lie in shadow. paint: colours of the side view, one row after another; under: 1 where the arm covers the surface.
 */
function level(paint, under, N) {
  const rows = under.length / N, light = (i) => paint[i * 4] * 0.3 + paint[i * 4 + 1] * 0.59 + paint[i * 4 + 2] * 0.11, near = Math.max(2, Math.round(N * 0.035)), runs1 = [];
  const mean = (r, j, way, skip) => { let R = 0, G = 0, B = 0, n = 0; for (let e = skip; e < skip + near; e++) { const i = r * N + (((j + way * e) % N) + N) % N; if (!paint[i * 4 + 3] || under[i] !== (skip ? 0 : 1)) continue; R += paint[i * 4]; G += paint[i * 4 + 1]; B += paint[i * 4 + 2]; n++; } return n ? [R / n, G / n, B / n, n / near] : null; };
  for (let r = 0; r < rows; r++) for (let j = 0; j < N; j++) {
    if (!under[r * N + j] || under[r * N + ((j + N - 1) % N)]) continue; // where a covered place begins
    let n = 1; while (n < N && under[r * N + ((j + n) % N)]) n++;
    const run = { r, j, n, ends: [] };
    for (const [edge, way] of [[j, -1], [j + n - 1, 1]]) {
      const own = mean(r, edge, -way, 0), seen = mean(r, edge, way, 2), lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 + 4; let e = [0, 0];
      if (own && seen) { const a = lum(own), b = lum(seen), far = Math.hypot(own[0] / a - seen[0] / b, own[1] / a - seen[1] / b, own[2] / a - seen[2] / b); e = [Math.log(clamp(b / a, 0.4, 3)), seen[3] * (1 - smooth(0.25, 0.5, far))]; } // another material says nothing
      run.ends.push(e);
    }
    runs1.push(run);
  }
  const reach1 = Math.max(2, Math.round(rows * 0.05)), key = (q) => (q.j + q.n / 2) % N, out = runs1.map((q) => q.ends.map((_, k) => { let v = 0, w = 0; for (const o of runs1) { const d = Math.abs(o.r - q.r); if (d > reach1 || Math.abs(key(o) - key(q)) > N * 0.2) continue; const f = o.ends[k][1] * (1 - d / (reach1 + 1)); v += o.ends[k][0] * f; w += f; } return [w ? v / w : 0, Math.min(1, w / (reach1 * 0.35))]; }));
  runs1.forEach((q, n) => { const [a, b] = out[n]; for (let e = 0; e < q.n; e++) { const t = q.n > 1 ? e / (q.n - 1) : 0.5, wa = a[1] * (1 - t) + 1e-3, wb = b[1] * t + 1e-3, k = Math.exp(((a[0] * wa + b[0] * wb) / (wa + wb)) * Math.max(a[1] * (1 - t), b[1] * t, Math.min(a[1], b[1]))), i = (q.r * N + ((q.j + e) % N)) * 4; if (light(i / 4) > 0 || k !== 1) for (let c = 0; c < 3; c++) paint[i + c] = Math.min(255, paint[i + c] * k); } });
}

/**
 * A closed surface made of horizontal slices. Every slice is a rounded rectangle: its width comes from the front view and
 * its depth from the side views. All the measures are pixels of the sheet.
 * s: { rig, img, from, to, rows, columns, front(y), back(y), side(y): [first, last] of the slice in each view, sides: { L, R },
 *      round, grow, edge, clampY: [lowest, highest], hidden(side, x, y): true when something covers that point of the side view,
 *      level: true to give that place the tone of what is seen beside it,
 *      paintY(y): row that gives the colour, when it is not the same one,
 *      diagonal: { sheet, top, bottom, views: { se, ne, nw, sw } }: a second sheet that paints the diagonal directions,
 *      capFrom, capTo: height of the rounded end (pixels), keep(u, v, y), drop(r, g, b, u, v, y),
 *      hem: { front, left, back, right: (x) -> row where the surface ends in that view }, even: the same for the surface itself, hemEdge: width of the line there,
 *      detail: [down, across]: how many times finer than the surface its paint is }
 */
function tube(s) {
  const { rig, img } = s, [FR, FC] = s.detail || [1, 1], n = s.round || 2.5, N = (s.columns || 96) * FC, CAP = 7 * FR, along1 = s.rows * FR;
  // each slice: [row of the sheet, size, height above or below the end]
  const slices = [], sign = s.to < s.from ? -1 : 1;
  if (s.capFrom) for (let i = 0; i < CAP; i++) { const a = (i / CAP) * (Math.PI / 2); slices.push([s.from, Math.max(0.02, Math.sin(a)), -sign * s.capFrom * Math.cos(a)]); }
  for (let r = 0; r <= along1; r++) slices.push([lerp(s.from, s.to, r / along1), 1, 0]);
  if (s.capTo) for (let i = CAP - 1; i >= 0; i--) { const a = (i / CAP) * (Math.PI / 2); slices.push([s.to, Math.max(0.02, Math.sin(a)), sign * s.capTo * Math.cos(a)]); }
  const rows = slices.length - 1, count = slices.length * N;
  const pos = new Float32Array(count * 3), paint = PAINTS.map(() => new Float32Array(count * 4)), c = [0, 0, 0, 0], a = [0, 0, 0, 0], grow = 1 + (s.grow || 0);
  const k = img.scale, read = (x, y) => sample(img, x * k, y * k, c), under = s.hidden && s.level ? new Uint8Array(count) : null;
  for (let r = 0; r <= rows; r++) {
    const [Y, size, off] = slices[r], cy = s.clampY ? clamp(Y, s.clampY[0], s.clampY[1]) : Y;
    const f = s.front(cy), b = s.back(cy), d = s.side(cy), y = (rig.base - Y - off) / rig.height;
    const x0 = (f[0] - rig.front) / rig.height, x1 = (f[1] - rig.front) / rig.height, z0 = (rig.left - d[1]) / rig.height, z1 = (rig.left - d[0]) / rig.height;
    const xc = (x0 + x1) / 2, hx = Math.max(1e-4, ((x1 - x0) / 2) * grow), zc = (z0 + z1) / 2, hz = Math.max(1e-4, ((z1 - z0) / 2) * grow);
    // the dark line around the drawing is not part of the surface
    const edge = s.edge == null ? 2 : s.edge, mx = Math.max(0.5, 1 - edge / ((f[1] - f[0]) / 2 || 1)), mz = Math.max(0.5, 1 - edge / ((d[1] - d[0]) / 2 || 1));
    const around = ring(n, hx, hz, N);
    const q0 = s.paintY ? s.paintY(cy) : cy, pf = s.paintY ? s.front(q0) : f, pb = s.paintY ? s.back(q0) : b, pd = s.paintY ? s.side(q0) : d;
    for (let j = 0; j < N; j++) {
      const [U, V, facing] = around[j], u = U * size, v = V * size, i = r * N + j, S = U > 0 ? 'L' : 'R';
      pos[i * 3] = xc + hx * u; pos[i * 3 + 1] = y; pos[i * 3 + 2] = zc + hz * v;
      if (s.keep && !s.keep(u, v, Y)) continue;
      let end = 0;
      if (s.hem) { // the end of the cloth, in the view that sees this point best
        const own = s.even[v >= 0 ? 'front' : 'back'](v >= 0 ? lerp(f[0], f[1], (u + 1) / 2) : lerp(b[1], b[0], (u + 1) / 2)), xs = lerp(d[1], d[0], (v + 1) / 2), other = s.even[S === 'L' ? 'left' : 'right'](S === 'L' ? xs : rig.left + rig.right - xs);
        end = lerp(other, own, smooth(0.3, 0.85, facing));
        if (Y > end) continue;
      }
      // the picture of one view at the place k (0 to 1) of a slice. Each view has its own curve at the end of a cloth: the trim follows the one of this surface
      const at = (view, edges, k, m) => {
        const put = (e) => { const w = lerp(e[0], e[1], k); return m ? rig.left + rig.right - w : w; };
        let x = put(edges === s.front ? pf : edges === s.back ? pb : pd), y = q0;
        if (s.hem) { const e = s.hem[view](x), go = (e - end) * smooth(end - s.hemEdge * 16, end - s.hemEdge * 5, y); y = Math.min(y + go, e - s.hemEdge); if (Math.abs(y - q0) > 0.5) x = put(edges(y)); }
        read(x, y);
      }, face = (u1) => { const e = (u1 + 1) / 2; if (v >= 0) at('front', s.front, e); else at('back', s.back, 1 - e); };
      face(clamp(u, -mx, mx));
      for (let e = 0; e < 4; e++) a[e] = c[e];
      let side = s.sides[S];
      if (side) {
        const e = 1 - (clamp(v, -mz, mz) + 1) / 2;
        if (s.hidden && s.hidden(S, lerp(pd[0], pd[1], e), q0)) { side = false; if (under) under[i] = 1; } else at(S === 'L' ? 'left' : 'right', s.side, e, S !== 'L');
      }
      // no view shows the inner side of a limb or what an arm covers: that takes the paint that is a little away from the edge, where there is no shadow
      const inner = side ? null : [0, 0, 0, 0];
      if (inner) {
        face(clamp(u, -0.68, 0.68)); for (let e2 = 0; e2 < 4; e2++) inner[e2] = c[e2];
        // one place can be on a drawn line, which would become a black patch: there, the middle tone of some places around it
        if (s.level) { const some = [0.52, 0.6, 0.68, 0.76].map((k) => { face((u < 0 ? -1 : 1) * Math.min(k, Math.max(Math.abs(u), 0.52))); return c.slice(); }).sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]), lum = (q) => q[0] + q[1] + q[2] + 12, line = 1 - smooth(0.4, 0.7, lum(inner) / lum(some[2])); for (let e2 = 0; e2 < 4; e2++) inner[e2] = lerp(inner[e2], some[2][e2], line); }
        // a wide cloth has drawn folds: the middle tone of some places near there, and not a fold that would go all the way down
        if (s.hem) { const some = [0.35, 0.45, 0.55, 0.65, 0.75].map((k) => { face((u < 0 ? -1 : 1) * Math.min(k, Math.max(Math.abs(u), 0.35))); return c.slice(); }).sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]); for (let e2 = 0; e2 < 4; e2++) inner[e2] = some[2][e2]; }
      }
      const blend = s.hem ? [1 - smooth(0.04, 0.3, facing), 1 - smooth(0.66, 0.92, facing), 1 - smooth(0.5, 0.78, facing)] : [0, 1, 1 - smooth(0.5, 0.78, facing)]; // a cloth shows more than the view that painted it
      for (let e = 0; e < 3; e++) {
        if (inner && (e === 1 || s.hem || (e && under && under[i]))) { const w1 = !e ? blend[0] : e === 1 || s.hem ? 1 : blend[2]; for (let k2 = 0; k2 < 4; k2++) a[k2] = lerp(a[k2], inner[k2], w1); }
        const w = side ? blend[e] : 0, A = a[3] * (1 - w) + c[3] * w, o = paint[e];
        if (!A) continue;
        const R = (a[0] * a[3] * (1 - w) + c[0] * c[3] * w) / A, G = (a[1] * a[3] * (1 - w) + c[1] * c[3] * w) / A, L = (a[2] * a[3] * (1 - w) + c[2] * c[3] * w) / A;
        o[i * 4] = R; o[i * 4 + 1] = G; o[i * 4 + 2] = L; o[i * 4 + 3] = s.drop && s.drop(R, G, L, u, v, Y) ? 0 : A;
      }
    }
  }
  if (under) for (const e of [1, 2]) level(paint[e], under, N);
  if (s.diagonal) for (const view of s.diagonal) paint.push(project(pos, rows, N, view, slices.map((q) => (s.clampY ? clamp(q[0], s.clampY[0], s.clampY[1]) : q[0]))));
  const mesh = { rows, columns: N, closed: true, pos, paint };
  return s.detail ? coarsen(mesh, FR, FC) : mesh;
}

/**
 * Closed surface made without a picture: point(t, a) -> [x, y, z] and paint(t, a) -> [r, g, b], with t from 0 to 1 along it and a (radians) around it.
 * s: { rows, columns, detail, point, paint }. Its outside is always the side that is lit, in whatever direction a goes.
 */
function solid(s) {
  const [FR, FC] = s.detail || [1, 1], N = s.columns * FC, rows = s.rows * FR, count = (rows + 1) * N, make = (way) => { const pos = new Float32Array(count * 3); for (let r = 0; r <= rows; r++) for (let j = 0; j < N; j++) pos.set(s.point(r / rows, (way * j * 2 * Math.PI) / N), (r * N + j) * 3); return pos; };
  let way = 1, pos = make(1), volume = 0;
  for (let r = 0; r < rows; r++) for (let j = 0; j < N; j++) for (const [a, b, c] of [[r * N + j, r * N + ((j + 1) % N), (r + 1) * N + j], [r * N + ((j + 1) % N), (r + 1) * N + ((j + 1) % N), (r + 1) * N + j]]) { const p = [a, b, c].map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), x = cross(p[1], p[2]); volume += p[0][0] * x[0] + p[0][1] * x[1] + p[0][2] * x[2]; }
  if (volume > 0) { way = -1; pos = make(-1); }
  const color = new Float32Array(count * 4); for (let r = 0; r <= rows; r++) for (let j = 0; j < N; j++) color.set([...s.paint(r / rows, (way * j * 2 * Math.PI) / N), 1], (r * N + j) * 4);
  const mesh = { rows, columns: N, closed: true, pos, paint: [color, color, color] };
  return s.detail ? coarsen(mesh, FR, FC) : mesh;
}

/** A surface with fewer points than its paint: the points say where it is, and a fine picture on it keeps what was drawn. */
function coarsen(mesh, FR, FC) {
  const N = mesh.columns, C = mesh.closed ? N / FC : (N - 1) / FC + 1, R = mesh.rows / FR, pos = new Float32Array((R + 1) * C * 3), made = new Map();
  for (let r = 0; r <= R; r++) for (let j = 0; j < C; j++) { const k = (r * FR * N + j * FC) * 3; pos.set(mesh.pos.subarray(k, k + 3), (r * C + j) * 3); }
  const pack = (q) => { let out = made.get(q); if (!out) { made.set(q, (out = new Uint8ClampedArray(q.length))); for (let i = 0; i < q.length; i += 4) { out[i] = q[i]; out[i + 1] = q[i + 1]; out[i + 2] = q[i + 2]; out[i + 3] = q[i + 3] > 0.5 ? 255 : 0; } } return out; };
  return Object.assign(mesh, { rows: R, columns: C, pos, paint: mesh.paint.map(pack), fine: { rows: mesh.rows, columns: N, down: FR, across: FC } });
}

/** Paint a surface with a view of any other direction: each slice takes the run of the picture with the same row. view: { img, yaw, row(y), edges(y) } */
function project(pos, rows, N, view, ys) {
  const out = new Float32Array((rows + 1) * N * 4), M = camera(view.yaw, 0), c = [0, 0, 0, 0], k = view.img.scale;
  for (let r = 0; r <= rows; r++) {
    const y = view.row(ys[r]), [a, b] = view.edges(y), at = [];
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < N; j++) { const i = (r * N + j) * 3, x = M[0] * pos[i] + M[2] * pos[i + 2]; at.push(x); if (x < lo) lo = x; if (x > hi) hi = x; }
    for (let j = 0; j < N; j++) { sample(view.img, lerp(a + 2, b - 2, (at[j] - lo) / (hi - lo || 1)) * k, y * k, c); out.set(c, (r * N + j) * 4); }
  }
  return out;
}

/** Flat object cut from a picture (a weapon, a cape): place(u, t) gives the point of each side, u from -1 to 1 and t from 0 (top) to 1. */
function plate(s) {
  const { img } = s, [FR, FC] = s.detail || [1, 1], N = (s.columns || 24) * FC, rows = (s.rows || 120) * FR, k = img.scale, faces = s.thick ? 2 : 1, out = [];
  for (let side = 0; side < faces; side++) {
    const pos = new Float32Array((rows + 1) * (N + 1) * 3), color = new Float32Array((rows + 1) * (N + 1) * 4), c = [0, 0, 0, 0];
    for (let r = 0; r <= rows; r++) for (let j = 0; j <= N; j++) {
      const t = r / rows, u = (j / N) * 2 - 1, i = r * (N + 1) + j;
      pos.set(s.place(u, t, side ? -1 : 1), i * 3);
      sample(img, lerp(s.box[0], s.box[2], (u + 1) / 2) * k, lerp(s.box[1], s.box[3], t) * k, c);
      color.set(c, i * 4);
    }
    const mesh = { rows, columns: N + 1, closed: false, pos, paint: [color, color, color], flat: true };
    out.push(s.detail ? coarsen(mesh, FR, FC) : mesh);
  }
  return out;
}

// ---------- skeleton ----------

const BONES = ['hips', 'chest', 'head', 'upper.L', 'upper.R', 'fore.L', 'fore.R', 'hand.L', 'hand.R', 'thigh.L', 'thigh.R', 'shin.L', 'shin.R', 'foot.L', 'foot.R', 'tool', 'grip.L', 'grip.R']; // grip: the fingers, which follow the handle; the palm follows the hand
const B = Object.fromEntries(BONES.map((b, i) => [b, i]));
const REST = { y: 0, pitch: 0, turn: 0, root: [0, 0, 0], hips: [0, 0, 0], footL: null, footR: null, spine: [0, 0, 0], head: [0, 0, 0], armR: [0, 12, 0, 0], armL: [0, 12, 0, 0], legR: [0, 4, 0, 0], legL: [0, 4, 0, 0], handR: [0, 0, 0], handL: [0, 0, 0], blade: null, hold: null, butt: 1, end: [0, 0, 0], plant: 0, left: [0, -0.7], elbow: [0, 0], tool: 0, girth: null, stretch: 1, track: 1 };

/** Shortest turn that takes "down" to the direction d. */
function toward(d) {
  const len = Math.hypot(...d);
  return mul(rotZ((Math.atan2(d[0], -d[1]) * 180) / Math.PI), rotX((Math.asin(clamp(-d[2] / len, -1, 1)) * 180) / Math.PI));
}

/** Turn whose "down" is the direction d; x is the axis of the joint. */
function facing(d, x) {
  const l = Math.hypot(...d), y = d.map((v) => -v / l), k = x[0] * y[0] + x[1] * y[1] + x[2] * y[2], a = x.map((v, i) => v - y[i] * k), m = Math.hypot(...a) || 1, X = a.map((v) => v / m);
  const z = [X[1] * y[2] - X[2] * y[1], X[2] * y[0] - X[0] * y[2], X[0] * y[1] - X[1] * y[0]];
  return [X[0], y[0], z[0], X[1], y[1], z[1], X[2], y[2], z[2]];
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, far3 = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const across = (v, n) => unit(far3(v, n, -dot(v, n))); // the part of v that is at a right angle to n
/** A turn between two turns. */
function between(a, b, w) {
  if (w <= 0) return a; if (w >= 1) return b;
  const m = a.map((v, i) => lerp(v, b[i], w)), y = unit([m[1], m[4], m[7]]), x = across([m[0], m[3], m[6]], y), z = cross(x, y);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}

/** How far a wrist goes, in degrees: twist = the forearm turns, to each side; down, up = the hand leans to the little finger and to the thumb; slant = a handle can also lie this much across the palm; bend = to the palm or to its back with something in the hand, and flex with nothing in it. */
const WRIST = { twist: 80, down: 36, up: 20, slant: 22, bend: 20, flex: 60 };
/** The same number while it is small, and never more than the limit: it slows down softly before it. */
const upTo = (v, most) => { const k = most * 0.75, l = Math.abs(v); return l <= k ? v : Math.sign(v) * (k + (most - k) * (1 - Math.exp((k - l) / (most - k)))); };
/**
 * The hand that holds a handle which points to d, on a forearm with the directions R (x: hinge of the elbow, -y: to the hand, z: to the thumb).
 * The hand goes on in the line of the forearm: turning the forearm and leaning the hand is enough for every direction that a person can reach.
 * Returns { hand, tool: directions of the hand and of the handle that it holds, whose z is the handle, twist, lean: of the hand, in degrees }.
 */
function grasp(R, d) {
  const X = [R[0], R[3], R[6]], F = [-R[1], -R[4], -R[7]], Z = [R[2], R[5], R[8]], dx = dot(d, X), dz = dot(d, Z), side = Math.hypot(dx, dz), deg = 180 / Math.PI;
  const want = Math.atan2(dx, dz) * deg, away = 1 - smooth(110, 180, Math.abs(want)); // behind the arm there is no good side: nothing jumps there
  const twist = upTo(want, WRIST.twist) * away * smooth(0.02, 0.3, side), low = WRIST.down + WRIST.slant, lean = Math.asin(clamp(dot(d, F), -1, 1)) * deg, l = upTo(lean, lean > 0 ? low : WRIST.up);
  const c = Math.cos(twist / deg), s = Math.sin(twist / deg), x = far3(X.map((v) => v * c), Z, -s), ahead = far3(Z.map((v) => v * c), X, s);
  const leaning = (a) => { const z = far3(ahead.map((v) => v * Math.cos(a / deg)), F, Math.sin(a / deg)), y = cross(z, x); return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]; }, own = l > 0 ? (l * WRIST.down) / low : l;
  return { hand: leaning(own), tool: leaning(l), twist, lean: own };
}

/** The hand around a handle that has its own place, as a long weapon: a part of the lean is of the wrist, and the other one is the handle that lies across the palm. f: direction of the forearm. */
function around(f, d) {
  const side = across(d, f), lean = Math.asin(clamp(dot(d, f), -1, 1)), most = lean > 0 ? WRIST.down : WRIST.up, limit = (most * Math.PI) / 180, own = clamp((lean * most) / (most + WRIST.slant), -limit, limit), z = far3(side.map((v) => v * Math.cos(own)), f, Math.sin(own)), x = cross(side, f), y = cross(z, x);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}
/** How hard a wrist works to hold a handle which points to d, on a forearm with the directions R: 0 = at rest. */
function strain(R, d) {
  const deg = 180 / Math.PI, dx = dot(d, [R[0], R[3], R[6]]), dz = dot(d, [R[2], R[5], R[8]]), lean = Math.asin(clamp(-dot(d, [R[1], R[4], R[7]]), -1, 1)) * deg, twist = Math.abs(Math.atan2(dx, dz)) * deg * smooth(0.02, 0.3, Math.hypot(dx, dz));
  return (Math.max(0, twist - 45) / 14) ** 2 + (Math.max(0, lean - 45, -12 - lean) / 8) ** 2;
}
/** The elbow goes where the wrist rests: how much it turns around the line from the shoulder to the hand. Every place counts by how good it is, so it never jumps. */
function ease(work) {
  const all = Array.from({ length: 19 }, (_, i) => (i - 9) * 0.16), cost = all.map((a) => work(a) + (a / 0.9) ** 2), least = Math.min(...cost);
  let n = 0, sum = 0; all.forEach((a, i) => { const w = Math.exp(least - cost[i]); n += w; sum += w * a; });
  return sum / n;
}

/**
 * Two bones that go from a place to another: the directions of both, and the axis of the joint between them. pole: to which side that joint points.
 * They never get longer: near the limit they get straight softly, or the joint would snap.
 */
function reach(from, to, l1, l2, pole) {
  let d = sub(to, from), l = Math.hypot(...d);
  const far = (l1 + l2) * 0.998, near = (l1 + l2) * 0.972;
  if (l > near) { const to1 = near + (far - near) * (1 - Math.exp((near - l) / (far - near))); d = d.map((v) => (v * to1) / l); l = to1; }
  const up = d.map((v) => -v / l), X0 = cross(up, pole), m = Math.hypot(...X0) || 1, X = X0.map((v) => v / m), ahead = cross(X, up), c1 = clamp((l1 * l1 + l * l - l2 * l2) / (2 * l1 * l), -1, 1), s1 = Math.sqrt(1 - c1 * c1);
  const bone1 = d.map((v, i) => (v / l) * l1 * c1 + ahead[i] * l1 * s1);
  return { bone1, bone2: sub(d, bone1), X };
}

/**
 * A long weapon has a place of its own, and the arms go to it. Returns { P: place of the right hand, Q: its lower end, d: where the weapon points }.
 * hold: [to the left, up, forward] from the middle of the shoulders to the right hand, in lengths of the arm. blade: where the weapon points.
 * butt: how far from its lower end the right hand is, in lengths of the arm: the hand slides along it. end, plant: that end stands on the ground there, as a part
 * from 0 to 1: [to the left, height, forward]. left: [how much the left hand holds it, how far from the right one, in lengths of the arm]. girth: see girth.
 */
function staffOf(rig, p, root, collar, bones) {
  const A = rig.arm, K = rig.stride || 1, d0 = apply(mul(root, mul(rotY(p.blade[1]), rotX(-p.blade[0]))), [0, 0, 1]);
  let P = add(collar, apply(root, p.hold.map((v) => v * A))), Q = far3(P, d0, -p.butt * A);
  if (p.plant) { const g = p.end.map((v) => v * K); Q = Q.map((v, i) => lerp(v, g[i], p.plant)); }
  // it never goes through what the figure wears: a thick armour moves it away from the body, and the arms follow
  if (p.girth) for (let i = 0; i < 4; i++) { const w = wayOut(p.girth, bones, Q, far3(P, unit(sub(P, Q)), 0.7 * A)); if (!w) break; w[1] *= 1 - p.plant; P = add(P, w); Q = add(Q, w); }
  return { P, Q, d: unit(sub(P, Q)) };
}

/** The place of the left hand on a long weapon: where the pose wants it, or the nearest place that the arm can reach. It slides softly, and never lets go. */
function second(staff, want, shoulder, A) {
  const g = sub(shoulder, staff.P), s0 = dot(g, staff.d), e = A * A - Math.max(0, dot(g, g) - s0 * s0), half = Math.sqrt((e + Math.hypot(e, 0.06 * A * A)) / 2), u = want * A - s0, l = Math.abs(u), k = 0.55 * half;
  return far3(staff.P, staff.d, s0 + (l <= k ? u : Math.sign(u) * (k + (half - k) * (1 - Math.exp((k - l) / (half - k))))));
}

/**
 * The size of what a figure wears around its trunk and its thighs, measured in the surfaces: [[bone, [[height, middle x, middle z, half width, to the front, to the back], ...]], ...].
 * chests, legs: surfaces of every outfit that counts. pelvis: true to measure the hips too, where a hand hangs.
 */
function girth(rig, chests, legs, pelvis) {
  const J = rig.joints, more = 0.028, R = 5, out = [];
  const around = (meshes, y, side) => {
    const e = [Infinity, -Infinity, Infinity, -Infinity];
    for (const m of meshes) for (let i = 0; i < m.pos.length; i += 3) if (Math.abs(m.pos[i + 1] - y) < 0.022 && (!side || m.pos[i] * side >= 0)) { const x = m.pos[i], z = m.pos[i + 2]; e[0] = Math.min(e[0], x); e[1] = Math.max(e[1], x); e[2] = Math.min(e[2], z); e[3] = Math.max(e[3], z); }
    return e[1] > e[0] ? [y, (e[0] + e[1]) / 2, 0, (e[1] - e[0]) / 2 + more, e[3] + more, -e[2] + more] : null;
  };
  const rows = (meshes, lo, hi, side) => Array.from({ length: R + 1 }, (_, i) => around(meshes, lerp(lo, hi, i / R), side)).filter(Boolean);
  out.push(['chest', rows(chests, J.hips[1], rig.armpit)]);
  for (const [S, side] of [['L', 1], ['R', -1]]) out.push(['thigh.' + S, rows(legs, J.knee[1], J.hip[1] - 0.01, side)]);
  if (pelvis) out.push(['hips', rows(chests.concat(legs), J.hip[1] - 0.07, J.hips[1] + 0.05)]);
  return out.filter((e) => e[1].length > 1);
}

/** How a line from a to b gets out of the trunk and the thighs: the shortest displacement, or null when it is outside. */
function wayOut(girths, bones, a, b) {
  const way = [0, 0, 0]; let any = false;
  for (const [name, rows] of girths) {
    const e = bones[B[name]], M = e.M, k = [0, 1, 2].map((i) => M[i] * M[i] + M[i + 3] * M[i + 3] + M[i + 6] * M[i + 6]), back = (v) => { const q = apply(transpose(M), sub(v, e.T)); return q.map((w, i) => w / k[i]); }; // the trunk can be longer and thinner
    const q0 = back(a), q1 = back(b), lo = rows[0][0], hi = rows[rows.length - 1][0], to = [0, 0, 0]; let all = 0, deep = 0; // the deepest places say where to, all of them a little, so that the way does not jump
    for (let i = 0; i <= 28; i++) {
      const q = q0.map((v, n) => lerp(v, q1[n], i / 28)), y = q[1]; if (y <= lo || y >= hi) continue;
      let r = 0; while (r < rows.length - 2 && rows[r + 1][0] < y) r++;
      const t = (y - rows[r][0]) / (rows[r + 1][0] - rows[r][0]), [, cx, cz, rx, front, rear] = rows[r].map((v, n) => lerp(v, rows[r + 1][n], t)), x = q[0] - cx, z = q[2] - cz, rz = z > 0 ? front : rear, out = Math.hypot(x / rx, z / rz);
      if (out >= 1) continue;
      const nx = x / (rx * rx), nz = z / (rz * rz), n = Math.hypot(nx, nz) || 1e-6, far = ((1 - out) * out) / n * Math.min(1, (y - lo) / 0.03, (hi - y) / 0.03); // near the ends of a part, less and less
      const w = far ** 4; all += w; deep += w * far; to[0] += (w * nx) / n; to[2] += (w * nz) / n;
    }
    if (all > 1e-20) { any = true; deep /= all; const w = apply(M, to.map((v, i) => v / all / Math.sqrt(k[i]))), far = (deep * deep) / (deep + 0.02); for (let i = 0; i < 3; i++) way[i] += w[i] * far; } // it begins softly
  }
  return any ? way : null;
}

/** The smallest turn that takes the direction a to the direction b. */
function turnTo(a, b) {
  const [x, y, z] = cross(a, b), c = dot(a, b), k = 1 / (1 + Math.max(c, -0.99));
  return [c + x * x * k, x * y * k - z, x * z * k + y, x * y * k + z, c + y * y * k, y * z * k - x, x * z * k - y, y * z * k + x, c + z * z * k];
}

/**
 * Turn of a free arm around its shoulder that keeps the hand out of the trunk and of the thighs: a figure with wide hips moves its arms farther from them.
 * from: the shoulder. elbow, palm: from there, in this pose.
 */
function aside(body, bones, from, elbow, palm) {
  let R = null;
  for (let i = 0; i < 6; i++) {
    const P = R ? apply(R, palm) : palm, E = R ? apply(R, elbow) : elbow, w = wayOut(body, bones, add(from, far3(E, sub(P, E), 0.45)), add(from, P));
    if (!w) break;
    const Q = turnTo(unit(P), unit(add(P, w))); R = R ? mul(Q, R) : Q;
  }
  return R;
}

/**
 * Turn and displacement of every bone in a pose: point of the sheet -> point of the pose.
 * A pose gives the angles of a leg, or the place of its foot: footL: [sideways, height, forward, toes up, toes out]. With a place the
 * knee follows, so the foot stays still on the ground while the body moves. root moves the hips, hips turns them: [forward, twist, lean].
 * These lengths are for a leg of a normal figure: rig.stride makes them smaller for short legs, so that a small body does not kneel to take a step.
 * hold: a long weapon that the arms go to: see staffOf. elbow: [right, left], degrees that the elbow goes out and up.
 * track: how far from the middle the feet stand, as a part of the place in the sheet. stretch: height of the trunk, 1 = as drawn; it gets thinner when it gets longer.
 */
function posed(rig, pose) {
  const p = Object.assign({}, REST, pose), J = rig.joints, out = new Array(BONES.length), K = rig.stride || 1, track = p.track, thin = 1 / Math.sqrt(p.stretch);
  const put = (name, R, rest, at, restR) => { const M = restR ? mul(R, transpose(restR)) : R; out[B[name]] = { M, T: sub(at, apply(M, rest)), R, at }; return out[B[name]]; };
  const move = (b, q) => add(apply(b.M, q), b.T);
  const turnedAt = (M, rest, at) => ({ M, R: M, T: sub(at, apply(M, rest)), at }); // turned around a point of the hand
  const root = rotX(p.pitch), pelvis = mul(root, mul(rotY(p.hips[1]), mul(rotX(p.hips[0]), rotZ(p.hips[2])))), hips = put('hips', pelvis, J.hips, add(J.hips, p.root.map((v) => v * K)));
  const spine = mul(root, mul(rotY(p.spine[1]), mul(rotX(p.spine[0]), rotZ(p.spine[2]))));
  const chest = put('chest', p.stretch === 1 ? spine : mul(spine, [thin, 0, 0, 0, p.stretch, 0, 0, 0, thin]), J.hips, hips.at);
  put('head', mul(root, mul(rotY(p.spine[1] + p.head[1]), mul(rotX(p.spine[0] * 0.4 + p.head[0]), rotZ(p.spine[2] + p.head[2])))), J.neck, move(chest, J.neck));
  for (const S of ['L', 'R']) {
    const side = S === 'L' ? 1 : -1, leg = p['leg' + S], at = (q) => [q[0] * side, q[1], q[2]], hp = at(J.hip), kn = at(J.knee), an = at(J.ankle);
    const foot = p['foot' + S], rest3 = toward(sub(kn, hp)), rest4 = toward(sub(an, kn));
    if (foot) {
      const out1 = rotY(side * (foot[4] || 0)), tilt = rotX(-foot[3]), turned = mul(out1, tilt), heel = rig.foot || { heel: -0.035, ball: 0.06 }, pivot = [an[0] * track, 0, foot[3] > 0 ? heel.heel : heel.ball], base = [an[0] * track, an[1], an[2]], ball = [an[0] * track, 0, heel.ball]; // it rolls on the heel or on the ball, and always turns out on the ball: no jump between the two
      const to = add(add(ball, [side * foot[0] * K, foot[1] * K, foot[2] * K]), apply(out1, sub(add(pivot, apply(tilt, sub(base, pivot))), ball))), from = move(hips, hp), l1 = Math.hypot(...sub(kn, hp)), l2 = Math.hypot(...sub(an, kn));
      const { bone1, bone2, X } = reach(from, to, l1, l2, apply(rotY(side * ((foot[4] || 0) * 0.6 + 4) + p.hips[1] * 0.4), [0, 0, 1])); // where the leg is too short, the heel goes up
      const thigh = put('thigh.' + S, facing(bone1, X), hp, from, rest3), shin = put('shin.' + S, facing(bone2, X), kn, move(thigh, kn), rest4);
      put('foot.' + S, turned, an, move(shin, an));
      continue;
    }
    const L1 = mul(root, mul(rotX(-leg[0]), rotZ(side * leg[1]))), thigh = put('thigh.' + S, L1, hp, move(hips, hp), rest3);
    const L2 = mul(L1, rotX(leg[2])), shin = put('shin.' + S, L2, kn, move(thigh, kn), rest4);
    put('foot.' + S, mul(root, rotX(-leg[3])), an, move(shin, an));
  }
  let staff = p.hold && p.blade ? staffOf(rig, p, root, move(chest, [0, J.shoulder[1], 0]), out) : null;
  for (const S of ['R', 'L']) { // the right one first: where its hand is, there is the weapon
    const side = S === 'L' ? 1 : -1, arm = p['arm' + S], h = p['hand' + S], at = (q) => [q[0] * side, q[1], q[2]], sh = at(J.shoulder), el = at(J.elbow), wr = at(J.wrist);
    // the shoulder goes up with a raised arm
    const up = smooth(50, 170, Math.hypot(arm[0], arm[1]));
    let R1 = mul(spine, mul(rotX(-arm[0]), mul(rotZ(side * arm[1]), rotY(side * arm[3]))));
    const rest1 = toward(sub(el, sh)), rest2 = toward(sub(wr, el)), own = (R) => { const H = mul(R, euler([h[0], side * h[1], side * h[2]])); return h[0] || h[1] || h[2] ? mul(grasp(R, [H[2], H[5], H[8]]).hand, rotZ(clamp(side * h[2], -WRIST.flex, WRIST.flex))) : H; }; // the wrist as the pose says it
    let R2 = mul(R1, rotX(-arm[2])); const holds = staff ? (S === 'R' ? 1 : clamp(p.left[0], 0, 1)) : 0;
    if (holds) {
      // the arm goes to the weapon: the hand closes around it, and goes on in the direction of the forearm as far as the weapon lets it
      const P = S === 'R' ? staff.P : second(staff, p.left[1], move(chest, sh), rig.arm), palm = at(rig.hand.map((v, i) => (i ? v : Math.abs(v)))), l1 = Math.hypot(...sub(el, sh)), l2 = Math.hypot(...sub(wr, el)), high = smooth(50, 170, (Math.acos(clamp(-unit(sub(P, move(chest, sh)))[1], -1, 1)) * 180) / Math.PI);
      let from = move(chest, add(sh, [-side * 0.012 * high, 0.03 * high, 0])); const go = sub(P, from), long = Math.hypot(...go), more = 0.14 * rig.arm * smooth(0.62, 1.15, long / rig.arm); from = far3(from, go, more / long); // the shoulder goes with the arm
      const swing1 = ((p.elbow[S === 'R' ? 0 : 1] || 0) * Math.PI) / 180, axis = unit(go), pole0 = across(apply(root, [side * 0.55, -1, -0.3]), axis), side1 = cross(axis, pole0), pole = (more) => far3(pole0.map((v) => v * Math.cos(swing1 + more)), side1, Math.sin(swing1 + more) * side);
      let wrist = P, r, H;
      const arms = (more, times) => { for (let i = 0; i < times; i++) { r = reach(from, wrist, l1, l2, pole(more)); H = around(unit(r.bone2), staff.d); wrist = sub(P, apply(H, sub(palm, wr))); } };
      arms(0, 2);
      const rested = ease((more) => { const e = reach(from, wrist, l1, l2, pole(more)); return strain(facing(e.bone2, e.X.map((v) => -v)), staff.d); });
      arms(rested, 4); r = reach(from, wrist, l1, l2, pole(rested)); // the last word is of the place: the hand never leaves the weapon
      const X = r.X.map((v) => -v), I1 = between(R1, facing(r.bone1, X), holds), I2 = between(R2, facing(r.bone2, X), holds), free = move(chest, add(sh, [-side * 0.012 * up, 0.03 * up, 0]));
      const upper = put('upper.' + S, I1, sh, from.map((v, i) => lerp(free[i], v, holds)), rest1), fore = put('fore.' + S, I2, el, move(upper, el), rest2), hand = put('hand.' + S, holds < 1 ? between(own(R2), mul(H, rest2), holds) : mul(H, rest2), wr, move(fore, wr), rest2);
      const X1 = [0, 3, 6].map((i) => hand.M[i]), Y1 = cross(staff.d, X1), G = [X1[0], Y1[0], staff.d[0], X1[1], Y1[1], staff.d[1], X1[2], Y1[2], staff.d[2]]; // hand.M: no turn of its own in the sheet, so its x is the one of the hand
      out[B['grip.' + S]] = turnedAt(holds < 1 ? between(hand.M, G, holds) : G, palm, move(hand, palm));
      if (S === 'R') { // the weapon slides in the hand, and shows its face to the one who looks
        const g = [-Math.abs(rig.hand[0]), rig.hand[1], rig.hand[2]], x = across(p.eye || apply(hand.M, [1, 0, 0]), staff.d), y = cross(staff.d, x), M = [x[0], y[0], staff.d[0], x[1], y[1], staff.d[1], x[2], y[2], staff.d[2]], P1 = far3(move(hand, g), staff.d, p.tool - Math.hypot(...sub(staff.P, staff.Q)));
        out[B.tool] = { M, T: sub(P1, apply(M, g)), R: M, at: P1 };
        const off = sub(move(hand, palm), staff.P); staff = { P: add(staff.P, off), Q: add(staff.Q, off), d: staff.d };
      }
    } else {
    if (rig.body) {
      const E = apply(mul(R1, transpose(rest1)), sub(el, sh)), from = move(chest, add(sh, [-side * 0.012 * up, 0.03 * up, 0])), Q = aside(rig.body, out, from, E, add(E, apply(mul(R2, transpose(rest2)), sub(at(rig.hand.map((v, i) => (i ? v : Math.abs(v)))), el))));
      if (Q) { R1 = mul(Q, R1); R2 = mul(Q, R2); }
    }
    const upper = put('upper.' + S, R1, sh, move(chest, add(sh, [-side * 0.012 * up, 0.03 * up, 0])), rest1), fore = put('fore.' + S, R2, el, move(upper, el), rest2);
    if (S === 'R' && p.blade) {
      // blade: where the weapon points, [up, to the left, turn on itself] in degrees: 0 = to the front, 90 = up, 180 = over the head to the back.
      // The forearm turns and the wrist leans, as far as those of a person do: what they cannot do, the blade does not do.
      const g = grasp(R2, apply(mul(root, mul(rotY(p.blade[1]), rotX(-p.blade[0]))), [0, 0, 1])), roll = p.blade[2] || 0;
      const bent = rotZ(clamp(roll * 0.4, -WRIST.bend, WRIST.bend)); put('hand.' + S, mul(mul(g.hand, bent), rest2), wr, move(fore, wr), rest2);
      const M = mul(g.tool, rotZ(roll)), at1 = at(rig.hand.map((v, i) => (i ? v : Math.abs(v)))); // the blade shows its flat side: it can lie a little turned in the hand
      out[B.tool] = turnedAt(M, at1, move(out[B['hand.R']], at1)); out[B['grip.R']] = turnedAt(mul(g.tool, bent), at1, out[B.tool].at);
    } else put('hand.' + S, own(R2), wr, move(fore, wr), rest2);
    if (S === 'R' && !p.blade) out[B.tool] = out[B['hand.R']];
    if (!(S === 'R' && p.blade)) out[B['grip.' + S]] = out[B['hand.' + S]];
    }
  }
  return out;
}

/**
 * How far the weapon of a pose ends from where its blade says, in degrees: 0 = the wrist gets there. A long weapon has a place of its own, and the arms go
 * to it: there it is how much more than a person the right wrist would have to turn or lean.
 */
function missed(rig, pose) {
  const p = Object.assign({}, REST, pose); if (!p.blade) return 0;
  if (p.hold) {
    const b = posed(rig, p), R = b[B['fore.R']].R, t = b[B.tool].R, d = [t[2], t[5], t[8]], dx = dot(d, [R[0], R[3], R[6]]), dz = dot(d, [R[2], R[5], R[8]]), deg = 180 / Math.PI, lean = Math.asin(clamp(-dot(d, [R[1], R[4], R[7]]), -1, 1)) * deg;
    return Math.max(0, lean - WRIST.down - WRIST.slant, -lean - WRIST.up - WRIST.slant, (Math.abs(Math.atan2(dx, dz)) * deg - WRIST.twist) * smooth(0.2, 0.5, Math.hypot(dx, dz)));
  }
  const M = posed(rig, p)[B.tool].R, d = apply(mul(rotX(p.pitch), mul(rotY(p.blade[1]), rotX(-p.blade[0]))), [0, 0, 1]);
  return (Math.acos(clamp(dot(d, [M[2], M[5], M[8]]), -1, 1)) * 180) / Math.PI;
}

/** How much each bone moves a point of the sheet: [[bone, weight], ...]. kind: torso, robe (a torso whose cloth does not follow the legs), head, arm.L, arm.R, leg.L, leg.R. */
function weights(rig, kind, q) {
  const [x, y] = q, side = x >= 0 ? 'L' : 'R', J = rig.joints, seam = along(rig.seamUp, y), pit = rig.armpit, out = [];
  const shoulder = smooth(-0.035, 0.03, Math.abs(x) - seam);
  if (kind === 'head' || kind === 'torso' || kind === 'robe') {
    const head = smooth(J.neck[1] - 0.02, J.neck[1] + 0.02, y);
    const arm = (1 - head) * shoulder * smooth(pit - 0.02, pit + 0.05, y), rest = 1 - head - arm;
    const chest = rest * smooth(J.hips[1] - 0.01, J.hips[1] + 0.16, y), low = rest - chest;
    const leg = kind === 'robe' ? 0 : low * 0.9 * (1 - smooth(J.hip[1] - 0.1, J.hip[1] + 0.03, y)), left = smooth(-0.045, 0.045, x);
    out.push([B.head, head], [B['upper.' + side], arm], [B.chest, chest], [B.hips, low - leg], [B['thigh.L'], leg * left], [B['thigh.R'], leg * (1 - left)]);
  } else {
    const S = kind.slice(-1);
    if (kind[0] === 'a') {
      const on = Math.max(shoulder, 1 - smooth(pit - 0.04, pit + 0.03, y)), fore = 1 - smooth(J.elbow[1] - 0.03, J.elbow[1] + 0.03, y), hand = 1 - smooth(J.wrist[1] - 0.012, J.wrist[1] + 0.012, y);
      out.push([B.chest, 1 - on], [B['upper.' + S], on * (1 - fore)], [B['fore.' + S], on * (fore - fore * hand)], [B['hand.' + S], on * fore * hand]);
    } else {
      const thigh = 1 - smooth(J.hip[1] - 0.03, J.hip[1] + 0.05, y), shin = 1 - smooth(J.knee[1] - 0.035, J.knee[1] + 0.035, y), foot = 1 - smooth(J.ankle[1] - 0.012, J.ankle[1] + 0.016, y);
      out.push([B.hips, 1 - thigh], [B['thigh.' + S], thigh * (1 - shin)], [B['shin.' + S], thigh * (shin - shin * foot)], [B['foot.' + S], thigh * shin * foot]);
    }
  }
  return out.filter((w) => w[1] > 0.001);
}

/** Attach a surface to the skeleton. kind: see weights, or the name of one bone. */
function attach(rig, mesh, kind) {
  const n = mesh.pos.length / 3, bone = new Uint8Array(n * 4), weight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let w = kind in B ? [[B[kind], 1]] : weights(rig, kind, [mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]]);
    if (w.length > 4) w = w.sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = w.reduce((s, e) => s + e[1], 0);
    w.forEach((e, j) => { bone[i * 4 + j] = e[0]; weight[i * 4 + j] = e[1] / sum; });
  }
  return Object.assign(mesh, { bone, weight });
}

/** Points of a surface in a pose. */
function bend(mesh, bones, out) {
  const { pos, bone, weight } = mesh, n = pos.length / 3;
  out = out || new Float32Array(pos.length);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let X = 0, Y = 0, Z = 0;
    for (let j = 0; j < 4; j++) {
      const w = weight[i * 4 + j];
      if (!w) continue;
      const { M, T } = bones[bone[i * 4 + j]];
      X += w * (M[0] * x + M[1] * y + M[2] * z + T[0]); Y += w * (M[3] * x + M[4] * y + M[5] * z + T[1]); Z += w * (M[6] * x + M[7] * y + M[8] * z + T[2]);
    }
    out[i * 3] = X; out[i * 3 + 1] = Y; out[i * 3 + 2] = Z;
  }
  return out;
}

// ---------- drawing ----------

/** Sample buffer of a square frame. */
function buffer(size, ss) {
  const W = size * ss;
  return { size, ss, W, depth: new Float32Array(W * W).fill(-Infinity), rgb: new Float32Array(W * W * 3), id: new Int16Array(W * W).fill(-1) };
}
function wipe(buf) { buf.depth.fill(-Infinity); buf.id.fill(-1); }
/** Clean only a box of the frame: [x0, y0, x1, y1] in pixels of the sprite. */
function wipeBox(buf, b) { const { W, ss } = buf; for (let y = b[1] * ss; y < (b[3] + 1) * ss; y++) { const a = y * W + b[0] * ss, e = y * W + (b[2] + 1) * ss; buf.depth.fill(-Infinity, a, e); buf.id.fill(-1, a, e); } }

/**
 * Draw a bent surface. view: { M: camera matrix, scale: pixels per unit, x, y }. id marks the samples. bias > 0 brings it nearer (mesh.near: how much, for each point; pts.near: the same for one pose, { at, by }).
 * light(nx, ny, nz, lit) multiplies the colour; the back of the surface is darker. mesh.lit: more light for a surface that is almost in the shadow;
 * mesh.fold: what is darker than this is a drawn fold, and gets no second shadow.
 */
function raster(buf, mesh, pts, view, id, bias, light) {
  if (mesh.fine) return rasterFine(buf, mesh, pts, view, id, bias, light);
  const { rows, columns: N, closed } = mesh, color = mesh.paint[view.paint == null ? 2 : view.paint], { W, ss } = buf, M = view.M, s = view.scale * ss, n = pts.length / 3, near = pts.near || (mesh.near && { at: mesh.near, by: bias });
  const px = raster.px && raster.px.length >= n ? raster.px : (raster.px = new Float32Array(n)), py = raster.py && raster.py.length >= n ? raster.py : (raster.py = new Float32Array(n)), pz = raster.pz && raster.pz.length >= n ? raster.pz : (raster.pz = new Float32Array(n));
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    px[i] = view.x * ss + (M[0] * x + M[1] * y + M[2] * z) * s; py[i] = view.y * ss - (M[3] * x + M[4] * y + M[5] * z) * s; pz[i] = M[6] * x + M[7] * y + M[8] * z + (near ? near.at[i] * near.by : bias);
  }
  const tri = (a, b, c) => {
    if (color[a * 4 + 3] + color[b * 4 + 3] + color[c * 4 + 3] <= 0) return;
    const ax = px[a], ay = py[a], bx = px[b], by = py[b], cx = px[c], cy = py[c], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(W - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (x1 < x0 || y1 < y0) return;
    let shade = 1;
    const front = mesh.flat || area > 0;
    if (!front) shade = 0.42;
    else if (light) {
      // normal of the triangle in camera space
      const ux = (bx - ax) / s, uy = -(by - ay) / s, uz = pz[b] - pz[a], vx = (cx - ax) / s, vy = -(cy - ay) / s, vz = pz[c] - pz[a];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1, f = nz < 0 ? -1 : 1;
      shade = light((nx * f) / l, (ny * f) / l, (nz * f) / l, mesh.lit);
    }
    const inv = 1 / area;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5;
      const w1 = ((X - ax) * (cy - ay) - (Y - ay) * (cx - ax)) * inv, w2 = ((bx - ax) * (Y - ay) - (by - ay) * (X - ax)) * inv, w0 = 1 - w1 - w2;
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
      const z = w0 * pz[a] + w1 * pz[b] + w2 * pz[c], o = y * W + x;
      if (z <= buf.depth[o]) continue;
      if (w0 * color[a * 4 + 3] + w1 * color[b * 4 + 3] + w2 * color[c * 4 + 3] < 0.5) continue;
      buf.depth[o] = z; buf.id[o] = id;
      if (view.crisp) { const v = (w0 >= w1 && w0 >= w2 ? a : w1 >= w2 ? b : c) * 4, dim = front && mesh.fold && color[v] * 0.3 + color[v + 1] * 0.59 + color[v + 2] * 0.11 < mesh.fold ? 1 : shade; for (let k = 0; k < 3; k++) buf.rgb[o * 3 + k] = color[v + k] * dim; continue; } // one tone, never a mixture
      for (let k = 0; k < 3; k++) buf.rgb[o * 3 + k] = (w0 * color[a * 4 + k] + w1 * color[b * 4 + k] + w2 * color[c * 4 + k]) * shade;
    }
  };
  for (let r = 0; r < rows; r++) for (let j = 0; j < (closed ? N : N - 1); j++) {
    const a = r * N + j, b = r * N + ((j + 1) % N), c = a + N, d = b + N;
    tri(a, b, c); tri(b, d, c);
  }
}

/** The same for a surface with fine paint: the light is soft over the whole surface, and the colour comes from the picture on it. */
function rasterFine(buf, mesh, pts, view, id, bias, light) {
  const { rows, columns: N, closed, fine: F } = mesh, color = mesh.paint[view.paint == null ? 2 : view.paint], { W, ss } = buf, M = view.M, s = view.scale * ss, n = pts.length / 3, near = pts.near || (mesh.near && { at: mesh.near, by: bias });
  const keep = rasterFine.keep && rasterFine.keep[0].length >= n ? rasterFine.keep : (rasterFine.keep = [0, 1, 2, 3, 4].map(() => new Float32Array(n * 2))), [px, py, pz, deep, shade] = keep, C = F.columns, cells = closed ? N : N - 1;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    px[i] = view.x * ss + (M[0] * x + M[1] * y + M[2] * z) * s; py[i] = view.y * ss - (M[3] * x + M[4] * y + M[5] * z) * s; deep[i] = (M[6] * x + M[7] * y + M[8] * z) * s; pz[i] = deep[i] / s + (near ? near.at[i] * near.by : bias);
  }
  for (let r = 0; r <= rows; r++) for (let j = 0; j < N; j++) {
    const i = r * N + j, l = closed ? r * N + ((j + N - 1) % N) : j ? i - 1 : i, e = closed ? r * N + ((j + 1) % N) : j < N - 1 ? i + 1 : i, t = r ? i - N : i, d = r < rows ? i + N : i;
    const ux = px[e] - px[l], uy = py[l] - py[e], uz = deep[e] - deep[l], vx = px[d] - px[t], vy = py[t] - py[d], vz = deep[d] - deep[t];
    let x = uz * vy - uy * vz, y = ux * vz - uz * vx, z = uy * vx - ux * vy; const m = Math.hypot(x, y, z) || 1, f = mesh.flat && z < 0 ? -1 / m : 1 / m;
    shade[i] = light(x * f, y * f, Math.max(0, z * f), mesh.lit);
  }
  // which cells have any paint
  const any = color.any || (color.any = (() => { const out = new Uint8Array(rows * cells); for (let r = 0; r < rows; r++) for (let j = 0; j < cells; j++) { let on = 0; for (let y = 0; y <= F.down && !on; y++) for (let x = 0; x <= F.across && !on; x++) on = color[((r * F.down + y) * C + ((j * F.across + x) % C)) * 4 + 3] >> 7; out[r * cells + j] = on; } return out; })());
  const tri = (a, b, c, gx, gy, second) => {
    const ax = px[a], ay = py[a], bx = px[b], by = py[b], cx = px[c], cy = py[c], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(W - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (x1 < x0 || y1 < y0) return;
    const front = mesh.flat || area > 0, inv = 1 / area, sa = front ? shade[a] : 0.42, sb = front ? shade[b] : 0.42, sc = front ? shade[c] : 0.42, za = pz[a], zb = pz[b], zc = pz[c], d1 = (cy - ay) * inv, d2 = -(by - ay) * inv;
    for (let y = y0; y <= y1; y++) {
      const X = x0 + 0.5 - ax, Y = y + 0.5 - ay; let w1 = (X * (cy - ay) - Y * (cx - ax)) * inv, w2 = ((bx - ax) * Y - (by - ay) * X) * inv;
      for (let x = x0; x <= x1; x++, w1 += d1, w2 += d2) {
        const w0 = 1 - w1 - w2;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const z = w0 * za + w1 * zb + w2 * zc, o = y * W + x;
        if (z <= buf.depth[o]) continue;
        const u = gx + (second ? w0 + w1 : w1) * F.across, v = gy + (second ? w1 + w2 : w2) * F.down, u0 = u < 0 ? 0 : u | 0, v0 = v < 0 ? 0 : Math.min(v | 0, F.rows - 1), fu = u < 0 ? 0 : u - u0, fv = Math.min(1, Math.max(0, v - v0)), left = (v0 * C + (u0 >= C ? (closed ? u0 - C : C - 1) : u0)) * 4, right = (v0 * C + (u0 + 1 >= C ? (closed ? u0 + 1 - C : C - 1) : u0 + 1)) * 4, down = C * 4;
        const a0 = (1 - fu) * (1 - fv) * color[left + 3], a1 = fu * (1 - fv) * color[right + 3], a2 = (1 - fu) * fv * color[left + down + 3], a3 = fu * fv * color[right + down + 3], A = a0 + a1 + a2 + a3;
        if (A < 127.5) continue;
        const k = (w0 * sa + w1 * sb + w2 * sc) / A, q = o * 3;
        buf.depth[o] = z; buf.id[o] = id;
        buf.rgb[q] = (a0 * color[left] + a1 * color[right] + a2 * color[left + down] + a3 * color[right + down]) * k;
        buf.rgb[q + 1] = (a0 * color[left + 1] + a1 * color[right + 1] + a2 * color[left + down + 1] + a3 * color[right + down + 1]) * k;
        buf.rgb[q + 2] = (a0 * color[left + 2] + a1 * color[right + 2] + a2 * color[left + down + 2] + a3 * color[right + down + 2]) * k;
      }
    }
  };
  for (let r = 0; r < rows; r++) for (let j = 0; j < cells; j++) {
    if (!any[r * cells + j]) continue;
    const a = r * N + j, b = r * N + ((j + 1) % N), c = a + N, d = b + N, gx = j * F.across, gy = r * F.down;
    tri(a, b, c, gx, gy, false); tri(b, d, c, gx, gy, true);
  }
}

// ---------- sprites ----------

/** The paint that suits a direction: 0 front and back views, 1 side views, 2 both, 3 to 6 the diagonal views, if the surface has them. */
function paintFor(mesh, yaw) {
  const a = ((yaw % 360) + 360) % 360, off = (to) => Math.abs(((a - to + 540) % 360) - 180);
  if (mesh.paint.length > 3) for (let i = 0; i < 4; i++) if (off(45 + i * 90) <= 26) return 3 + i;
  if (Math.min(off(0), off(180)) <= 24) return 0;
  return Math.min(off(90), off(270)) <= 24 ? 1 : 2;
}

const LIGHT = [-0.35, 0.8, 0.5];
const light = (nx, ny, nz, lit) => 0.9 + (lit || 0) + 0.17 * (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
/** The same light in two steps: lit or in the shadow. */
const steps = (nx, ny, nz, lit) => (light(nx, ny, nz, lit) < 0.875 ? 0.74 : 1);

/** The direction of a figure that turns to the side of the picture (pose.turn). */
const turned = (yaw, pose) => (pose.turn ? yaw + (((((((yaw % 360) + 360) % 360 < 180 ? 90 : 270) - yaw + 540) % 360) - 180) * pose.turn) : yaw);

const NONE = new Float32Array(0);
/**
 * Where a figure is in the frame: the bones, the points of the parts, and the camera with the feet on the ground.
 * point(bone, q) says in which pixel (and at which depth) a point of the sheet appears: hands, tip of a blade, feet. seen(p): the same for a point of the pose.
 * o.bent: a Map that remembers the bent parts of this pose, for pictures that share them. o.low: height of the lowest point, when it is known.
 * o.bones: only the bones are wanted. A part with when(pose) is only there in some poses: a hand that is open or closed.
 */
function place(parts, o) {
  const { rig, size, pose } = o, bones = posed(rig, pose), planted = !!(pose.footL || pose.footR), memo = o.bent;
  const yaw = turned(o.yaw, pose);
  let low = Infinity;
  const M = camera(yaw, o.pitch), c = Math.cos((o.pitch * Math.PI) / 180), shape = (p) => (p.when && !p.when(pose) ? NONE : p.pts ? p.pts(bones, pose, M) : bend(p.mesh, bones));
  const pts = o.bones && (planted || o.low != null) ? [] : parts.map((p) => { if (!memo) return shape(p); let v = memo.get(p); if (!v) memo.set(p, (v = shape(p))); return v; });
  if (o.low == null && !planted) parts.forEach((p, i) => { if (!p.hangs) for (let k = 1; k < pts[i].length; k += 3) if (pts[i][k] < low) low = pts[i][k]; });
  if (o.low != null) low = o.low; else if (planted) low = 0;
  const view = { M, scale: o.height, x: o.x == null ? size / 2 : o.x, y: o.ground + (low - (pose.y || 0)) * o.height * c };
  // pose.z: the figure goes forward (+) or backward (-) from its place
  if (pose.z) { view.x += M[2] * pose.z * o.height; view.y -= M[5] * pose.z * o.height; }
  const seen = (p) => { const e = apply(M, p); return [view.x + e[0] * view.scale, view.y - e[1] * view.scale, e[2]]; }, point = (bone, q) => { const b = bones[B[bone]]; return seen(add(apply(b.M, q), b.T)); };
  return { bones, pts, yaw, view, point, seen, low };
}

/** Copy of a box of the sample buffer, and back. */
function snapshot(buf, b) {
  const { W, ss } = buf, x = b[0] * ss, y = b[1] * ss, w = (b[2] + 1) * ss - x, h = (b[3] + 1) * ss - y, out = { x, y, w, h, depth: new Float32Array(w * h), rgb: new Float32Array(w * h * 3), id: new Int16Array(w * h) };
  for (let j = 0; j < h; j++) { const a = (y + j) * W + x; out.depth.set(buf.depth.subarray(a, a + w), j * w); out.id.set(buf.id.subarray(a, a + w), j * w); out.rgb.set(buf.rgb.subarray(a * 3, (a + w) * 3), j * w * 3); }
  return out;
}
function paste(buf, c) {
  for (let j = 0; j < c.h; j++) { const a = (c.y + j) * buf.W + c.x; buf.depth.set(c.depth.subarray(j * c.w, (j + 1) * c.w), a); buf.id.set(c.id.subarray(j * c.w, (j + 1) * c.w), a); buf.rgb.set(c.rgb.subarray(j * c.w * 3, (j + 1) * c.w * 3), a * 3); }
}

/** Box of the sprite that the points can touch, in pixels: [x0, y0, x1, y1]. */
function boxOf(placed, size) {
  const { pts, view } = placed, M = view.M;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) for (let k = 0; k < p.length; k += 3) { const x = M[0] * p[k] + M[1] * p[k + 1] + M[2] * p[k + 2], y = M[3] * p[k] + M[4] * p[k + 1] + M[5] * p[k + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const fit = (v) => clamp(Math.round(v), 0, size - 1);
  const box = [fit(view.x + x0 * view.scale - 2), fit(view.y - y1 * view.scale - 2), fit(view.x + x1 * view.scale + 2), fit(view.y - y0 * view.scale + 2)];
  box.cut = view.x + x0 * view.scale < 1 || view.y - y1 * view.scale < 1 || view.x + x1 * view.scale > size - 2 || view.y - y0 * view.scale > size - 2; // something is outside
  return box;
}

/**
 * One sprite. parts: [{ mesh, group, pts(bones, pose)? }]. o: { rig, pose, yaw, pitch, height, size, x, ground }.
 * Returns { rgb, group, owner, depth, box, size }: colour, group and part of every pixel (-1 = nothing), and the box that has something.
 * o.under: { parts: how many of the first parts many pictures share, saved } - these are drawn once and copied afterwards; then only the box of
 * the other parts is finished.
 * A part with stamp(bones, view) -> { x, y, width, height, data, depth(i, j) } is a finished picture: its pixels are copied as they are where
 * nothing passes in front of it (fr.exact marks them).
 * o.soft: the figure keeps its samples until finish(), which mixes them: clean edges for large pictures. Its stamps are made of samples too.
 */
function frame(parts, o) {
  const { rig, size, tones: P, soft } = o, ss = o.ss || 3, list = [], pose = o.pose, placed = place(parts, o), { bones, pts, yaw, view, point } = placed, buf = frame.buf && frame.buf.W === size * ss && frame.buf.ss === ss ? frame.buf : (frame.buf = buffer(size, ss)), U = o.under, first = U ? U.parts : 0, all = boxOf(placed, size), box = U ? boxOf({ pts: pts.slice(first), view }, size) : all;
  if (buf.used) wipeBox(buf, buf.used);
  buf.used = all; buf.turn = (buf.turn || 0) + 1;
  const near = soft ? { M: view.M, scale: view.scale * ss, x: view.x * ss, y: view.y * ss } : view;
  const stamps = parts.map((p) => (p.stamp ? p.stamp(bones, near, yaw, pose, soft ? ss : 1) : null)), draw = (p, i) => {
    if (stamps[i] || !pts[i].length) return;
    // the part may be turned from the rest of the figure: the paint follows what the camera sees of it
    const R = bones[B[p.bone || 'hips']].M, own = (Math.atan2(R[2], R[8]) * 180) / Math.PI;
    raster(buf, p.mesh, pts[i], Object.assign({ paint: Math.abs(pose.pitch || 0) > 25 ? 2 : paintFor(p.mesh, yaw + own), crisp: !!P }, view), i, typeof p.bias === 'function' ? p.bias(yaw + own) : p.bias || 0, P ? steps : light);
  };
  if (U && U.saved) paste(buf, U.saved); else { for (let i = 0; i < first; i++) draw(parts[i], i); if (U) U.saved = snapshot(buf, boxOf({ pts: pts.slice(0, first), view }, size)); }
  for (let i = first; i < parts.length; i++) draw(parts[i], i);
  if (soft) {
    const wide = (b) => { b[0] = Math.max(0, b[0] - 2); b[1] = Math.max(0, b[1] - 2); b[2] = Math.min(size - 1, b[2] + 2); b[3] = Math.min(size - 1, b[3] + 2); }, W = buf.W; // room for the line
    stamps.forEach((S, id) => {
      if (!S) return;
      for (const b of !U || id >= first ? [box, all] : [all]) { b[0] = clamp(Math.min(b[0], Math.floor(S.x / ss)), 0, size - 1); b[1] = clamp(Math.min(b[1], Math.floor(S.y / ss)), 0, size - 1); b[2] = clamp(Math.max(b[2], Math.ceil((S.x + S.width) / ss)), 0, size - 1); b[3] = clamp(Math.max(b[3], Math.ceil((S.y + S.height) / ss)), 0, size - 1); }
      for (let j = 0; j < S.height; j++) for (let i = 0; i < S.width; i++) {
        const e = (j * S.width + i) * 4, X = S.x + i, Y = S.y + j, q = Y * W + X;
        if (S.data[e + 3] < 128 || X < 0 || Y < 0 || X >= W || Y >= W) continue;
        const z = S.depth(i, j), was = buf.id[q];
        if (was >= 0 && parts[was].group !== parts[id].group && buf.depth[q] > z) continue;
        buf.rgb[q * 3] = S.data[e]; buf.rgb[q * 3 + 1] = S.data[e + 1]; buf.rgb[q * 3 + 2] = S.data[e + 2]; buf.id[q] = id; buf.depth[q] = z;
      }
    });
    wide(box); wide(all);
  }
  const n = size * size, rgb = new Float32Array(soft ? 0 : n * 3), group = new Int16Array(n).fill(-1), owner = new Int16Array(n).fill(-1), depth = new Float32Array(n), W = buf.W, count = new Uint16Array(64);
  for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) {
    let all = 0, best = -1;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) if (buf.id[(y * ss + j) * W + x * ss + i] >= 0) all++;
    if (all * 2 < ss * ss) continue;
    count.fill(0);
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const id = buf.id[(y * ss + j) * W + x * ss + i]; if (id >= 0) { const g = parts[id].group; if (++count[g] > (best < 0 ? 0 : count[best])) best = g; } }
    const q = y * size + x;
    let R = 0, G = 0, L = 0, z = 0, m = 0, front = -Infinity;
    if (soft) { for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const k = (y * ss + j) * W + x * ss + i, id = buf.id[k]; if (id < 0 || parts[id].group !== best) continue; m++; z += buf.depth[k]; if (buf.depth[k] > front) { front = buf.depth[k]; owner[q] = id; } } group[q] = best; depth[q] = z / m; continue; }
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const k = (y * ss + j) * W + x * ss + i, id = buf.id[k]; if (id < 0 || parts[id].group !== best) continue; m++; if (buf.depth[k] > front) { front = buf.depth[k]; owner[q] = id; } R += buf.rgb[k * 3]; G += buf.rgb[k * 3 + 1]; L += buf.rgb[k * 3 + 2]; z += buf.depth[k]; }
    if (P) { m = 0; for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const k = (y * ss + j) * W + x * ss + i, id = buf.id[k]; if (id >= 0 && parts[id].group === best) list[m++] = P.of(buf.rgb[k * 3], buf.rgb[k * 3 + 1], buf.rgb[k * 3 + 2]); } const c = P.colors[P.vote(list, m)]; R = c[0] * m; G = c[1] * m; L = c[2] * m; }
    rgb[q * 3] = R / m; rgb[q * 3 + 1] = G / m; rgb[q * 3 + 2] = L / m; group[q] = best; depth[q] = z / m;
  }
  if (soft) return { cut: box.cut, group, owner, depth, exact: null, box, size, bones, point, soft: buf, turn: buf.turn, parts };
  let exact = null;
  parts.forEach((p, id) => {
    const S = stamps[id];
    if (!S) return;
    if (!U || id >= first) { box[0] = clamp(Math.min(box[0], S.x - 2), 0, size - 1); box[1] = clamp(Math.min(box[1], S.y - 2), 0, size - 1); box[2] = clamp(Math.max(box[2], S.x + S.width + 1), 0, size - 1); box[3] = clamp(Math.max(box[3], S.y + S.height + 1), 0, size - 1); }
    exact = exact || new Uint8Array(n);
    for (let j = 0; j < S.height; j++) for (let i = 0; i < S.width; i++) {
      const e = (j * S.width + i) * 4, X = S.x + i, Y = S.y + j, q = Y * size + X;
      if (!S.data[e + 3] || X < 0 || Y < 0 || X >= size || Y >= size) continue;
      const z = S.depth(i, j);
      if (group[q] >= 0 && group[q] !== p.group && depth[q] > z) continue;
      rgb[q * 3] = S.data[e]; rgb[q * 3 + 1] = S.data[e + 1]; rgb[q * 3 + 2] = S.data[e + 2]; group[q] = p.group; owner[q] = id; depth[q] = z; exact[q] = 1;
    }
  });
  // one or two pixels alone in the air are not a part of the drawing
  const beside = (q) => { let m = 0, last = -1; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = q + j * size + i, x = (q % size) + i; if ((i || j) && x >= 0 && x < size && k >= 0 && k < n && group[k] >= 0) { m++; last = k; } } return [m, last]; };
  for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) { const q = y * size + x; if (group[q] < 0) continue; const [m, other] = beside(q); if (!m || (m === 1 && beside(other)[0] === 1)) { group[q] = owner[q] = -1; if (m) group[other] = owner[other] = -1; } }
  return { cut: box.cut, rgb, group, owner, depth, exact, box, size, bones, point };
}

/** Places around a sample, up to the distance r. */
const around1 = (r, W) => { const key = r + ':' + W, known = around1.known || (around1.known = {}); if (known[key]) return known[key]; const out = [], R = Math.ceil(r); for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= r * r + 0.01) out.push(y * W + x); return (known[key] = out); };

/**
 * Finish of a large sprite: every pixel is the mean of its samples, so the edges, the line around the figure and the dark edges between its parts are clean.
 * Two parts of nearly the same colour have a stronger edge, or a hand before the trousers would not be seen; skin: [head, trunk], the groups where it goes on without one.
 * own: for a layer, what each part is: 1 = the layer, 2 = drawn after it, 3 = drawn after it but before its second picture, 0 = the rest. What is
 * drawn later hides its own share of a pixel, so the layer fills that share and no gap shows between two pieces. Then the picture has `over`, the
 * opacity for the second picture, and `z`, the depth of the layer.
 */
function soften(fr, o) {
  const opt = Object.assign({ sharp: 0.55, line: [22, 17, 20], gap: 0.035, inner: 0.5, width: 1, own: null, skin: [] }, o), { soft: buf, size, box, parts, depth } = fr, { W, ss, id, rgb } = buf, own = opt.own, n = size * size, out = new Uint8ClampedArray(n * 4), all = ss * ss;
  if (buf.turn !== fr.turn) throw new Error('This picture was finished too late: another one took its place');
  const mark = buf.mark || (buf.mark = new Uint8Array(W * W)), group = Int16Array.from(parts, (p) => p.group), line = around1(opt.width * ss, W), dark = around1(Math.max(1, opt.width * ss * 0.5), W), SIDE = [-1, 1, -W, W];
  const x0 = box[0] * ss, x1 = (box[2] + 1) * ss - 1, y0 = box[1] * ss, y1 = (box[3] + 1) * ss - 1, M = Math.ceil(opt.width * ss) + 1;
  for (let y = y0; y <= y1; y++) mark.fill(0, y * W + x0, y * W + x1 + 1);
  for (let y = Math.max(M, y0); y <= Math.min(W - 1 - M, y1); y++) for (let k = y * W + Math.max(M, x0), end = y * W + Math.min(W - 1 - M, x1); k <= end; k++) {
    const a = id[k]; if (a < 0 || (own && own[a] !== 1)) continue;
    for (let e = 0; e < 4; e++) {
      const p = k + SIDE[e], b = id[p];
      if (b < 0) { if (opt.line) for (const d of line) if (id[k + d] < 0) mark[k + d] = 1; break; }
      if (group[b] !== group[a] && buf.depth[p] - buf.depth[k] > opt.gap) {
        const z = buf.depth[p] - opt.gap, far = Math.abs(rgb[p * 3] - rgb[k * 3]) + Math.abs(rgb[p * 3 + 1] - rgb[k * 3 + 1]) + Math.abs(rgb[p * 3 + 2] - rgb[k * 3 + 2]), same = far < 75;
        if (same && group[b] === opt.skin[0] && group[a] === opt.skin[1]) continue;
        for (const d of same ? line : dark) { const q = k + d; if (id[q] >= 0 && group[id[q]] === group[a] && buf.depth[q] < z && mark[q] !== 3) mark[q] = same ? 3 : 2; }
      }
    }
  }
  const base = new Float32Array(n * 4), rest = new Uint8Array(n * 3), zs = own ? new Float32Array(n).fill(-Infinity) : null, light = new Float32Array(n);
  for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) {
    const q = y * size + x; let R = 0, G = 0, B = 0, m = 0, l = 0, later = 0, over = 0, shade = 0, z = 0;
    for (let j = 0; j < ss; j++) for (let i = 0, k = (y * ss + j) * W + x * ss; i < ss; i++, k++) {
      const a = id[k]; if (a < 0) { if (mark[k] === 1) l++; continue; }
      const what = own ? own[a] : 1; if (what !== 1) { if (what) later++; if (what === 2) over++; continue; }
      m++; R += rgb[k * 3]; G += rgb[k * 3 + 1]; B += rgb[k * 3 + 2]; shade += mark[k] === 3 ? opt.inner * 0.8 : mark[k] === 2 ? opt.inner : 1; z += buf.depth[k];
    }
    if (m) { base[q * 4] = R / m; base[q * 4 + 1] = G / m; base[q * 4 + 2] = B / m; base[q * 4 + 3] = m; light[q] = shade / m; if (zs) zs[q] = z / m; }
    rest[q * 3] = l; rest[q * 3 + 1] = later; rest[q * 3 + 2] = over;
  }
  const over = own ? new Uint8ClampedArray(n) : null, L = opt.line || [0, 0, 0], NEXT = [-1, 1, -size, size];
  for (let y = Math.max(1, box[1]); y <= Math.min(size - 2, box[3]); y++) for (let x = Math.max(1, box[0]); x <= Math.min(size - 2, box[2]); x++) {
    const q = y * size + x, m = base[q * 4 + 3], l = rest[q * 3]; if (!m && !l) continue;
    let c = 0, R = 0, G = 0, B = 0;
    if (m === all && opt.sharp) for (const d of NEXT) { const p = q + d; if (base[p * 4 + 3] === all && Math.abs(depth[p] - depth[q]) <= opt.gap) { c++; R += base[p * 4]; G += base[p * 4 + 1]; B += base[p * 4 + 2]; } }
    const k = c ? opt.sharp * (c / 4) : 0, f = (i, sum) => ((base[q * 4 + i] + (c ? (base[q * 4 + i] - sum / c) * k : 0)) * light[q] * m + L[i] * l) / (m + l);
    out[q * 4] = f(0, R); out[q * 4 + 1] = f(1, G); out[q * 4 + 2] = f(2, B); out[q * 4 + 3] = (255 * (m + l + rest[q * 3 + 1])) / all;
    if (over) { over[q] = (255 * (m + l + rest[q * 3 + 2])) / all; if (!m) for (const d of NEXT) zs[q] = Math.max(zs[q], base[(q + d) * 4 + 3] ? zs[q + d] : -Infinity); }
  }
  return { width: size, height: size, data: out, box, over, z: zs };
}

/** Finish of a sprite: sharper paint, a dark edge where a part passes in front of another, and the line around the figure. */
function finish(fr, o) {
  if (fr.soft) return soften(fr, o);
  const { rgb, group, depth, size } = fr, opt = Object.assign({ sharp: 0.7, line: [22, 17, 20], gap: 0.035, inner: 0.5, seams: false }, o), out = new Uint8ClampedArray(size * size * 4);
  const SIDE = [[-1, 0], [1, 0], [0, -1], [0, 1]], full = fr.box || [0, 0, size - 1, size - 1];
  for (let y = full[1]; y <= full[3]; y++) for (let x = full[0]; x <= full[2]; x++) {
    const q = y * size + x;
    if (group[q] < 0) {
      if (opt.line && SIDE.some(([i, j]) => x + i >= 0 && x + i < size && y + j >= 0 && y + j < size && group[q + j * size + i] >= 0)) out.set([...opt.line, 255], q * 4);
      continue;
    }
    let n = 0, R = 0, G = 0, L = 0, shade = 1, seam = false;
    for (const [i, j] of SIDE) {
      const X = x + i, Y = y + j, p = q + j * size + i;
      if (X < 0 || Y < 0 || X >= size || Y >= size || group[p] < 0) continue;
      if (group[p] !== group[q] && depth[p] - depth[q] > opt.gap) { shade = opt.inner; seam = true; }
      if (Math.abs(depth[p] - depth[q]) > opt.gap) continue;
      n++; R += rgb[p * 3]; G += rgb[p * 3 + 1]; L += rgb[p * 3 + 2];
    }
    if (seam && opt.seams && opt.line) { out.set([...opt.line, 255], q * 4); continue; }
    const k = n && !(fr.exact && fr.exact[q]) ? opt.sharp : 0, f = (i, sum) => (rgb[q * 3 + i] + (n ? (rgb[q * 3 + i] - sum / n) * k : 0)) * shade;
    out[q * 4] = f(0, R); out[q * 4 + 1] = f(1, G); out[q * 4 + 2] = f(2, L); out[q * 4 + 3] = 255;
  }
  return { width: size, height: size, data: out, box: full };
}

/** The n colours that describe a list of sprites best (k-means, always the same result). */
function palette(images, n, gap) {
  const box = new Map();
  for (const im of images) { const d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3), e = box.get(k); if (e) { e[0] += d[i]; e[1] += d[i + 1]; e[2] += d[i + 2]; e[3]++; } else box.set(k, [d[i], d[i + 1], d[i + 2], 1]); } }
  const pts = [...box.values()].map((e) => [e[0] / e[3], e[1] / e[3], e[2] / e[3], Math.sqrt(e[3])]).sort((a, b) => b[3] - a[3] || a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const dist = (a, b) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;
  /** Tones nearer than the gap become one: a shaded material keeps a few clear steps. Another hue is another material, so it counts for more than light. */
  const apart = (a, b) => { const l = luma(a) - luma(b); return 9 * l * l + 22 * ((a[0] - b[0] - l) ** 2 + (a[1] - b[1] - l) ** 2 + (a[2] - b[2] - l) ** 2); }, join = (list) => {
    for (;;) {
      let a = -1, b = -1, d = gap * gap;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const e = apart(list[i], list[j]); if (e < d) { d = e; a = i; b = j; } }
      if (a < 0) return list;
      const p = list[a], q = list[b], w = p[3] + q[3]; list[a] = [0, 1, 2].map((e) => (p[e] * p[3] + q[e] * q[3]) / w).concat(w); list.splice(b, 1);
    }
  };
  if (pts.length <= n) return (gap ? join(pts) : pts).map((p) => p.slice(0, 3).map(gap ? Math.round : Number));
  const near = pts.map(() => Infinity), mid = [pts[0].slice(0, 3)]; let weight = null;
  while (mid.length < n) { const last = mid[mid.length - 1]; let best = 0, at = 0; pts.forEach((p, i) => { near[i] = Math.min(near[i], dist(p, last)); const w = near[i] * p[3]; if (w > best) { best = w; at = i; } }); mid.push(pts[at].slice(0, 3)); }
  for (let t = 0; t < 12; t++) {
    const sum = mid.map(() => [0, 0, 0, 0]);
    for (const p of pts) { let b = 0, bd = Infinity; for (let i = 0; i < n; i++) { const e = dist(p, mid[i]); if (e < bd) { bd = e; b = i; } } const q = sum[b]; q[0] += p[0] * p[3]; q[1] += p[1] * p[3]; q[2] += p[2] * p[3]; q[3] += p[3]; }
    sum.forEach((q, i) => { if (q[3]) mid[i] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; });
    weight = sum;
  }
  return (gap ? join(mid.map((c, i) => c.concat(Math.max(1e-6, weight[i][3])))).map((c) => c.slice(0, 3)) : mid).map((c) => c.map(Math.round));
}

/** Single pixels of another tone inside a part, which look like dirt, take the tone around them. The face stays as it is. */
function tidy(img, fr) {
  const d = img.data, W = img.width, b = img.box, old = d.slice(), key = (q) => (old[q * 4] << 16) | (old[q * 4 + 1] << 8) | old[q * 4 + 2];
  for (let y = Math.max(1, b[1]); y <= Math.min(img.height - 2, b[3]); y++) for (let x = Math.max(1, b[0]); x <= Math.min(W - 2, b[2]); x++) {
    const q = y * W + x;
    if (!old[q * 4 + 3] || fr.group[q] < 0 || (fr.exact && fr.exact[q])) continue;
    const near = [q - 1, q + 1, q - W, q + W].filter((p) => old[p * 4 + 3] && fr.group[p] === fr.group[q]), mine = key(q), all = near.map(key);
    if (near.length < 3 || all.includes(mine)) continue;
    const p = near.find((_, i) => all.indexOf(all[i]) !== i); // a tone that two neighbours share
    if (p !== undefined) for (let e = 0; e < 3; e++) d[q * 4 + e] = old[p * 4 + e];
  }
  return img;
}

/** Paint a sprite with the colours of a palette only. */
function limit(img, colors) {
  const d = img.data, W = img.width, b = img.box || [0, 0, W - 1, img.height - 1], known = limit.known && limit.known.colors === colors ? limit.known : (limit.known = { colors, map: new Map() });
  for (let y = b[1]; y <= b[3]; y++) for (let i = (y * W + b[0]) * 4, end = (y * W + b[2] + 1) * 4; i < end; i += 4) {
    if (!d[i + 3]) continue;
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    let c = known.map.get(key);
    if (!c) { let bd = Infinity; for (const q of colors) { const e = 2 * (q[0] - d[i]) ** 2 + 4 * (q[1] - d[i + 1]) ** 2 + 3 * (q[2] - d[i + 2]) ** 2; if (e < bd) { bd = e; c = q; } } known.map.set(key, c); }
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
  }
  return img;
}

/** Pose at the time t (0 to 1) between key poses: keys = [[time, pose], ...]. A loop goes back to the first key at time 1. */
function poseAt(keys, t, loop, rest) {
  const m = keys.length, full = keys.map(([at, p]) => [at, Object.assign({}, rest, p)]);
  const key = (i) => (loop ? [full[((i % m) + m) % m][0] + Math.floor(i / m), full[((i % m) + m) % m][1]] : full[clamp(i, 0, m - 1)]);
  let i = 0;
  while (i < (loop ? m - 1 : m - 2) && key(i + 1)[0] <= t) i++;
  const k = [key(i - 1), key(i), key(i + 1), key(i + 2)], h = k[2][0] - k[1][0] || 1, h0 = k[1][0] - k[0][0], h1 = k[3][0] - k[2][0], u = clamp((t - k[1][0]) / h, 0, 1), pose = {};
  // speed at a key: none where the movement turns back, and never so fast that the curve goes past a key
  const speed = (a, b, ha, hb) => (ha <= 0 || hb <= 0 || a * b <= 0 ? 0 : (3 * (ha + hb)) / ((2 * hb + ha) / a + (hb + 2 * ha) / b));
  const mix = (a, b, c, d) => {
    if (b == null || c == null) return u < 1 ? b : c;
    const s1 = (c - b) / h, m0 = speed(h0 > 0 ? (b - a) / h0 : 0, s1, h0, h) * h, m1 = speed(s1, h1 > 0 ? (d - c) / h1 : 0, h, h1) * h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * b + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * c + (u3 - u2) * m1;
  };
  for (const j of Object.keys(k[1][1])) { const v = k.map((e) => e[1][j]); pose[j] = Array.isArray(v[1]) && Array.isArray(v[2]) ? v[1].map((_, c) => mix(...v.map((e) => (e || v[1])[c]))) : Array.isArray(v[1]) || v[1] == null ? v[1] : mix(...v); }
  return pose;
}
/** The n poses of an animation. */
function tween(keys, n, loop, rest) { return Array.from({ length: n }, (_, f) => poseAt(keys, loop ? f / n : n > 1 ? f / (n - 1) : 0, loop, rest)); }

return { wayOut, level, cutout, tones, vivid, posterize, tidy, unline, sample, runs, along, shrink, miniature, cut, swing, B, tube, plate, solid, attach, bend, posed, girth, toward, buffer, wipe, boxOf, raster, project, place, turned, frame, finish, palette, limit, poseAt, tween, paintFor, camera, WRIST, missed, BONES, REST, clamp, lerp, smooth, sub, transpose, Canvas, mul, apply, add, rotX, rotY, rotZ, euler };
});
