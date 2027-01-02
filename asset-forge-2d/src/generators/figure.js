// Asset Forge 2D - animated sprites from a drawn character. Input: a turnaround sheet (front, left profile, back, right profile)
// on flat green, and one more sheet for each set of equipment, drawn over the same pose. The sheets are read and checked by the
// program; a sheet that cannot work is refused with the sentence to ask for. Output: sprite sheets of every movement and
// direction, effects that follow the blade and the feet, exchangeable layers, and a manifest for the game.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./turnaround'), require('./sheetread'), require('./motions'), require('./effects'), require('./figureprompts'), require('./hand'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.figure = factory(root.AF2D.turnaround, root.AF2D.sheetread, root.AF2D.motions, root.AF2D.effects, root.AF2D.figureprompts, root.AF2D.hand); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (T, reader, motions, fx, prompts, hands) {
'use strict';
const { clamp, lerp, smooth, along, Canvas } = T;
const SLOTS = ['head', 'chest', 'gloves', 'legs', 'boots'], ITEM_KINDS = ['weapon', 'shield', 'hip', 'cape', 'hair'];
const GROUP = { torso: 0, head: 1, 'arm.L': 2, 'arm.R': 3, 'leg.L': 4, 'leg.R': 5, weapon: 6, hip: 7, cape: 8, hair: 9, shield: 10 };
const BONE = { torso: 'chest', head: 'head', 'arm.L': 'upper.L', 'arm.R': 'upper.R', 'leg.L': 'thigh.L', 'leg.R': 'thigh.R' };
/** Camera height in degrees: 0 looks from the side (platform, idle), 90 from the top. */
const VIEWS = { side: 4, rpg: 26, isometric: 35 };
const YAW = { s: 0, se: 45, e: 90, ne: 135, n: 180, nw: 225, w: 270, sw: 315 };
const DIRECTIONS = { 1: ['s'], 2: ['e', 'w'], 4: ['s', 'e', 'n', 'w'], 8: ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw'] };
/**
 * How the sprites are painted. painted: small copy of a painting, with soft light. pixel: flat tones with hard edges, shadow in one step and dark
 * lines between the parts, like pixel art drawn by hand. vivid: more contrast and saturation; tones: colours for each sheet.
 */
const LOOKS = { painted: { soft: true }, pixel: { flat: true, tones: 44, vivid: 0.3, style: { line: [18, 12, 22], sharp: 0, seams: true, gap: 0.05 } } };
const median = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1], own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const pick = (table, key, what) => { if (!own(table, key)) throw new Error('Unknown ' + what + ': ' + key + ' (have ' + Object.keys(table).join(', ') + ')'); return table[key]; };
const copy = (img) => ({ width: img.width, height: img.height, data: Uint8ClampedArray.from(img.data) });
const odd = (v) => Math.max(3, Math.round(v) | 1);

/**
 * Can this picture be used? { ok, problems: [{ level: error, warning or note, code, text, fix }] }. fix is the sentence to add to the request.
 * opts: { kind: 'turnaround', 'diagonal' or 'items', views: order of the turnaround, count: how many items }
 */
function check(image, opts) {
  const o = Object.assign({ kind: 'turnaround' }, opts), r = pick({ turnaround: () => reader.read(image, o.views ? { views: o.views } : {}), diagonal: () => reader.readLoose(image, 'diagonal'), items: () => reader.readLoose(image, 'items', o.count) }, o.kind, 'kind of sheet')();
  return { ok: r.ok, problems: r.problems };
}
function need(r, name) {
  if (r.ok) return r;
  const list = r.problems.filter((p) => p.level === 'error');
  const e = new Error('The ' + name + ' cannot be used:\n' + list.map((p) => '- ' + p.text + ' ' + p.fix).join('\n'));
  e.problems = r.problems;
  throw e;
}

// ---------- a sheet that was read ----------

/** Row where the equipment of a limb changes (sleeve to glove, trousers to boot): the strongest change of colour and width. */
function border(r, full, part, lo, hi) {
  const c = r.front, rows = [], step = 2, cb = r.back, wide = (v) => r.V[v].x1;
  for (let y = Math.round(r.by(hi) - r.U * 0.03); y <= r.by(lo) + r.U * 0.03; y += step) {
    const s = part === 'arm' ? along(r.cut, y) : 0, sum = [0, 0, 0, 0, 0];
    for (const [v, m] of [['front', c], ['back', cb]]) for (const [a, b] of [[r.V[v].x0, m - s], [m + s, wide(v)]]) for (const run of T.runs(full, y, Math.round(a), Math.round(b))) {
      for (let x = run[0]; x <= run[1]; x += 2) { const i = (y * full.width + x) * 4; sum[0] += full.data[i]; sum[1] += full.data[i + 1]; sum[2] += full.data[i + 2]; sum[3]++; }
      sum[4] += run[1] - run[0];
    }
    rows.push([y, sum[0] / (sum[3] || 1), sum[1] / (sum[3] || 1), sum[2] / (sum[3] || 1), sum[4] / r.U * 260]);
  }
  const n = Math.max(3, Math.round((r.U * 0.022) / step)), gap = Math.max(1, Math.round((r.U * 0.004) / step)), avg = (a, b, e) => { let t = 0; for (let i = a; i < b; i++) t += rows[i][e]; return t / (b - a); };
  let best = null, power = 0;
  for (let i = n + gap; i < rows.length - n - gap; i++) {
    const t = (r.base - rows[i][0]) / r.U;
    if (t < lo || t > hi) continue;
    const d = Math.hypot(...[1, 2, 3, 4].map((e) => avg(i - gap - n, i - gap, e) - avg(i + gap, i + gap + n, e)));
    if (d > power) { power = d; best = rows[i][0]; }
  }
  return { y: best, power };
}

/** Everything the volumes need to know about a sheet. body: the sheet of the body, whose skeleton all the others share. */
function guides(r, name, body, cuts) {
  const full = T.unline(copy(r.img), odd(r.U * 0.0065)), whole = r.whole === r.img ? full : T.unline(copy(r.whole), odd(r.U * 0.0065)), { V, U } = r, C = { front: r.front, back: r.back }, left = r.axis.left, right = r.axis.right;
  // the same body in a picture of another size; small differences are only the way it was drawn
  let scale = 1;
  if (body) { const q = (r.robe || body.r.robe ? ['hand', 'pit', 'should'] : ['crotch', 'hand', 'pit', 'should']).map((k) => (r.base - r[k]) / (body.r.base - body.r[k])); scale = median(q); if (Math.abs(scale - 1) < 0.025) scale = 1; }
  const H = body ? body.H * scale : r.height, rig = { base: r.base, height: H, front: r.front, left, right }, py = (t) => r.base - t * H, ty = (y) => (r.base - y) / H;
  const cols = (v) => [V[v].x0 - 3, V[v].x1 + 3], memo = new Map(), row = (v, y) => { const q = Math.round(y), key = V[v].x0 * 8192 + q; let e = memo.get(key); if (!e) memo.set(key, (e = T.runs(full, q, ...cols(v)))); return e; };
  const close = U * 0.0116, soft = (fn) => (y) => { const m = fn(y), s = [0, 0]; let n = 0; for (let i = -6; i <= 6; i += 2) { const e = fn(y + i); if (Math.abs(e[0] - m[0]) + Math.abs(e[1] - m[1]) < close) { s[0] += e[0]; s[1] += e[1]; n++; } } return n ? [s[0] / n, s[1] / n] : m; };
  const widest = (v, y, a, b) => { let best = null; for (const e of row(v, y)) { const p = Math.max(a, e[0]), q = Math.min(b, e[1]); if (q - p > 1 && (!best || q - p > best[1] - best[0])) best = [p, q]; } return best || [(a + b) / 2, (a + b) / 2 + 0.5]; };
  const joined = r.pit + U * 0.018; // above this row arm and torso are one: both go a little over the seam
  // under a robe only the boots are seen. Above the hem a leg is the boot that goes on and gets wider up to the hip
  const robe = r.robe, shown = robe ? Math.min(robe.low + U * 0.028, r.by(0.05)) : 0, hipY = r.by(0.5), covered = (fn, centre, half) => { if (!robe) return fn; const e = fn(shown); return (y) => { if (y >= shown) return fn(y); const t = clamp((shown - y) / (shown - hipY), 0, 1), c = lerp((e[0] + e[1]) / 2, centre, t), w = lerp((e[1] - e[0]) / 2, half, t); return [c - w, c + w]; }; };
  const held = (v, fn) => (robe ? (y) => fn(Math.min(y, robe.edge[v])) : fn); // the robe has its whole width down to the hem
  const view = (v) => ({
    torso: (over) => held(v, soft((y) => { const s = along(r.cut, y), o = y < joined ? over : 0; return widest(v, y, C[v] - s - o, C[v] + s + o); })),
    arm: (S, over) => soft((y) => { const s = along(r.cut, y), o = y < joined ? over * smooth(r.should - U * 0.032, r.should + U * 0.014, y) : 0; return (S === 'L') === (v === 'front') ? widest(v, y, C[v] + s - o, cols(v)[1]) : widest(v, y, cols(v)[0], C[v] - s + o); }),
    leg: (S) => { const s = (S === 'L') === (v === 'front') ? 1 : -1; return covered(soft((y) => (s > 0 ? widest(v, y, C[v], cols(v)[1]) : widest(v, y, cols(v)[0], C[v]))), C[v] + s * U * 0.052, U * 0.05); },
    neck: (wide) => soft((y) => widest(v, y, C[v] - wide, C[v] + wide)),
  });
  const front = view('front'), back = view('back'), profile = soft((y) => { const e = row('left', y); return e.length ? [e[0][0], e[e.length - 1][1]] : [left, left + 1]; });
  // edges in the coordinates of the left profile: [front, back]
  const mirror = (v, a, b) => (v === 'left' ? [a, b] : [left + right - b, left + right - a]), VIEW = { L: 'left', R: 'right' }, lines = {};
  for (const S of ['L', 'R']) {
    const a = r.armLines[VIEW[S]], l = r.legLines[VIEW[S]];
    lines[S] = { arm0: a.map(([y, p, q]) => [y, mirror(VIEW[S], p, q)[0]]), arm1: a.map(([y, p, q]) => [y, mirror(VIEW[S], p, q)[1]]), leg: l.map(([y, x]) => [y, VIEW[S] === 'left' ? x : left + right - x]) };
  }
  const armSide = (S) => (y) => { const a = along(lines[S].arm0, y), b = along(lines[S].arm1, y), m = (a + b) / 2, k = 1 - 0.5 * smooth(r.top - U * 0.01, r.should - U * 0.02, y); return [m + (a - m) * k, m + (b - m) * k]; };
  const arm0 = r.top - U * 0.03, arm1 = r.hand + U * (r.robe ? 0.034 : 0.014), edge = U * 0.0087;
  // where the boots and the gloves of this sheet begin
  const found = { gloves: border(r, full, 'arm', 0.525, 0.615), boots: border(r, full, 'leg', 0.1, 0.345) }, cut = {};
  for (const k of ['gloves', 'boots']) { const want = cuts && cuts[k] != null ? cuts[k] : robe && k === 'boots' ? 0.2 * r.u : null; cut[k] = want != null ? want : ty(found[k].power > 18 ? found[k].y : r.by(k === 'gloves' ? 0.59 : 0.22)); }
  return {
    name, r, full, whole, H, rig, py, ty, cut, found, front, back, profile, armSide, scale, robe, shown, skirt: held('left', profile), hem: robe ? ty(Math.max(robe.low, 2 * robe.level - robe.high)) - 0.004 : ty(r.crotch) + 0.005, topY: V.front.y0, top: ty(V.front.y0),
    legSide: (S) => covered((y) => { const p = profile(y); return [Math.max(p[0], along(lines[S].leg, y)), p[1]]; }, left, U * 0.056),
    hidden: (S, x, y) => { if (y < arm0 || y > arm1) return false; const e = armSide(S)(y), m = edge + (r.robe ? U * 0.02 * smooth(r.wrist, r.hand, y) : 0); return x > e[0] - m && x < e[1] + m; },
    armTop: (S) => { for (let y = Math.max(r.neck + U * 0.006, r.should - U * 0.05); y < r.should + U * 0.06; y += 2) { const a = front.arm(S, U * 0.019)(y), b = back.arm(S, U * 0.019)(y); if (Math.min(a[1] - a[0], b[1] - b[0]) > U * 0.0116) return y; } return r.should + U * 0.02; },
  };
}

/** Skeleton of the body, from what was read in its sheet. Units: 1 = height of the figure; z goes to the front. */
function skeletonOf(g) {
  const { r, H } = g, x = (v) => v / H, mid = (S, y) => { const e = g.armSide(S)(y); return x(r.axis.left - (e[0] + e[1]) / 2); }, z = (y) => (mid('L', y) + mid('R', y)) / 2;
  const hip = g.ty(r.crotch) * 1.19, ankle = 0.062 * r.u, knee = lerp(ankle, hip, 0.512), legX = (t) => { const e = g.front.leg('L')(g.py(t)); return x((e[0] + e[1]) / 2 - r.front); };
  const legZ = (t) => { const e = g.legSide('L')(g.py(t)); return clamp(x(r.axis.left - (e[0] + e[1]) / 2), -0.035, 0.02); };
  const neck = g.ty(r.neck) - 0.005 * r.u, seam = r.cut.map(([y, d]) => [g.ty(y), x(d)]).sort((a, b) => a[0] - b[0]);
  return {
    height: H, stride: clamp((hip - ankle) / 0.49, 0.55, 1.1), seamUp: seam, armpit: g.ty(r.pit) + 0.02 * r.u, unit: r.u,
    joints: { hips: [0, hip, 0], neck: [0, neck, -0.008], shoulder: [x(r.centre(r.top)) - 0.002, g.ty(r.top), z(r.top)], elbow: [x(r.centre(r.elbow)), g.ty(r.elbow), z(r.elbow)], wrist: [x(r.centre(r.wrist)), g.ty(r.wrist), z(r.wrist)],
      hip: [Math.max(0.03, legX(knee) * 0.74), hip, 0], knee: [legX(knee), knee, legZ(knee)], ankle: [legX(ankle + 0.03), ankle, legZ(ankle + 0.02)] },
    foot: (() => { const e = T.runs(g.full, Math.round(r.base - r.U * 0.008), r.V.left.x0, r.V.left.x1), b = e[e.length - 1] || [r.axis.left - r.U * 0.1, r.axis.left + r.U * 0.05], toe = x(r.axis.left - b[0]), heel = x(r.axis.left - b[1]); return { heel: heel * 0.8, ball: lerp(heel, toe, 0.7) }; })(),
    arm: Math.hypot(x(r.centre(r.elbow)) - x(r.centre(r.top)) + 0.002, g.ty(r.elbow) - g.ty(r.top)) + Math.hypot(x(r.centre(r.wrist)) - x(r.centre(r.elbow)), g.ty(r.wrist) - g.ty(r.elbow)) + 0.040 * r.u, // from the shoulder to the palm
    hand: [x(r.centre(r.wrist + 0.040 * r.u * H)), g.ty(r.wrist) - 0.040 * r.u, z(lerp(r.wrist, r.hand, 0.6))],
  };
}

// ---------- cloth around the legs ----------

/** Brightness that separates the drawn folds of a cloth from the cloth. */
const foldOf = (paint) => { let s = 0, n = 0; for (let i = 0; i < paint.length; i += 4) if (paint[i + 3]) { s += paint[i] * 0.3 + paint[i + 1] * 0.59 + paint[i + 2] * 0.11; n++; } return (s / (n || 1)) * 0.85; };

/**
 * The lower part of a robe, as cloth. Each column of the surface hangs from the hip: it keeps its length, goes out where a leg pushes it, and below
 * that place it falls straight again, so the hem goes up in front of a knee. It depends only on the pose, so every frame can be made alone.
 */
function robeOf(mesh, rig) {
  const { rows, columns: N, pos } = mesh, J = rig.joints, u = rig.unit, top = J.hips[1] + 0.02 * u, at = (r, j) => (r * N + j) * 3, hemY = pos[1];
  let first = 0; while (first < rows && pos[at(first, 0) + 1] < top) first++; // the first row that is not cloth
  const normal = new Float32Array(first * N * 2), step = new Float32Array(first * N), long = top - hemY;
  for (let r = 0; r < first; r++) for (let j = 0; j < N; j++) {
    const a = at(r, (j + N - 1) % N), b = at(r, (j + 1) % N), i = at(r, j), up = at(r + 1, j), x = pos[b + 2] - pos[a + 2], z = pos[a] - pos[b], l = Math.hypot(x, z) || 1, side = x * pos[i] + z * (pos[i + 2]) < 0 ? -1 : 1;
    normal[(r * N + j) * 2] = (x / l) * side; normal[(r * N + j) * 2 + 1] = (z / l) * side; step[r * N + j] = Math.hypot(pos[i] - pos[up], pos[i + 1] - pos[up + 1], pos[i + 2] - pos[up + 2]);
  }
  return (bones, pose, M) => {
    const out = T.bend(mesh, bones), c = pose.cape || [4, 0, 0, 0], hips = bones[T.B.hips], G = T.mul(T.rotX(pose.pitch || 0), T.rotY(((pose.hips || [0, 0, 0])[1]) * 0.8)), inv = T.transpose(G), local = (p) => T.apply(inv, T.sub(p, hips.at));
    // the legs, as balls
    const balls = [];
    for (const S of ['L', 'R']) {
      const s = S === 'L' ? 1 : -1, foot = bones[T.B['foot.' + S]], q = ['thigh.', 'shin.', 'foot.'].map((b) => bones[T.B[b + S]].at), toe = T.add(T.apply(foot.M, [J.ankle[0] * s, 0.03 * u, J.ankle[2] + 0.07 * u]), foot.T);
      for (const [a, b, ra, rb, n] of [[q[0], q[1], 0.064, 0.06, 7], [q[1], q[2], 0.06, 0.052, 7], [q[2], toe, 0.05, 0.036, 3]]) for (let i = 0; i < n; i++) { const t = i / (n - 1), p = T.add(a, T.sub(b, a).map((v) => v * t)); balls.push([...local(p), lerp(ra, rb, t) * u, p[1]]); }
    }
    const ground = Math.min(...balls.map((b) => b[4] - b[3])) + 0.004, lift = Math.sin((clamp(c[0], -10, 60) * 0.3 * Math.PI) / 180), sway = Math.sin((clamp(c[1], -30, 30) * 0.5 * Math.PI) / 180), near = new Float32Array(pos.length / 3), eye = [M[6], M[7], M[8]], up = 1 - smooth(25, 65, Math.abs(pose.pitch || 0)) /* 0: it lies on the ground */, soft = 0.014 * u;
    const P = [], start = [], held = new Float32Array(N), push = new Float32Array(N), calm = new Float32Array(N), rest = new Float32Array(N * 2);
    for (let j = 0; j < N; j++) { const i = at(first, j); start.push(local([out[i], out[i + 1], out[i + 2]])); P.push(start[j]); }
    for (let r = first - 1; r >= 0; r--) {
      for (let j = 0; j < N; j++) {
        // where the cloth hangs when nothing touches it: the wind and the movement take the lower part with them
        const i = at(r, j), q = r * N + j, nx = normal[q * 2], nz = normal[q * 2 + 1], d = top - pos[i + 1], k = d / long, y = P[j][1] - step[q], wave = 0.011 * u * Math.min(1.3, c[2]) * k * Math.sin(3 * Math.atan2(nx, nz) + d * 9 - (c[3] || 0) * 2 * Math.PI);
        const x = (rest[j * 2] = pos[i] + sway * d * k + nx * wave), z = (rest[j * 2 + 1] = pos[i + 2] - J.hips[2] - lift * d * Math.sqrt(k) + nz * wave);
        let far = -1; for (const b of balls) { const h = Math.abs(y - b[1]); if (h < b[3]) { const e = (b[0] - x) * nx + (b[2] - z) * nz + Math.sqrt(b[3] * b[3] - h * h) + 0.008 * u; if (e > far) far = e; } }
        push[j] = Math.max(0.5 * (far + Math.sqrt(far * far + soft * soft)), held[j] * (1 - (step[q] * 1.6) / u)); // below a knee the cloth hangs from it
      }
      for (let turn = 0; turn < N / 14; turn++) { for (let j = 0; j < N; j++) calm[j] = (push[(j + N - 1) % N] + push[j] * 2 + push[(j + 1) % N]) / 4; push.set(calm); }
      for (let j = 0; j < N; j++) {
        const i = at(r, j), i0 = at(first, j), q = r * N + j, nx = normal[q * 2], nz = normal[q * 2 + 1], ds = step[q], d = top - pos[i + 1], s = start[j], p = P[j];
        held[j] = lerp(held[j], push[j], 0.35); // no sharp fold
        const ease = smooth(0, 0.05 * u, d), X = lerp(s[0] + pos[i] - pos[i0], rest[j * 2] + nx * held[j], ease), Z = lerp(s[2] + pos[i + 2] - pos[i0 + 2], rest[j * 2 + 1] + nz * held[j], ease), l = Math.hypot(X - p[0], Z - p[2]) || 1, h = Math.min(ds * 0.94, l);
        let w = [p[0] + ((X - p[0]) * h) / l, p[1] - Math.sqrt(ds * ds - h * h), p[2] + ((Z - p[2]) * h) / l], v = T.add(T.apply(G, w), hips.at);
        if (v[1] < ground) { const o = T.apply(G, [nx, 0, nz]), far = (ground - v[1]) * 0.7 * up; v = [v[0] + o[0] * far, ground, v[2] + o[2] * far]; const on = local(v); w = w.map((e, c1) => lerp(e, on[c1], up)); }
        P[j] = w; out[i] = v[0]; out[i + 1] = v[1]; out[i + 2] = v[2];
        const o = T.apply(G, [nx, 0.15, nz]); near[q] = smooth(0, 0.35, o[0] * eye[0] + o[1] * eye[1] + o[2] * eye[2]) * smooth(0.04, 0.2, d / u);
      }
    }
    out.near = { at: near, by: 0.05 * u }; // seen from outside, nothing of the legs passes through the cloth
    return out;
  };
}

/** Put the pixel k of a picture over the pixel q of another. */
function blend(D, q, S, k) {
  const a = S[k + 3], b = D[q + 3];
  if (a === 255 || !b) { D[q] = S[k]; D[q + 1] = S[k + 1]; D[q + 2] = S[k + 2]; D[q + 3] = a; return; }
  const A = a + b * (1 - a / 255); for (let e = 0; e < 3; e++) D[q + e] = (S[k + e] * a + D[q + e] * (A - a)) / A; D[q + 3] = A;
}

// ---------- objects that are not clothes ----------

const cropped = (o) => { const [x0, y0, x1, y1] = o.box, w = x1 - x0, data = new Uint8ClampedArray(w * (y1 - y0) * 4); for (let y = y0; y < y1; y++) { const k = (y * o.full.width + x0) * 4; data.set(o.full.data.subarray(k, k + w * 4), (y - y0) * w * 4); } return { width: w, height: y1 - y0, data }; };
/** One object of a picture on green. spec: { image, index: which one, from left to right } */
function objectOf(spec, name, inks) {
  if (!spec || !spec.image || !spec.image.data) throw new Error('Item "' + name + '" needs an image on a flat green background');
  const r = reader.readLoose(spec.image, 'items'), img = T.cutout(spec.image), figs = r.figures;
  if (r.problems.length) need(r, 'picture of the item "' + name + '"');
  const f = spec.index == null ? figs.slice().sort((a, b) => b.area - a.area)[0] : figs[spec.index];
  if (!f) throw new Error('Item "' + name + '": the picture has ' + figs.length + ' object(s) on green' + (spec.index == null ? '' : ', there is no number ' + spec.index));
  const o = { full: T.unline(img, odd((f.y1 - f.y0) * 0.007)), box: [f.x0, f.y0, f.x1 + 1, f.y1 + 1] };
  if (inks) o.tones = inks(cropped(o));
  return o;
}
const scaled = (o, pixels) => { const k = pixels / (o.box[3] - o.box[1]), img = o.tones ? T.posterize(o.full, Math.min(1, k), o.tones) : T.shrink(o.full, k); img.scale = img.width / o.full.width; return img; };

/** How many times finer than a surface its paint has to be, so that it has this many points down and across. */
const detailOf = (rows, columns, down, across) => [Math.max(1, Math.ceil(down / rows)), Math.max(1, Math.ceil(across / columns))];

/** Solid cut from a picture: its thickness follows the width of each row. place(a, t, d): a = across (pixels), t = along (0 to 1), d = depth */
function carve(o, pixels, thick, place) {
  const fine = !o.tones, b = o.box, img = scaled(o, pixels * 2), rows = fine ? clamp(Math.ceil(pixels * 1.3), 24, 90) : Math.max(24, Math.ceil(pixels * 1.3)), detail = fine && detailOf(rows, 40, pixels * 2.2, ((pixels * (b[2] - b[0])) / (b[3] - b[1])) * 2.2), half = [], mid = (b[0] + b[2]) / 2;
  for (let r = 0; r <= rows; r++) { const q = T.runs(o.full, Math.round(lerp(b[1] + 2, b[3] - 3, r / rows)), b[0], b[2]); half.push(q.length ? Math.max(...q.map((e) => Math.max(mid - e[0], e[1] - mid))) : 1); }
  return T.plate({ img, box: b, rows, columns: 40, detail, thick: true, place: (u, t, side) => { const a = (u * (b[2] - b[0])) / 2, w = half[Math.round(t * rows)]; return place(a, t, side * thick(t) * Math.sqrt(Math.max(0, 1 - (a / (w + 1)) ** 2))); } });
}

/** Weapon drawn upright, point up. The hand closes around `grip` (0 = point, 1 = end); without it, just below the guard. */
function weaponOf(spec, name, rig, inks) {
  const o = objectOf(spec, name, inks), b = o.box, tall = b[3] - b[1], J = rig.hand, length = spec.length || 0.57, staff = spec.staff == null ? length >= 0.8 : !!spec.staff;
  let guard = 0.78, wide = 0;
  for (let t = 0.5; t < 0.95; t += 0.004) { const q = T.runs(o.full, Math.round(lerp(b[1], b[3], t)), b[0], b[2]), w = q.length ? q[q.length - 1][1] - q[0][0] : 0; if (w > wide) { wide = w; guard = t; } }
  const grip = spec.grip == null ? lerp(guard, 1, 0.36) : spec.grip, s = length / tall, mid = (b[0] + b[2]) / 2;
  // the hand holds the handle, which is not always in the middle of the picture: an axe has its head at one side. Of several runs in a row, the handle is the one nearest to the middle
  const held = []; for (let t = grip - 0.03; t <= grip + 0.03; t += 0.01) { const q = t >= 0 && t <= 1 ? T.runs(o.full, Math.round(lerp(b[1], b[3] - 1, t)), b[0], b[2]) : []; if (q.length) held.push(q.reduce((a, e) => (Math.abs(e[0] + e[1] - 2 * mid) < Math.abs(a[0] + a[1] - 2 * mid) ? e : a))); }
  const offset = held.length ? median(held.map((e) => (e[0] + e[1]) / 2)) - mid : 0, off = Math.abs(offset) * s > 0.004 ? offset : 0;
  const at = [-J[0], J[1], J[2]], tip = [at[0], at[1], at[2] + grip * length], heel = [at[0], at[1], at[2] + (grip - (staff ? 1 : guard)) * length];
  const build = (pixels) => carve(o, pixels * length, (t) => (t < guard - 0.04 ? 0.0075 * (staff ? 1 : lerp(0.3, 1, smooth(0, 0.16, t))) /* a blade is thin at its point */ : t < guard + 0.03 ? 0.013 : 0.011) * (spec.thick || (staff ? 1.5 : 1)), (a, t, d) => [at[0] + d, at[1] + (a - off) * s * 1.08, at[2] + (grip - t) * length]).map((mesh) => ({ mesh: T.attach(rig, mesh, 'tool'), group: GROUP.weapon, bone: 'tool', hangs: true }));
  // how thick the handle is where the hand is, to close the fingers around it
  let handle = 0, rows = 0, full = 0; for (let t = grip - 0.02 / length; t <= grip + 0.02 / length; t += 0.008 / length) { const q = t >= 0 && t <= 1 ? T.runs(o.full, Math.round(lerp(b[1], b[3] - 1, t)), b[0], b[2]) : []; rows++; if (q.length) { full++; const e = q.reduce((a, v) => (Math.abs(v[0] + v[1] - 2 * (mid + offset)) < Math.abs(a[0] + a[1] - 2 * (mid + offset)) ? v : a)); handle = Math.max(handle, ((e[1] - e[0]) / 2) * s * 1.08); } }
  return { kind: 'weapon', object: o, build, tip, heel, length, staff, grips: full / rows, handle: Math.max(handle, 0.011 * (spec.thick || (staff ? 1.5 : 1))), below: (1 - grip) * length };
}

/**
 * Shield on the left forearm, drawn from the front and upright. It is a little round, it turns with the arm, and its top stays up.
 * spec: { image, index, length: its height, back: number of the picture of its back; without it, the back is the same shape in dark tones }
 */
function shieldOf(spec, name, rig, inks) {
  const front = objectOf(spec, name, inks), b = front.box, W = b[2] - b[0], H = b[3] - b[1], J = rig.joints, u = rig.unit, length = spec.length || (W > H * 0.85 ? 0.36 : 0.42), s = length / H, wide = W * s;
  const behind = spec.back == null ? null : objectOf(Object.assign({}, spec, { index: spec.back }), name, inks);
  // the back in the tones of the front, darker and with less contrast
  const plain = (img) => { const d = img.data, out = new Uint8ClampedArray(d.length), m = [0, 0, 0, 0]; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { for (let e = 0; e < 3; e++) m[e] += d[i + e]; m[3]++; } const mid = (m[0] + m[1] + m[2]) / (3 * (m[3] || 1)); for (let i = 0; i < d.length; i += 4) { for (let e = 0; e < 3; e++) out[i + e] = lerp(lerp(mid, m[e] / (m[3] || 1), 0.6), d[i + e], 0.22) * 0.5; out[i + 3] = d[i + 3]; } return { width: img.width, height: img.height, data: out, scale: img.scale }; };
  const colors = (o) => o.tones.colors, tones = inks && T.tones(colors(front).concat(behind ? colors(behind) : T.palette([plain({ width: 1, height: colors(front).length, data: Uint8ClampedArray.from(colors(front).flatMap((c) => [...c, 255])) })], 4, 24)));
  const arm = (bones, S) => { const at = (bone, q) => { const e = bones[T.B[bone + S]]; return T.add(T.apply(e.M, q), e.T); }; return [at('fore.', J.elbow), at('fore.', J.wrist)]; };
  /** Where it is in a pose: its middle, and the directions across, up and out. */
  const held = (bones) => {
    const [a, c] = arm(bones, 'L'), f = T.sub(c, a), l = Math.hypot(...f), F = f.map((v) => v / l), chest = bones[T.B.chest].M, out = T.apply(chest, [0.8, 0, 0.6]), k = out[0] * F[0] + out[1] * F[1] + out[2] * F[2];
    let n = out.map((v, i) => v - F[i] * k), m = Math.hypot(...n) || 1; n = n.map((v) => v / m);
    const top = T.apply(chest, [0, 1, 0]), q = top[0] * n[0] + top[1] * n[1] + top[2] * n[2]; let up = top.map((v, i) => v - n[i] * q); m = Math.hypot(...up) || 1; up = up.map((v) => v / m);
    const x = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]], mid = a.map((v, i) => lerp(v, c[i], 0.72) + n[i] * 0.045 * u);
    return { mid, x, up, n };
  };
  const build = (pixels) => {
    const full = [pixels * length, pixels * wide], grid = Math.min(1, 128 / pixels), img = scaled(front, full[0] * 2), rows = Math.max(24, Math.ceil(full[0] * 1.8 * (inks ? 1 : grid))), columns = Math.max(16, Math.ceil(full[1] * 1.8 * (inks ? 1 : grid))), detail = !inks && detailOf(rows, columns, full[0] * 2.2, full[1] * 2.2), bulge = Math.min(wide, length) * 0.2;
    // the two sides meet at the edge of the picture
    const far = new Float32Array((rows + 1) * (columns + 1)).fill(99), id = (r, j) => r * (columns + 1) + j, inside = (r, j) => { const X = Math.round(lerp(b[0] + 1, b[2] - 2, j / columns)), Y = Math.round(lerp(b[1] + 1, b[3] - 2, r / rows)); return r > 0 && j > 0 && r < rows && j < columns && front.full.data[(Y * front.full.width + X) * 4 + 3] >= 128; };
    for (let r = 0; r <= rows; r++) for (let j = 0; j <= columns; j++) far[id(r, j)] = inside(r, j) ? Math.min(99, r ? far[id(r - 1, j)] + 1 : 0, j ? far[id(r, j - 1)] + 1 : 0) : 0;
    for (let r = rows; r >= 0; r--) for (let j = columns; j >= 0; j--) far[id(r, j)] = Math.min(far[id(r, j)], r < rows ? far[id(r + 1, j)] + 1 : 0, j < columns ? far[id(r, j + 1)] + 1 : 0);
    const thick = (u1, t) => Math.min(0.016, (far[id(Math.round(t * rows), Math.round(((u1 + 1) / 2) * columns))] / (inks ? pixels * 1.8 : rows / length)) * 1.4), place = (side) => (u1, t) => [(u1 * wide) / 2, (0.5 - t) * length, bulge * (0.5 - 0.85 * u1 * u1 - 0.25 * (2 * t - 1) ** 2) + (side * thick(u1, t)) / 2];
    const back = behind ? scaled(behind, pixels * length * 2) : plain(img), faces = [T.plate({ img, box: b, rows, columns, detail, place: place(1) })[0], T.plate({ img: back, box: behind ? [behind.box[2], behind.box[1], behind.box[0], behind.box[3]] : b, rows, columns, detail, place: place(-1) })[0]];
    return faces.map((mesh) => ({ mesh: T.attach(rig, mesh, 'fore.L'), group: GROUP.shield, bone: 'hips', hangs: true, bias: (yaw) => 0.09 * u * Math.max(0, Math.cos((yaw * Math.PI) / 180)), /* in front of the chin */ pts: (bones) => {
      const h = held(bones), out = new Float32Array(mesh.pos.length);
      for (let i = 0; i < out.length; i += 3) for (let e = 0; e < 3; e++) out[i + e] = h.mid[e] + h.x[e] * mesh.pos[i] + h.up[e] * mesh.pos[i + 1] + h.n[e] * mesh.pos[i + 2];
      return out;
    } }));
  };
  return { kind: 'shield', object: Object.assign({}, front, { tones }), build, middle: (bones) => { const h = held(bones); return h.mid.map((v, e) => v + h.n[e] * 0.05); } };
}

/** Object that hangs from the belt at the left side: a scabbard, a quiver, a bag. */
function hipOf(spec, name, rig, inks) {
  const o = objectOf(spec, name, inks), b = o.box, length = spec.length || 0.43, s = length / (b[3] - b[1]), u = rig.unit, top = [0.112, rig.joints.hips[1] + 0.035 * u, 0.032], dir = [0.22, -0.82, -0.46], l = Math.hypot(...dir), ax = dir.map((v) => v / l);
  const w = [0, ax[2], -ax[1]].map((v) => v / Math.hypot(ax[1], ax[2])), n = [w[1] * ax[2] - w[2] * ax[1], w[2] * ax[0] - w[0] * ax[2], w[0] * ax[1] - w[1] * ax[0]];
  const build = (pixels) => carve(o, pixels * length, () => 0.014, (a, t, d) => [0, 1, 2].map((i) => top[i] + ax[i] * t * length + w[i] * a * s + n[i] * d)).map((mesh) => ({ mesh: T.attach(rig, mesh, 'hips'), group: GROUP.hip, bone: 'hips', hangs: true }));
  return { kind: 'hip', object: o, build, from: top, to: top.map((v, i) => v + ax[i] * length) };
}

/** Cape: cloth that lies on the shoulders and hangs behind. spec: { image, length, side: 'both' or 'left' } */
function capeOf(spec, name, rig, inks) {
  const o = objectOf(spec, name, inks), half = spec.side === 'left', N = 30, R = 64, J = rig.joints, k0 = rig.unit, sx = J.shoulder[0] / 0.116, S = J.shoulder[1];
  const fold = half ? 0.14 : 0.07, length = spec.length || (half ? 0.47 : 0.72) * k0, x0 = (half ? -0.012 : -0.15) * sx, x1 = (half ? 0.152 : 0.15) * sx;
  const top = (x) => S + 0.056 * k0 - Math.max(0, Math.abs(x) - 0.045 * sx) * 0.5, back = (x) => -0.091 * k0 + Math.abs(x) * 0.14;
  const rest = (u, t) => {
    const x = lerp(x0, x1, (u + 1) / 2);
    if (t < fold) { const a = (t / fold) * Math.PI, zf = half ? 0.042 * k0 : -0.018, zb = back(x) - 0.006, zc = (zf + zb) / 2, r = (zf - zb) / 2; return [x, top(x) - 0.03 + Math.sin(a) * 0.058 * k0, zc + Math.cos(a) * r]; }
    const d = (t - fold) / (1 - fold);
    return [x * (1 + d * (half ? 0.16 : 0.3)) + (half ? 0.012 * d : 0), top(x) - 0.03 - d * length, back(x) - 0.006 - 0.014 * Math.sin((Math.min(1, d * 3) * Math.PI) / 2) - 0.045 * d + 0.01 * d * Math.cos(u * (half ? 7 : 13))];
  };
  const build = (pixels, outfit) => {
    const mesh = T.attach(rig, T.plate({ img: scaled(o, pixels * length * 2), box: o.box, rows: R, columns: N, detail: !inks && detailOf(R, N, pixels * length * 2.2, ((pixels * length * (o.box[2] - o.box[0])) / (o.box[3] - o.box[1])) * 2.6), place: rest })[0], 'chest'), B = T.B, inv = (M) => T.transpose(M);
    const pts = (bones, pose) => {
      const c = pose.cape || [0, 0, 0], out = new Float32Array(mesh.pos.length), chest = bones[B.chest], hips = bones[B.hips], root = hips.M, limbs = [];
      const inRoot = (p) => T.apply(inv(root), T.sub(p, hips.at)), yawOf = (() => { const m = T.mul(inv(root), chest.M); return (Math.atan2(m[2], m[8]) * 180) / Math.PI; })();
      for (const D of ['L', 'R']) { const q = ['thigh.', 'shin.', 'foot.'].map((b) => inRoot(bones[B[b + D]].at)); limbs.push([q[0], q[1], 0.072, 1.5], [q[1], q[2], 0.058, 1.5]); }
      for (const h of outfit.hip || []) limbs.push([T.sub(h.from, J.hips), T.sub(h.to, J.hips), 0.03, 3.5]);
      const onChest = (y) => inRoot(T.add(T.apply(chest.M, [0, y, -0.015]), chest.T)), torso = [onChest(J.hips[1]), onChest(S - 0.03 * k0)];
      const floor = Math.min(...['L', 'R'].flatMap((D) => [bones[B['foot.' + D]].at[1] - J.ankle[1] + 0.006, bones[B['shin.' + D]].at[1] - 0.05]));
      for (let r = 0; r <= R; r++) for (let j = 0; j <= N; j++) {
        const i = (r * (N + 1) + j) * 3, p = [mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]], t = r / R;
        let q = T.add(T.apply(chest.M, p), chest.T);
        if (t > fold) {
          const d = (t - fold) / (1 - fold), a = rest((j / N) * 2 - 1, fold), A = T.add(T.apply(chest.M, a), chest.T), turn = T.mul(root, T.mul(T.rotY(yawOf), T.mul(T.rotX(c[0] * (0.35 + 0.65 * d)), T.rotZ(c[1] * d))));
          const wave = c[2] * 0.02 * d * Math.sin(d * 5 - (c[3] || 0) * 2 * Math.PI + (j / N) * 2), free = T.add(A, T.apply(turn, T.add(T.sub(p, a), [0, 0, wave]))), k = smooth(0, 0.35, d);
          q = q.map((v, e) => lerp(v, free[e], k));
          // the cloth stays behind the legs and the back
          const l = inRoot(q);
          for (const [s, e, w, wide] of limbs) {
            const vy = e[1] - s[1], vz = e[2] - s[2];
            if (Math.abs(vz) > Math.abs(vy)) { // a limb that is almost horizontal: the cloth lies on it
              const u = (l[2] - s[2]) / vz, near = Math.abs(l[0] - lerp(s[0], e[0], clamp(u, 0, 1))) / (w * wide);
              if (near < 1 && u > -0.1 && u < 1.25) { const y = lerp(s[1], e[1], u) + w * Math.sqrt(1 - near * near); if (l[1] < y && y - l[1] < 0.5) { l[2] -= (y - l[1]) * 0.35; l[1] = y; } }
              continue;
            }
            const u = clamp((l[1] - s[1]) / (vy || 1), -0.1, 1.15), cx = lerp(s[0], e[0], u), cz = lerp(s[2], e[2], u), near = Math.abs(l[0] - cx) / (w * wide);
            if (near < 1 && l[1] < s[1] + 0.05 && l[1] > e[1] - 0.06) l[2] = Math.min(l[2], cz - w * Math.sqrt(1 - near * near));
          }
          { const u = clamp((l[1] - torso[0][1]) / (torso[1][1] - torso[0][1] || 1), 0, 1), cz = lerp(torso[0][2], torso[1][2], u), cx = lerp(torso[0][0], torso[1][0], u), near = Math.abs(l[0] - cx) / (0.15 * sx); if (near < 1 && l[1] > torso[0][1] - 0.02) l[2] = Math.min(l[2], cz - 0.085 * k0 * Math.sqrt(1 - near * near)); }
          q = T.add(T.apply(root, l), hips.at);
          // what is longer than the distance to the ground lies on it
          if (Math.abs(pose.pitch || 0) < 50 && q[1] < floor + 0.01) { q[2] -= (floor + 0.01 - q[1]) * 0.9; q[1] = floor + 0.01 + 0.006 * Math.sin(j); }
        }
        out[i] = q[0]; out[i + 1] = q[1]; out[i + 2] = q[2];
      }
      return out;
    };
    // seen from behind nothing of the legs passes through the cloth
    mesh.near = new Float32Array((R + 1) * (N + 1)).map((_, i) => smooth(fold * 1.2, 0.35, Math.floor(i / (N + 1)) / R));
    return [{ mesh, group: GROUP.cape, bone: 'chest', hangs: true, pts, bias: (yaw) => -0.07 * Math.cos((yaw * Math.PI) / 180) }];
  };
  return { kind: 'cape', object: o, build };
}

/**
 * Ponytail or braid: hair that hangs from a tie. It is drawn hanging from the top, and from every direction it looks like the drawing.
 * spec: { image, length, at: [side, up, back] - place of the tie in the head: side -1 to 1, up 0 (neck) to 1 (top), back 0 to 1, lift: degrees at which it leaves the head }
 */
function hairOf(spec, name, rig, inks) {
  const o = objectOf(spec, name, inks), b = o.box, length = spec.length || 0.4, s = length / (b[3] - b[1]), at = spec.at || [0, 0.7, 0.9], lift = spec.lift == null ? 80 : spec.lift, J = rig.joints.neck, tall = 1 - J[1], top = [at[0] * tall * 0.42, J[1] + at[1] * tall, J[2] - at[2] * tall * 0.4];
  const build = (pixels) => {
    const grid = inks ? 1 : Math.min(1, 128 / pixels), across = pixels * (b[2] - b[0]) * s, R = Math.max(24, Math.ceil(pixels * length * 1.8 * grid)), N = Math.max(12, Math.ceil(across * 1.8 * grid)), detail = !inks && detailOf(R, N, pixels * length * 2.2, across * 2.2);
    const mesh = T.attach(rig, T.plate({ img: scaled(o, pixels * length * 2), box: b, rows: R, columns: N, detail, place: (u, t) => [(u * (b[2] - b[0]) * s) / 2, top[1] - t * length, top[2]] })[0], 'head');
    const pts = (bones, pose, M) => {
      const c = pose.cape || [4, 0, 0, 0], head = bones[T.B.head], out = new Float32Array(mesh.pos.length), eye = [M[6], M[7], M[8]], back = (() => { const v = T.apply(head.M, [0, 0, -1]), l = Math.hypot(v[0], v[2]); return l > 0.2 ? [v[0] / l, 0, v[2] / l] : [0, 0, -1]; })(), side = [-back[2], 0, back[0]];
      let P = T.add(T.apply(head.M, top), head.T);
      for (let r = 0; r <= R; r++) {
        const t = r / R, free = smooth(0, 0.4, t), up = (lerp(lift, 7 + c[0] * 1.05, free) * Math.PI) / 180 + c[2] * 0.09 * t * Math.sin(t * 5 - (c[3] || 0) * 2 * Math.PI), sway = ((c[1] * 1.3) * free * Math.PI) / 180;
        const dir = [0, 1, 2].map((i) => back[i] * Math.sin(up) + side[i] * Math.sin(sway) + (i === 1 ? -Math.cos(up) * Math.cos(sway) : 0)), w = [dir[1] * eye[2] - dir[2] * eye[1], dir[2] * eye[0] - dir[0] * eye[2], dir[0] * eye[1] - dir[1] * eye[0]], l = Math.hypot(...w) || 1;
        if (r) { P = P.map((v, i) => v + (dir[i] * length) / R); if (P[1] < 0.02) { P = [P[0] + (back[0] * (0.02 - P[1])), 0.02, P[2] + back[2] * (0.02 - P[1])]; } }
        for (let j = 0; j <= N; j++) { const a = (((j / N) * 2 - 1) * (b[2] - b[0]) * s) / 2, k = (r * (N + 1) + j) * 3; for (let i = 0; i < 3; i++) out[k + i] = P[i] - (w[i] / l) * a; }
      }
      return out;
    };
    return [{ mesh, group: GROUP.hair, bone: 'head', hangs: true, pts }];
  };
  return { kind: 'hair', object: o, build };
}

// ---------- the figure ----------

/**
 * Read the sheets of a character.
 * spec: { body: image, sets: { name: image or { image, diagonal, cuts: { gloves, boots } } }, diagonal: image, items: { name: { kind, image, index, ... } }, height: 256, or 128 in pixel art }
 * body and sets are turnaround sheets with the same pose; diagonal is the sheet with the four views at 45 degrees (for a better face).
 */
/**
 * Where a frame is. a: an entry of a manifest (animations[name], its effects, or a piece in layers), count: frames of the movement, turn and turns: number of
 * the direction and how many there are. Returns { file, x, y, w, h, left, top } (left and top: from the anchor to its corner), or null when it is empty.
 */
function locate(a, count, turn, turns, i) {
  if (a.rects) { const r = a.rects[turn * count + i]; return r && { file: a.pages ? a.pages[r[0]] : a.file, x: r[1], y: r[2], w: r[3], h: r[4], left: r[5], top: r[6] }; }
  const each = a.turns || turns, [w, h] = a.cell;
  return { file: a.pages ? a.pages[Math.floor(turn / each)] : a.file, x: (i % a.columns) * w, y: ((turn % each) * a.lines + Math.floor(i / a.columns)) * h, w, h, left: -a.anchor[0], top: -a.anchor[1] };
}

function create(spec) {
  if (!spec || !spec.body) throw new Error('figure.create needs { body: image of the turnaround sheet }');
  const LOOK = pick(LOOKS, spec.look || 'painted', 'look'), SOFT = !!LOOK.soft, HEIGHT = spec.height == null ? (SOFT ? 256 : 128) : spec.height;
  if (!(HEIGHT >= 24 && HEIGHT <= 512)) throw new Error('height must be from 24 to 512 pixels, got ' + HEIGHT);
  const entry = (v) => (v && v.data ? { image: v } : v), sheets = {}, notes = {};
  const load = (name, e, body) => { if (!e || !e.image || !e.image.data) throw new Error('The sheet "' + name + '" has no image'); const r = need(reader.read(e.image, { views: e.views || spec.views || ['front', 'left', 'back', 'right'] }), 'sheet "' + name + '"'); notes[name] = r.problems; return Object.assign(guides(r, name, body, e.cuts), { diagonal: e.diagonal || null }); };
  const main = entry(spec.body), base = (sheets.body = load('body', Object.assign({ diagonal: spec.diagonal }, main)));
  /** The flat tones of a drawing, and of the place above a row (a face is small: alone it would lose its colours to the clothes). */
  const inks = (img, n, row) => {
    const part = (from, to) => { const d = img.data.slice(from * img.width * 4, to * img.width * 4); return { width: img.width, height: to - from, data: d }; }, cut = row ? Math.round(row) : 0, head = cut ? T.palette([part(0, cut)], Math.round(n * 0.4), 30) : [], all = head.concat(T.palette([part(cut, img.height)], n - head.length, 50));
    return T.tones(all, all.map((c) => T.vivid(c, LOOK.vivid)), true);
  };
  const rig = skeletonOf(base), u = rig.unit, neck = base.ty(base.r.neck);
  for (const [name, e] of Object.entries(spec.sets || {})) { if (name === 'body') throw new Error('"body" is the name of the sheet without equipment'); sheets[name] = load(name, entry(e), base); }
  const items = {};
  for (const [name, e] of Object.entries(spec.items || {})) items[name] = pick({ weapon: weaponOf, shield: shieldOf, hip: hipOf, cape: capeOf, hair: hairOf }, e && e.kind, 'kind of item')(e, name, rig, LOOK.flat ? (im) => inks(im, 14) : null);

  // colour of the skin, to leave the neck out of a collar
  const skin = (() => { const g = base, s = [0, 0, 0, 0]; for (let y = base.r.neck - 3; y <= base.r.neck + 3; y++) for (const q of T.runs(g.full, y, g.r.V.front.x0, g.r.V.front.x1)) for (let x = Math.round(lerp(q[0], q[1], 0.3)); x <= lerp(q[0], q[1], 0.7); x++) { const i = (Math.round(y) * g.full.width + x) * 4; for (let e = 0; e < 3; e++) s[e] += g.full.data[i + e]; s[3]++; } return s.slice(0, 3).map((v) => v / (s[3] || 1)); })();
  const tone = (r, g, b) => { const l = r + g + b || 1; return [r / l, g / l]; }, st = tone(...skin), isSkin = (r, g, b) => { const t = tone(r, g, b); return r + g + b > (skin[0] + skin[1] + skin[2]) * 0.42 && Math.hypot(t[0] - st[0], t[1] - st[1]) < 0.045; };

  const pictures = new Map(), small = (g) => { let img = pictures.get(g); if (!img) { if (LOOK.flat) g.tones = inks(g.full, LOOK.tones, g.r.neck); img = LOOK.flat ? T.posterize(g.full, Math.min(1, (HEIGHT * 2) / g.H), g.tones) : T.shrink(g.full, (HEIGHT * 2.2) / g.H); img.scale = img.width / g.full.width; pictures.set(g, img); } return img; };
  const diagonals = (g) => {
    if (!g.diagonal) return null;
    if (g.turned) return g.turned;
    const figs = need(reader.readLoose(g.diagonal, 'diagonal'), 'diagonal sheet of "' + g.name + '"').figures, raw = T.cutout(g.diagonal);
    const flat = reader.arrange(raw, figs, g.r.V.front.y1 - g.r.V.front.y0 + 1), full = T.unline(flat.image, odd(g.r.U * 0.0065)), img = LOOK.flat ? (small(g), T.posterize(full, Math.min(1, (HEIGHT * 2) / g.H), g.tones)) : T.shrink(full, (HEIGHT * 2.2) / g.H), move = flat.base - g.r.base;
    img.scale = img.width / full.width;
    return (g.turned = [[45, 0], [135, 2], [225, 3], [315, 1]].map(([yaw, i]) => ({ img, yaw, full, flat: flat.image, box: flat.figures[i], row: (y) => y + move, edges: (y) => { let best = null; for (const q of T.runs(full, Math.round(y), flat.figures[i].x0 - 2, flat.figures[i].x1 + 2)) if (!best || q[1] - q[0] > best[1] - best[0]) best = q; return best || [flat.figures[i].x0, flat.figures[i].x0 + 1]; } })));
  };
  for (const g of Object.values(sheets)) diagonals(g); // a wrong diagonal sheet is refused now, not at the first picture
  /**
   * The head is not a volume: in each direction it is the drawing itself, made small once and copied to every frame, so that a face never changes
   * while the figure moves. Without a drawing for a direction (no diagonal sheet), the volume takes its place.
   */
  const faces = (g) => {
    if (g.faces) return g.faces;
    const r = g.r, NECK = rig.joints.neck, cutY = Math.round(g.py(neck + 0.001 * u)), side = (v) => (g.py(neck), NECK[2] * g.H * (v === 'left' ? -1 : 1));
    const list = [[0, 'front', r.front], [90, 'right', r.axis.right + side('right')], [180, 'back', r.back], [270, 'left', r.axis.left + side('left')]].map(([yaw, v, x]) => ({ yaw, img: g.whole, box: r.V[v], x, y: g.py(NECK[1]), cut: cutY, hang: r.hang[v] }));
    for (const D of diagonals(g) || []) { const y = D.row(g.py(NECK[1])), e = D.edges(y); list.push({ yaw: D.yaw, img: D.full, box: D.box, x: (e[0] + e[1]) / 2, y, cut: Math.round(D.row(cutY)), hang: reader.hanging(D.flat, { box: D.box, x: (e[0] + e[1]) / 2, cut: Math.round(D.row(cutY)), throat: D.yaw === 45 || D.yaw === 315 }, r.U, r.skin, r.clothes) }); }
    for (const f of list) {
      // what is above the neck and hangs together with the head; a shoulder plate beside it stays with the armour
      const W = f.img.width, x0 = Math.max(0, f.box.x0 - 2), x1 = Math.min(W - 1, f.box.x1 + 2), y0 = Math.max(0, f.box.y0 - 2), w = x1 - x0 + 1, h = f.cut - y0 + 1, mask = new Uint8Array(w * h), d = f.img.data, stack = [], solid = (x, y) => d[((y + y0) * W + x + x0) * 4 + 3] >= 128;
      const add = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h && !mask[y * w + x] && solid(x, y)) { mask[y * w + x] = 1; stack.push(y * w + x); } };
      for (let y = Math.round(h * 0.45); y < h - 3; y++) { const c = Math.round(f.x) - x0; let k = 0; while (k < w * 0.25 && !solid(clamp(c + k, 0, w - 1), y) && !solid(clamp(c - k, 0, w - 1), y)) k++; add(c + k, y); add(c - k, y); } // the nearest place that is drawn
      if (!stack.length) throw new Error('The sheet "' + g.name + '" has no head above the neck in one of its views: check it with check-sheet');
      while (stack.length) { const q = stack.pop(), x = q % w, y = (q - x) / w; add(x - 1, y); add(x + 1, y); add(x, y - 1); add(x, y + 1); }
      let a = w, b = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < a) a = x; if (x > b) b = x; }
      f.region = [a + x0, y0, b + x0, f.hang ? f.hang.bottom : f.cut]; f.inside = (x, y) => (y > f.cut ? !!f.hang && f.hang.has(x, y) : x >= x0 && x <= x1 && y >= y0 && mask[(y - y0) * w + x - x0] === 1);
      f.small = new Map();
    }
    return (g.faces = list);
  };
  const TILT = 6, UPRIGHT = 5, SWAY = spec.sway == null ? 1 : spec.sway; // in pixel art the head leans in steps, so that the face is not drawn anew in every frame
  if (!(SWAY >= 0 && SWAY <= 3)) throw new Error('sway must be from 0 (the hair is still) to 3, got ' + spec.sway);
  /**
   * How much each place of a head moves when the hair swings: 0 for the face and everything above and below it, 1 for the tips. A helmet does not swing: in a set of
   * equipment the head must have the colours that the hair of the body has.
   */
  const hairOf1 = (g, f) => {
    if (f.sway) return f.sway;
    const [x0, y0, x1, y1] = f.region, q = Math.max(1, Math.round(g.H / 260)), w = Math.ceil((x1 - x0 + 1) / q), h = Math.ceil((y1 - y0 + 1) / q), d = f.img.data, W = f.img.width, face = new Uint8Array(w * h), seen = new Uint8Array(w * h), kind = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x0 + x * q, Y = y0 + y * q, i = (Y * W + X) * 4; if (d[i + 3] >= 128 && f.inside(X, Y)) kind[y * w + x] = isSkin(d[i], d[i + 1], d[i + 2]) ? 2 : 1; }
    let best = []; // the largest place with the colour of the skin
    for (let s = 0; s < w * h; s++) if (kind[s] === 2 && !seen[s]) { const l = [s]; seen[s] = 1; for (let i = 0; i < l.length; i++) { const p = l[i], x = p % w; for (const e of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (e >= 0 && e < w * h && kind[e] === 2 && !seen[e]) { seen[e] = 1; l.push(e); } } if (l.length > best.length) best = l; }
    if (best.length > w * h * 0.02) { // eyes and brows lie between skin and skin
      const rows = new Map(), cols = new Map(), grow = (m, k, v) => { const e = m.get(k); if (!e) m.set(k, [v, v]); else { if (v < e[0]) e[0] = v; if (v > e[1]) e[1] = v; } };
      for (const p of best) { grow(rows, (p / w) | 0, p % w); grow(cols, p % w, (p / w) | 0); }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = rows.get(y), b = cols.get(x); if ((a && x >= a[0] && x <= a[1]) || (b && y >= b[0] && y <= b[1])) face[y * w + x] = 1; }
    }
    f.skin = { data: face.slice(), has: (X, Y) => X >= x0 && Y >= y0 && X <= x1 && Y <= y1 && f.skin.data[Math.min(h - 1, Math.round((Y - y0) / q)) * w + Math.min(w - 1, Math.round((X - x0) / q))] === 1 };
    // the colour alone can miss a face in the light or in the shadow, but its place is always the same: in the middle, or to the side where the figure looks
    const turned = (f.yaw * Math.PI) / 180, mid = w * (0.5 + 0.26 * Math.sin(turned));
    if (Math.cos(turned) > -0.5) for (let p = 0; p < w * h; p++) if (Math.abs((p % w) + 0.5 - mid) < w * 0.3) face[p] = 1;
    const far = new Float32Array(w * h).fill(1e6), D = w * 0.16; // distance to the face
    for (let p = 0; p < w * h; p++) if (face[p]) far[p] = 0;
    for (const back of [false, true]) for (let n = 0; n < w * h; n++) { const p = back ? w * h - 1 - n : n, x = p % w, y = (p / w) | 0, s = back ? 1 : -1, at = (i, j, c) => { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < w && Y < h) far[p] = Math.min(far[p], far[Y * w + X] + c); }; at(s, 0, 1); at(0, s, 1); at(s, s, 1.41); at(-s, s, 1.41); }
    const weight = new Float32Array(w * h); for (let p = 0; p < w * h; p++) weight[p] = smooth(0, D, far[p]) * smooth(0.28, 1, ((p / w) | 0) / h);
    return (f.sway = (X, Y) => weight[clamp(Math.round((Y - y0) / q), 0, h - 1) * w + clamp(Math.round((X - x0) / q), 0, w - 1)]);
  };
  const hairy = new Map(), hasHair = (g) => { // a helmet has other colours than the head of the body
    if (g === base || hairy.has(g)) return g === base || hairy.get(g);
    const tonesOf = (e) => { const f = faces(e)[2], [x0, y0, x1] = f.region, l = []; for (let y = y0; y < f.cut; y += 3) for (let x = x0; x <= x1; x += 3) { const i = (y * f.img.width + x) * 4, d = f.img.data; if (d[i + 3] >= 128 && f.inside(x, y)) l.push([d[i], d[i + 1], d[i + 2]]); } return l; }, mine = tonesOf(g), own = T.palette([(() => { const l = tonesOf(base); return { width: l.length, height: 1, data: Uint8ClampedArray.from(l.flatMap((c) => [...c, 255])) }; })()], 6, 20);
    const like = mine.filter((c) => own.some((o) => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) < 40)).length; hairy.set(g, like > mine.length * 0.6); return hairy.get(g);
  };
  const faceOf = (g) => {
    small(g);
    const list = faces(g), deep = ((list[1].region[2] - list[1].region[0]) / g.H) * 0.36, J = rig.joints.neck;
    return (bones, view, yaw, pose) => {
      const scale = view.scale / g.H;
      const b = bones[T.B.head], M = view.M, e = T.apply(M, T.add(T.apply(b.M, J), b.T)), up = T.apply(M, T.apply(b.M, [0, 1, 0])), to = T.apply(T.transpose(b.M), [M[6], M[7], M[8]]), seen = (-Math.atan2(to[0], to[2]) * 180) / Math.PI, off = (f) => Math.abs(((((seen - f.yaw) % 360) + 540) % 360) - 180);
      let f = list[0]; for (const o of list) if (off(o) < off(f)) f = o;
      if (off(f) > 26) return null;
      const lean = (Math.atan2(up[0], up[1]) * 180) / Math.PI, angle = SOFT ? lean : Math.abs(lean) < UPRIGHT ? 0 : Math.round(lean / TILT) * TILT;
      const h = pose && pose.hair && SWAY && hasHair(g) ? T.apply(M, pose.hair).map((v) => v * SWAY * view.scale) : [0, 0], most = Math.max(1, view.scale * 0.05), step = SOFT ? Number : Math.round, sx = step(clamp(h[0], -most, most)), sy = step(clamp(-h[1], -most, most)), key = angle + ',' + sx + ',' + sy + ',' + view.scale;
      const how = { scale, angle, pivot: [f.x, f.y], inside: f.inside, tones: g.tones, sway: sx || sy ? { x: sx, y: sy, of: hairOf1(g, f) } : null }; let im;
      if (SOFT) { if (!f.ready || f.ready.scale !== scale) f.ready = Object.assign(T.cut(f.img, f.region, f.inside, scale), { scale }); im = T.swing(f.ready, how); } else if (!(im = f.small.get(key))) f.small.set(key, (im = T.miniature(f.img, f.region, how)));
      const front = off({ yaw: 0 }) < 80 ? 0.05 : 0; // the chin is always before the collar, as in the drawing: a face does not change when the chest moves
      const half = ((f.region[2] - f.region[0]) * scale) / 2, mid = im.pivot[0] + ((f.region[0] + f.region[2]) / 2 - f.x) * scale * Math.cos((angle * Math.PI) / 180);
      return { x: Math.round(view.x + e[0] * view.scale) - im.pivot[0], y: Math.round(view.y - (e[1] - deep * M[7] * 0.8) * view.scale) - im.pivot[1], // from above, the chin hides a part of the neck
        width: im.width, height: im.height, data: im.data, depth: (i, j) => e[2] + front + (M[7] * (im.pivot[1] - j)) / view.scale + deep * Math.sqrt(Math.max(0, 1 - ((i - mid) / half) ** 2)) };
    };
  };
  // a large picture needs finer paint, and not more points to move
  const SHAPE = SOFT ? Math.min(HEIGHT, 128) : HEIGHT, columns = Math.max(36, Math.ceil(SHAPE * (LOOK.flat ? 1.2 : 0.75))), make = (g, kind, s) => {
    const S = kind.slice(-1), U = g.r.U, arm = kind[0] === 'a', leg = kind[0] === 'l', over = U * (arm ? 0.019 : 0.013);
    const shape = arm ? { front: g.front.arm(S, over), back: g.back.arm(S, over), side: g.armSide(S), round: 2.3, sides: { [S]: 1 } }
      : leg ? { front: g.front.leg(S), back: g.back.leg(S), side: g.legSide(S), round: 2.3, sides: { [S]: 1 }, hidden: g.hidden, level: SOFT }
      : kind === 'head' ? { front: g.front.neck(s.wide || g.H), back: g.back.neck(s.wide || g.H), side: g.profile, round: 2.2, sides: { L: 1, R: 1 } }
      : { front: g.front.torso(over), back: g.back.torso(over), side: g.skirt, round: 2.7, sides: { L: 1, R: 1 }, hidden: g.hidden, level: SOFT && !g.robe, hem: g.robe && g.robe.hem, even: g.robe && g.robe.even, hemEdge: U * 0.009 };
    const o = Object.assign({ rig: g.rig, img: small(g), columns }, shape, s), px = (v) => v * g.H;
    o.from = s.fromY != null ? s.fromY : g.py(s.from); o.to = s.toY != null ? s.toY : g.py(s.to); o.capFrom = s.capFrom ? px(s.capFrom) : 0; o.capTo = s.capTo ? px(s.capTo) : 0;
    const tall = Math.abs(o.from - o.to) / g.H;
    o.rows = Math.max(2, Math.ceil(tall * SHAPE * 1.9)); if (SOFT) o.detail = detailOf(o.rows, columns, tall * HEIGHT * 2.2, HEIGHT * (arm || leg ? 0.9 : g.robe ? 2.6 : 2));
    if (leg && g.robe) o.paintY = (y) => Math.max(y, g.shown);
    return { mesh: T.attach(rig, T.tube(o), g.robe && kind === 'torso' ? 'robe' : kind), group: GROUP[kind], bone: BONE[kind] };
  };
  // what a hand can close around: the right one any weapon, the left one a staff
  const thickest = (staff) => Math.max(0, ...Object.values(items).filter((e) => e.kind === 'weapon' && e.staff === staff).map((e) => e.handle)), HANDLES = { weapon: thickest(false), staff: thickest(true) };
  /** The colours of the drawn hand: its back, its fingers and their ends, which a glove can leave bare. Each one: [line, shadow, middle, light]. */
  const inksOf = (g, S) => {
    small(g); const d = g.full.data, W = g.full.width, flesh = (c) => { const t = tone(c[0], c[1], c[2]); return Math.hypot(t[0] - st[0], t[1] - st[1]) < 0.085; };
    const band = (a, b) => { const all = []; for (const arm of [g.front.arm(S, 0), g.back.arm(S, 0), g.armSide(S)]) for (let y = Math.round(lerp(g.r.wrist, g.r.hand, a)); y <= lerp(g.r.wrist, g.r.hand, b); y++) { const e = arm(y); for (let x = Math.ceil(lerp(e[0], e[1], 0.12)); x <= lerp(e[0], e[1], 0.88); x++) { const i = (y * W + x) * 4; if (d[i + 3] >= 128) all.push([d[i], d[i + 1], d[i + 2], d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11]); } } return all; };
    const sum = (c) => c[0] + c[1] + c[2], inks = (l) => {
      if (!l.length) return [[40, 30, 30], [120, 90, 80], [170, 130, 110], [200, 160, 140]];
      // the hue that most of it has: a strap or a gold edge is not the colour of the hand
      const hue = (c) => tone(c[0], c[1], c[2]), h0 = median(l.map((c) => hue(c)[0])), h1 = median(l.map((c) => hue(c)[1])), off = (c) => Math.hypot(hue(c)[0] - h0, hue(c)[1] - h1), most1 = median(l.map(off)) * 1.25; l = l.filter((c) => off(c) <= most1);
      l.sort((p, q) => p[3] - q[3]); const mean = (from, to) => { const part = l.slice(Math.floor(l.length * from), Math.max(Math.floor(l.length * from) + 1, Math.ceil(l.length * to))); return [0, 1, 2].map((e) => part.reduce((s, c) => s + c[e], 0) / part.length); }, middle = mean(0.45, 0.72), low = mean(0.16, 0.34), deep = LOOK.flat ? 0.8 : 0.86, k = Math.min(1, (deep * sum(middle)) / sum(low)), shadow = low.map((v) => v * k), list = [shadow.map((v) => v * 0.45), shadow, middle, mean(0.82, 0.96)];
      return LOOK.flat ? list.map((c) => g.tones.colors[g.tones.of(...c)]) : list;
    };
    // leather has the hue of skin, but it is darker: where a part of the hand is bare, there are two heaps of tones with a gap between them
    const halves = (all) => {
      if (all.length < 9) return [all, all]; const l = all.map((c) => c[3]).sort((p, q) => p - q), total = l.reduce((p, q) => p + q, 0); let low = 0, best = 0, cut = 0;
      l.forEach((v, i) => { low += v; const n = i + 1, m = l.length - n; if (!m) return; const far = n * m * (low / n - (total - low) / m) ** 2; if (far > best) { best = far; cut = v; } });
      const dark = all.filter((c) => c[3] <= cut), light1 = all.filter((c) => c[3] > cut), mean = (q) => q.reduce((p, c) => p + c[3], 0) / q.length, two = light1.length && dark.length > all.length * 0.35 && light1.length > all.length * 0.12 && light1.filter(flesh).length > light1.length * 0.7 && mean(light1) > mean(dark) * 1.7;
      return two ? [dark, light1] : [all, all];
    };
    const back = halves(band(0.15, 0.5)), ends = halves(band(0.55, 0.92));
    return { palm: inks(back[0].length >= back[1].length ? back[0] : back[1]), finger: inks(ends[0]), tip: inks(ends[1]) };
  };
  /** Sizes of the hand of a sheet: see shape() in hand.js */
  const handOf = (g, S, radius) => {
    const k = S === 'L' ? 1 : -1, r = g.r, J = rig.joints.wrist, size = (arm, y) => { const e = arm(y); return (e[1] - e[0]) / g.H; }, at = (t) => lerp(r.wrist, r.hand, t), most = [0.35, 0.45, 0.55, 0.65].map((t) => size(g.armSide(S), at(t))).sort((a, b) => a - b), fat = bare(g) ? 1 : 1.03;
    const o = { side: k, wrist: [J[0] * k, J[1], J[2]], at: [Math.abs(rig.hand[0]) * k, rig.hand[1], rig.hand[2]], radius, wide: most[2] * fat * 0.9, deep: size(g.front.arm(S, 0), at(0.12)) * fat, broad: size(g.armSide(S), at(0.12)) * fat };
    if (!radius) { const more = clamp(rig.hand[1] - base.ty(base.r.hand) - hands.shape(o).out, 0, 0.014 * u); o.at[0] += (more * (o.at[0] - o.wrist[0])) / (J[1] - rig.hand[1]); o.at[1] -= more; } // an empty fist ends where the drawn hand ends
    return o;
  };
  const fistOf = (g, S, radius, open) => hands.fist(Object.assign(handOf(g, S, radius), { open, inks: once('inks:' + g.name + S, () => inksOf(g, S)), flat: LOOK.flat, pixels: HEIGHT, fine: Math.max(2, Math.ceil(HEIGHT / 100)) }));
  const LR = ['L', 'R'], bare = (g) => g === base, built = new Map(), once = (key, fn) => { let v = built.get(key); if (!v) built.set(key, (v = fn())); return v; };
  // can the hand close around each weapon? It is better to know it before the pictures are made
  for (const [name, e] of Object.entries(items)) {
    if (e.kind !== 'weapon') continue; const say = (text) => (notes.items = notes.items || []).push({ level: 'warning', code: 'grip', item: name, text, fix: 'Say where the hand holds it with "grip" (0 = point, 1 = other end).' });
    if (e.grips < 0.9) say('There is nothing to hold in a part of the place where the hand closes.');
    else if (e.handle > hands.shape(handOf(base, 'R', 1)).w * 1.9) say('The handle is so thick that the fingers do not close around it.');
  }
  // the glove and the boot of each set begin at another height: sleeves and trousers end there, and the body shows where there is a gap
  const wrist = base.ty(base.r.wrist) + 0.055 * u, low = 0.095 * u;
  const parts = {
    head: (g) => [make(g, 'head', { from: neck - 0.017 * u, to: neck + 0.022 * u, diagonal: diagonals(g) }), Object.assign(make(g, 'head', { from: neck - 0.017 * u, toY: g.topY + 1, capTo: 0.004, clampY: [g.topY + 1, 1e6], diagonal: diagonals(g) }), { stamp: faceOf(g) })],
    chest: (g, end) => {
      const body = make(g, 'torso', { from: g.hem, to: neck - 0.011 * u, capTo: 0.006 }), out = [g.robe ? Object.assign(body, { mesh: Object.assign(body.mesh, { lit: 0.06, fold: foldOf(body.mesh.paint[2]) }), pts: robeOf(body.mesh, rig) }) : body], sleeve = bare(g) ? end : Math.max(g.cut.gloves, end);
      if (!bare(g)) out.push(Object.assign(make(g, 'head', { wide: g.r.U * 0.06, from: neck - 0.02 * u, to: neck + 0.01 * u, grow: 0.06, drop: isSkin }), { bone: 'chest' }));
      for (const S of LR) out.push(make(g, 'arm.' + S, { from: sleeve - 0.006, toY: g.armTop(S), capTo: 0.0094 }));
      if (!bare(g) && end < g.cut.gloves - 0.004) for (const S of LR) out.push(make(base, 'arm.' + S, { from: end - 0.006, to: g.cut.gloves }));
      return out;
    },
    gloves: (g, end, held) => LR.flatMap((S) => {
      const arm = make(g, 'arm.' + S, { fromY: lerp(g.r.wrist, g.r.hand, 0.14), to: end, capFrom: 0.006, grow: bare(g) ? 0 : 0.03 }), joint = T.B['hand.' + S], closed = (pose) => !!pose.grip && pose.grip[S === 'R' ? 0 : 1] > (S === 'R' ? 0.5 : 0.95) /* the left one closes when it is there */, kindOf = (pose) => (pose.grip[2] ? 'staff' : 'weapon');
      arm.mesh.bone.forEach((b, i, all) => { if (b === joint) all[i] = T.B['fore.' + S]; }); // the cuff stays on the arm when the wrist bends: the hand has its own shape
      const fist = (radius, when, open) => fistOf(g, S, radius, open).map(({ name, mesh }) => ({ name, holds: radius > 0, mesh: T.attach(rig, mesh, (name === 'palm' ? 'hand.' : 'grip.') + S), group: GROUP['arm.' + S], bone: 'hand.' + S, when }));
      const kinds = (S === 'R' ? ['weapon', 'staff'] : ['staff']).filter((k) => held[k]); // around a sword and around a staff: each one as thick as it is
      const free = (pose) => !closed(pose) || !kinds.includes(kindOf(pose)), stage = (pose) => { const v = pose.open ? pose.open[S === 'R' ? 0 : 1] : 0; return v < 0.2 ? 0 : v < 0.7 ? 1 : 2; }; // a fist, half open and open
      return [arm, ...[0, 0.5, 1].flatMap((open, i) => fist(0, (pose) => free(pose) && stage(pose) === i, open)), ...kinds.flatMap((k) => fist(held[k], (pose) => closed(pose) && kindOf(pose) === k))];
    }),
    legs: (g, end) => {
      if (g.robe && !base.robe) g = base; // the drawing does not show these legs: the body has them
      const stop = bare(g) ? end : Math.max(g.cut.boots, end), line = g.py(g.cut.boots + 0.006), out = LR.map((S) => make(g, 'leg.' + S, { from: Math.min(stop, end) - 0.025, to: rig.joints.hip[1], clampY: bare(g) ? null : [g.py(g.hem - 0.013), 1e6], grow: -0.02, paintY: bare(g) ? null : (y) => Math.min(y, line) }));
      return out;
    },
    boots: (g, end) => LR.map((S) => make(g, 'leg.' + S, { fromY: g.r.base + 1, to: end, grow: bare(g) ? 0 : 0.03 })),
  };
  /** A leg that is covered by a robe: it lies deeper, so that nothing of it passes through the cloth, and what is always covered is left out. */
  const under = (p) => {
    const pos = p.mesh.pos, near = new Float32Array(pos.length / 3), paint = p.mesh.paint.map((q) => q.slice()), F = p.mesh.fine, N = p.mesh.columns;
    for (let i = 0; i < near.length; i++) { const y = pos[i * 3 + 1] / u; near[i] = lerp(0.35, 1, smooth(0.1, 0.26, y)); if (!F && y > 0.37) for (const q of paint) q[i * 4 + 3] = 0; }
    if (F) for (let r = 0; r <= F.rows; r++) { const k = r / F.down, a = Math.floor(k), y = lerp(pos[a * N * 3 + 1], pos[Math.min(a + 1, p.mesh.rows) * N * 3 + 1], k - a) / u; if (y > 0.37) for (const q of paint) for (let j = 0; j < F.columns; j++) q[(r * F.columns + j) * 4 + 3] = 0; }
    return Object.assign({}, p, { mesh: Object.assign({}, p.mesh, { near, paint }), bias: -0.14 * u });
  };
  const sheetOf = (name) => pick(sheets, name, 'set');
  /** Parts of an outfit, by slot: { head, chest, gloves, legs, boots: name of a set, items: [names] }. What is missing is the body. */
  const dress = (o) => {
    const unknown = Object.keys(o || {}).filter((k) => !SLOTS.includes(k) && k !== 'items' && k !== 'set');
    if (unknown.length) throw new Error('Unknown slot: ' + unknown.join(', ') + ' (have set, ' + SLOTS.join(', ') + ', items)');
    const want = Object.fromEntries(SLOTS.map((k) => [k, (o && (o[k] || o.set)) || 'body'])), out = {};
    const chest = sheetOf(want.chest), gloves = sheetOf(want.gloves), legs = sheetOf(want.legs), boots = sheetOf(want.boots);
    const glove = bare(gloves) ? (bare(chest) ? wrist : chest.cut.gloves) : gloves.cut.gloves, boot = bare(boots) ? (bare(legs) ? low * 2.2 : legs.cut.boots) : boots.cut.boots;
    const ends = { chest: glove, gloves: glove, legs: boot, boots: boot };
    const used = ((o && o.items) || []).map((n) => [n, pick(items, n, 'item')]), hip = used.filter((e) => e[1].kind === 'hip').map((e) => e[1]), [w, sh] = ['weapon', 'shield'].map((kind) => { const all = used.filter((e) => e[1].kind === kind); if (all.length > 1) throw new Error('An outfit has room for one ' + kind + ', and here are ' + all.map((e) => e[0]).join(' and ')); return all[0]; });
    const held = w ? { [w[1].staff ? 'staff' : 'weapon']: w[1].handle } : HANDLES;
    for (const k of SLOTS) out[k] = once(k + ':' + want[k] + ':' + (ends[k] || 0).toFixed(4) + (k === 'gloves' ? JSON.stringify(held) : ''), () => parts[k](sheetOf(want[k]), ends[k], held));
    if (chest.robe) for (const k of ['legs', 'boots']) out[k] = once(k + ':under:' + want[k] + ':' + ends[k].toFixed(4), () => out[k].map(under));
    for (const [n, e] of used) out['item:' + n] = once('item:' + n + ':' + hip.length, () => e.build(HEIGHT, { hip }));
    const inked = LOOK.flat ? once('tones:' + JSON.stringify(want) + used.map((e) => e[0]), () => T.tones([...new Map(SLOTS.map((k) => (small(sheetOf(want[k])), sheetOf(want[k]).tones)).concat(used.map((e) => e[1].object.tones)).flatMap((t) => t.colors).map((c) => [c.join(), c])).values()])) : null;
    return { slots: out, parts: Object.values(out).flat(), girth: w && w[1].staff ? once('girth:' + want.chest + ':' + want.legs, () => T.girth(rig, out.chest.slice(0, 1).map((q) => q.mesh), out.legs.map((q) => q.mesh))) : null, wide: once('wide:' + want.chest, () => wideOf([want.chest])), weapon: w ? w[1] : null, shield: sh ? sh[1] : null, tones: inked };
  };

  // the size of the body alone, whatever it wears: the arms go around it in the same way in every layer
  let around; Object.defineProperty(rig, 'body', { get: () => around || (around = (() => { const d = dress({}).slots; return T.girth(rig, d.chest.slice(0, 1).map((q) => q.mesh), d.legs.map((q) => q.mesh), true); })()) });

  // room for the longest weapon in any direction; the sheets are cut to what is really used
  const reach = Math.max(0.57, ...Object.values(items).map((e) => e.length || 0)), ABOVE = 1.24 + reach, SIZE = 2 * Math.ceil((HEIGHT * Math.max(1.4 + 2 * reach, ABOVE + 0.74 + 0.94 * reach)) / 2) /* even: the anchor is a whole pixel */, GROUND = Math.round(HEIGHT * ABOVE);
  const camera = (view) => (typeof view === 'number' ? view : pick(VIEWS, view == null ? 'rpg' : view, 'view'));
  // the body without equipment says how high the ground is, so that a figure and its separate layers always lie in the same place
  const groundOf = (pose, yaw, pitch, bent) => T.place(dress({}).parts, { rig, pose, yaw, pitch, height: HEIGHT, size: SIZE, ground: GROUND, bent }).low;
  const SAMPLES = SOFT ? { soft: true, ss: HEIGHT > 320 ? 2 : 3 } : {};
  const shoot = (d, pose, yaw, pitch) => T.frame(d.parts, { rig, pose, yaw, pitch, height: HEIGHT, size: SIZE, ground: GROUND, low: pose.footL || pose.footR ? null : groundOf(pose, yaw, pitch), tones: d.tones, ...SAMPLES });
  const look = (o) => Object.assign({ colors: SOFT ? 0 : 64, line: [22, 17, 20] }, SOFT ? { width: Math.max(0.75, HEIGHT / 256), skin: [GROUP.head, GROUP.torso] } : {}, LOOK.style, o && o.style);
  /** The finished picture of a frame, with its lines and, when there is a palette, only its colours. */
  const done = (fr, style, pal) => { const im = T.finish(fr, style); if (pal) T.limit(im, pal); return LOOK.flat ? T.tidy(im, fr) : im; };
  /** The colours of a figure. A third of them is for the head: a face is small, and alone it would lose its colours to the clothes. */
  const paletteOf = (d, pitch, style) => {
    if (d.tones) return d.tones.colors.concat(style.line ? [style.line] : []);
    if (!style.colors) return null; // all the colours of the drawing
    const all = [0, 45, 90, 180, 270].map((y) => { const fr = shoot(d, motions.STAND, y, pitch); return [T.finish(fr, { line: null }), fr.exact]; }), n = style.colors - 1, part = (want) => all.map(([im, exact]) => { const data = im.data.slice(); for (let q = 0; q < SIZE * SIZE; q++) if (!!(exact && exact[q]) !== want) data[q * 4 + 3] = 0; return { width: SIZE, height: SIZE, data }; });
    const head = T.palette(part(true), Math.round(n * 0.34));
    return head.concat(T.palette(part(false), n - head.length), style.line ? [style.line] : []);
  };
  const canvasOf = (img) => { const c = new Canvas(img.width, img.height, { mode: 'pixel' }); c.data.set(img.data); return c; };
  /** Half of the width near the ground, in the lengths of the feet: a staff stands beside it. */
  const wideOf = (names) => Math.max(...names.map((n) => { const g = sheetOf(n); if (!g.robe) return rig.joints.ankle[0] * 0.7 + 0.045; const e = g.front.torso(0)(g.py(g.hem + 0.02)); return (e[1] - e[0]) / 2 / g.H; })) / (rig.stride || 1);
  /** What the figure holds: some movements are different with a weapon or a shield. */
  const hasOf = (d) => ({ weapon: !!d.weapon, shield: !!d.shield, staff: !!d.weapon && d.weapon.staff && d.weapon.below, girth: d.girth, wide: d.wide });
  /** The names of the files are made of these names: two of them must never give the same file. */
  const names1 = [...Object.keys(spec.motions || {}), ...Object.keys(spec.sets || {}), ...Object.keys(items)], odd1 = names1.find((n) => !n || /[\\/:*?"<>|@+\u0000-\u001f]/.test(n));
  if (odd1 !== undefined) throw new Error('The name "' + odd1 + '" cannot be a part of the name of a file: use letters, numbers, "-" and "_"');
  if (names1.some((n) => n.includes('_'))) {
    const files = new Map(), ids = ['', ...Object.keys(sheets).flatMap((n) => SLOTS.map((k) => k + '_' + n + '_')), ...Object.keys(items).map((n) => 'item_' + n + '_')], pages = ['', ...Array.from({ length: 8 }, (_, i) => '_p' + (i + 2))];
    for (const id of ids) for (const a of Object.keys(Object.assign({}, motions.MOTIONS, spec.motions))) for (const k of ['', '_weapon', '_shield', '_staff', '_weapon_shield', '_staff_shield']) for (const e of ['', '_fx', '_over']) for (const n of pages) {
      const file = id + a + k + e + n, old = files.get(file);
      if (old) { const [x, y] = old[1] === a ? [old[0], id].map((v) => v.slice(0, -1)) : [old[1], a]; throw new Error('The names "' + x + '" and "' + y + '" give two pictures the same file name, ' + file + '.png: change one of them'); }
      files.set(file, [id, a]);
    }
  }
  const table = Object.assign({}, motions.MOTIONS, spec.motions), moves = {}, move = (n) => moves[n] || (moves[n] = motions.motion(pick(table, n, 'animation'), n));
  // a movement of one's own can ask for what a wrist cannot do: the forge keeps the wrist whole, and says where
  const held1 = Object.entries(items).filter((e) => e[1].kind === 'weapon' && !e[1].staff), moment = (def) => [...new Set([].concat(...[def.keys, ...[].concat(def.by || []).map((e) => e.keys)].map((l) => (l || []).map((k) => k[0])), Array.from({ length: 61 }, (_, i) => i / 60)))].sort((a, b) => a - b);
  if (held1.length) for (const [n, def] of Object.entries(spec.motions || {})) {
    const m = move(n), times = moment(def); let worst = 0, when = 0;
    for (const yaw of [0].concat(...[].concat(def.by || []).map((e) => e.yaws))) for (const t of times) { const a = T.missed(rig, m.at(t, yaw, { weapon: true })); if (a > worst + 0.5) { worst = a; when = t; } }
    if (worst > 15) (notes.motions = notes.motions || []).push({ level: 'warning', code: 'wrist', motion: n, text: 'at ' + when.toFixed(2) + ' the blade points where no wrist can turn it, so it stays ' + Math.round(worst) + ' degrees away.', fix: 'Move the arm with "armR" so that the forearm follows the blade, or change "blade".' });
  }
  // on the way, a blade is carried and not dragged; in a blow of one's own it can come near the ground, but not into it
  for (const [name, e] of held1) for (const n of Object.keys(table)) {
    const m = move(n), mine = own(spec.motions || {}, n); if (!m.way && !mine) continue;
    const least = Math.min(...Array.from({ length: 24 }, (_, i) => { const p = m.at(i / 24, 0, { weapon: true }), b = T.posed(rig, p)[T.B.tool]; return (m.way || p.blade) && (p.footL || p.footR) ? T.add(T.apply(b.M, e.tip), b.T)[1] + (p.y || 0) : 1; }));
    if (least < (m.way ? 0.02 : -0.03)) (notes.items = notes.items || []).push({ level: 'warning', code: 'ground', item: name, text: 'Its point goes ' + (m.way ? 'along' : 'into') + ' the ground in the movement "' + n + '".', fix: 'Use a smaller "length"' + (mine ? ', or raise the point with "blade" in this movement.' : ', or say "staff": true for a long weapon that is carried upright.') });
  }

  /** One picture: { outfit, animation, time: 0 to 1, direction, view } */
  const still = (o) => {
    const s = Object.assign({ outfit: {}, animation: 'idle', time: 0, direction: 's', view: 'rpg' }, o), d = dress(s.outfit), a = move(s.animation), yaw = typeof s.direction === 'number' ? s.direction : pick(YAW, s.direction, 'direction'), pitch = camera(s.view), style = look(s);
    const pose = s.pose ? Object.assign({ grip: [d.weapon ? 1 : 0, 0, d.weapon && d.weapon.staff ? 1 : 0] }, motions.whole(s.pose)) : a.at(s.time, yaw, hasOf(d));
    const pal = paletteOf(d, pitch, style);
    return canvasOf(done(shoot(d, pose, yaw, pitch), style, pal));
  };

  /** Effects at a time of the movement, on a picture of the same size; what the figure covers is already left out. */
  const effectsOf = (d, a, t, yaw, pitch, colors, fr, has = hasOf(d)) => {
    const P = a.effects, out = new Canvas(SIZE, SIZE, { mode: 'pixel' });
    if (!P) return out;
    const place = (v) => T.place(d.parts, { rig, pose: a.at(v, yaw, has), yaw, pitch, height: HEIGHT, size: SIZE, ground: GROUND, bones: true }), w = d.weapon, mid = (k) => w.heel.map((v, e) => lerp(v, w.tip[e], k)), S = HEIGHT;
    const ahead = (z) => (x, y, depth) => { const o = y * SIZE + x; return fr.group[o] < 0 || fr.depth[o] < (z == null ? depth : z) + 0.02; };
    const kept = (name, e) => { const key = name + JSON.stringify(e); return once('fx:' + key, () => fx.effect(name, Object.assign({ smooth: SOFT }, e))); };
    const put = (im, x, y, keep) => { x = Math.round(x - im.width / 2); y = Math.round(y - im.height / 2); for (let j = 0; j < im.height; j++) for (let q = 0; q < im.width; q++) { const k = (j * im.width + q) * 4, X = x + q, Y = y + j; if (!im.data[k + 3] || X < 0 || Y < 0 || X >= SIZE || Y >= SIZE || (keep && !keep(X, Y))) continue; blend(out.data, (Y * SIZE + X) * 4, im.data, k); } };
    // age of an effect that lasts some milliseconds: 0 to 1, or null
    const age = (from, life) => { const v = ((t - from) * a.duration) / life; return v >= -1e-6 && v < 1 ? Math.max(0, v) : null; }, full = { width: SIZE, height: SIZE, colors: colors.blade, keep: ahead(null), smooth: SOFT }, N = 12;
    if (w && P.trail) {
      const [t0, t1] = P.trail, long = 125 / a.duration, from = Math.max(t0, t - long), to = Math.min(t, t1);
      if (to - from > 0.01) { const path = []; for (let k = 0; k <= 18; k++) { const s = place(lerp(from, to, k / 18)); path.push([s.point('tool', w.staff ? mid(0.62) : w.heel), s.point('tool', w.tip)]); } put(fx.trail(path, full), SIZE / 2, SIZE / 2); }
    }
    if (w && P.pierce != null) { const v = age(P.pierce, 150); if (v != null) { const s = place(P.pierce + 0.02), p = s.point('tool', mid(-0.4)), q = s.point('tool', mid(1.45)); put(fx.pierce(p, q, v, Object.assign({ thick: S * 0.03 }, full)), SIZE / 2, SIZE / 2); } }
    if (P.hit && (P.hit.on === 'shield' ? d.shield : w)) { const h = P.hit, v = age(h.time, 330); if (v != null) { const o = place(h.time), p = h.on === 'shield' ? o.seen(d.shield.middle(o.bones)) : o.point('tool', mid(h.at)), e = kept('impact', { size: Math.max(16, Math.round(S * h.size)), frames: N, colors: colors.hit, sparks: h.sparks, tilt: h.tilt, seed: 5 }); put(e.frames[Math.floor(v * N)], p[0], p[1]); } }
    for (const [s0, D] of P.steps || []) {
      const since = a.loop ? t - s0 - Math.floor(t - s0) : t - s0, v = (since * a.duration) / 330, size = Math.max(16, Math.round(S * 0.41));
      if (v < 0 || v >= 1) continue;
      const J = rig.joints.ankle, p = place(s0).point('foot.' + D, [J[0] * (D === 'L' ? 1 : -1), 0, J[2]]), M = T.camera(yaw, pitch), back = a.way * (rig.stride || 1) * since * S; // the dust stays on the ground while the figure goes on
      put(kept('dust', { size, frames: N, puffs: 6, seed: s0 * 10 + 3, colors: colors.ground }).frames[Math.floor(v * N)], p[0] - M[2] * back, p[1] + M[5] * back - size * 0.3, ahead(p[2] - 0.1));
    }
    if (P.fall != null) { const v = age(P.fall, 400); if (v != null) { const size = Math.round(S * 0.85), p = place(Math.min(1, P.fall + 0.05)).point('chest', [0, lerp(rig.joints.hips[1], rig.joints.neck[1], 0.45), 0]); put(kept('dust', { size, frames: N, puffs: 12, seed: 9, colors: colors.ground }).frames[Math.floor(v * N)], p[0], p[1] - size * 0.24, ahead(p[2] - 0.05)); } }
    return out;
  };

  /** What a picture of the whole frame has: { x, y, w, h, data }, or null when it is empty. */
  const trim = (im) => {
    const d = im.data, W = im.width, f = im.box || [0, 0, W - 1, im.height - 1], b = [W, W, -1, -1];
    for (let y = f[1]; y <= f[3]; y++) for (let x = f[0]; x <= f[2]; x++) if (d[(y * W + x) * 4 + 3]) { if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y < b[1]) b[1] = y; if (y > b[3]) b[3] = y; }
    if (b[2] < 0) return null;
    const w = b[2] - b[0] + 1, h = b[3] - b[1] + 1, out = { x: b[0], y: b[1], w, h, data: new Uint8ClampedArray(w * h * 4) };
    for (let y = 0; y < h; y++) { const k = ((y + b[1]) * W + b[0]) * 4; out.data.set(d.subarray(k, k + w * 4), y * w * 4); }
    return out;
  };
  /**
   * The frames of a file without the empty space around them, each one once: { pages: [Canvas], rects }. rects has an entry for each frame, one direction
   * after the other: [page, x, y, width, height, left, top], where left and top go from the anchor to the corner of the frame; null is an empty frame.
   */
  const packed = (dirs, pad, max) => {
    const all = dirs.flatMap((e) => e.frames), seen = new Map(), one = [], at = all.map((c) => {
      if (!c) return -1;
      let n = c.w * 31 + c.h; for (let i = 0; i < c.data.length; i += 4) n = (Math.imul(n, 16777619) ^ (c.data[i] | (c.data[i + 1] << 8) | (c.data[i + 2] << 16) | (c.data[i + 3] << 24))) | 0;
      const same = seen.get(n) || seen.set(n, []).get(n), old = same.find((e) => e.c.w === c.w && e.c.h === c.h && e.c.data.every((v, i) => v === c.data[i])); if (old) return old.id;
      const e = { c, id: one.length, w: c.w + pad * 2, h: c.h + pad * 2 }; same.push(e); one.push(e); return e.id;
    });
    const tall = one.slice().sort((a, b) => b.h - a.h || b.w - a.w || a.id - b.id);
    const widest = Math.max(...one.map((e) => e.w)), side = Math.sqrt(one.reduce((n, e) => n + e.w * e.h, 0));
    const shelves = (W) => { // the highest first, side by side
      const r = { W, place: [], sizes: [] }; let x = 0, y = 0, h = 0, page = 0, w = 0; const end = () => { if (h) r.sizes.push([w, y + h]); };
      for (const e of tall) { if (x && x + e.w > W) { x = 0; y += h; h = 0; } if (y && y + e.h > max) { r.sizes.push([w, y]); page++; x = y = h = w = 0; } r.place[e.id] = [page, x, y]; x += e.w; h = Math.max(h, e.h); w = Math.max(w, x); }
      end(); r.area = r.sizes.reduce((n, s) => n + s[0] * s[1], 0); return r;
    };
    let best = null; for (let k = 0.7; k <= 1.9; k += 0.06) { const r = shelves(Math.min(Math.max(widest, Math.round(side * k)), Math.max(widest, max))); if (!best || r.sizes.length < best.sizes.length || (r.sizes.length === best.sizes.length && r.area < best.area)) best = r; }
    const pages = best.sizes.map(([w, h]) => new Canvas(w, h, { mode: 'pixel' }));
    for (const e of one) { const [n, x, y] = best.place[e.id], out = pages[n]; for (let j = 0; j < e.c.h; j++) out.data.set(e.c.data.subarray(j * e.c.w * 4, (j + 1) * e.c.w * 4), ((y + pad + j) * out.width + x + pad) * 4); }
    return { pages, rects: all.map((c, i) => (c ? [...best.place[at[i]], c.w + pad * 2, c.h + pad * 2, c.x - pad - SIZE / 2, c.y - pad - GROUND] : null)) };
  };
  /**
   * Put the frames together. list: [{ file, animation, frames: [trimmed] }], one entry for each direction. Each file has a cell as small as its largest
   * frame. A sheet wider than maxSize goes on in the next row, and one that is taller goes on in another file: frame i of the direction number r is in
   * pages[floor(r / turns)], in the column i % columns and in the row (r % turns) * lines + floor(i / columns).
   * With p.s.pack there is no grid: see packed().
   * Returns { files, sheets: Map of file -> { file, cell, anchor, columns, lines, pages?, turns? } or { file, rects, pages? }, warnings }.
   */
  const assemble = (list, p) => {
    const files = {}, sheets = new Map(), warnings = new Set(), pad = p.s.padding, sets = new Map(), max = p.s.maxSize;
    for (const e of list) { if (!sets.has(e.file)) sets.set(e.file, []); sets.get(e.file).push(e); }
    for (const [file, dirs] of sets) {
      const count = dirs[0].frames.length, b = [SIZE, SIZE, -1, -1];
      for (const e of dirs) for (const c of e.frames) if (c) { b[0] = Math.min(b[0], c.x); b[1] = Math.min(b[1], c.y); b[2] = Math.max(b[2], c.x + c.w - 1); b[3] = Math.max(b[3], c.y + c.h - 1); }
      if (b[2] < 0) continue;
      if (p.cut.has(dirs[0].animation)) warnings.add('The animation "' + dirs[0].animation + '" leaves the space of the picture and was cut: use smaller values for root, or a shorter weapon.');
      const big = (page, im) => { if (Math.max(im.width, im.height) > max) warnings.add(page + ' is ' + im.width + 'x' + im.height + ', more than ' + max + ' pixels: some devices cannot load it. Use a smaller height' + (p.s.pack ? '.' : ' or fps, or "pack": true.')); }, named = (n) => (n ? file.replace(/\.png$/, '_p' + (n + 1) + '.png') : file);
      if (p.s.pack) {
        const r = packed(dirs, pad, max), pages = r.pages.map((im, n) => { files[named(n)] = im; big(named(n), im); return named(n); });
        sheets.set(file, Object.assign({ file }, pages.length > 1 ? { pages } : {}, { rects: r.rects })); continue;
      }
      const x0 = b[0] - pad, y0 = b[1] - pad, w = b[2] - b[0] + 1 + pad * 2, h = b[3] - b[1] + 1 + pad * 2, columns = Math.max(1, Math.min(count, Math.floor(max / w))), lines = Math.ceil(count / columns), turns = Math.max(1, Math.min(dirs.length, Math.floor(max / (h * lines)))), pages = [];
      for (let r0 = 0; r0 < dirs.length; r0 += turns) {
        const mine = dirs.slice(r0, r0 + turns), out = new Canvas(w * columns, h * lines * mine.length, { mode: 'pixel' }), page = named(pages.length);
        mine.forEach((e, r) => e.frames.forEach((c, i) => { if (!c) return; const X = (i % columns) * w + c.x - x0, Y = (r * lines + Math.floor(i / columns)) * h + c.y - y0; for (let y = 0; y < c.h; y++) out.data.set(c.data.subarray(y * c.w * 4, (y + 1) * c.w * 4), ((Y + y) * out.width + X) * 4); }));
        big(page, out); files[page] = out; pages.push(page);
      }
      sheets.set(file, Object.assign({ file, cell: [w, h], anchor: [SIZE / 2 - x0, GROUND - y0], columns, lines }, pages.length > 1 ? { pages, turns } : {}));
    }
    return { files, sheets, warnings: [...warnings] };
  };
  /** The names of the movements that render() and layers() make with these options. A figure without a shield has no use for "block". */
  const movements = (o, forLayers) => {
    if (o && o.animations !== undefined) return list1(o.animations, 'animations');
    const held = forLayers ? Object.values(items) : ((o && o.outfit && o.outfit.items) || []).map((n) => pick(items, n, 'item'));
    return Object.keys(table).filter((n) => n !== 'block' || (spec.motions && spec.motions.block) || held.some((e) => e.kind === 'shield'));
  };
  /** A list of names, with something in it and without the same name twice. */
  const list1 = (v, what) => {
    if (!Array.isArray(v) || !v.length) throw new Error(what + ' needs a list with one name or more, like ["' + (what === 'animations' ? 'idle' : 's') + '"]');
    const twice = v.find((n, i) => v.indexOf(n) !== i); if (twice !== undefined) throw new Error(what + ' has "' + twice + '" twice');
    return v;
  };
  const plan = (o, more) => {
    const s = Object.assign({ view: 'rpg', effects: true, fps: 20, padding: 1, maxSize: 4096 }, o), known = ['name', 'view', 'directions', 'animations', 'fps', 'style', 'padding', 'maxSize', 'pack'].concat(more), odd1 = Object.keys(o || {}).filter((k) => !known.includes(k));
    if (odd1.length) throw new Error('Unknown option: ' + odd1.join(', ') + ' (have ' + known.join(', ') + ')');
    const pitch = camera(s.view), dirs = Array.isArray(s.directions) ? list1(s.directions, 'directions') : pick(DIRECTIONS, s.directions == null ? (s.view === 'side' ? 2 : 8) : s.directions, 'number of directions'), names = movements(s, more.includes('sets'));
    if (!(s.fps >= 4 && s.fps <= 60)) throw new Error('fps must be from 4 to 60, got ' + s.fps);
    return { s, pitch, dirs, cut: new Set() /* movements that leave the space of the picture */, yaws: dirs.map((d) => pick(YAW, d, 'direction')), anims: names.map((n) => Object.assign({}, move(n), move(n).frames(s.fps))), colors: Object.assign({ blade: 'steel', hit: 'ember', ground: 'dust' }, s.colors), style: look(s) };
  };
  /** How many pixels the ground goes in a second, in each direction: a figure that moves with this speed does not slide on its feet. */
  const moveOf = (p, a) => {
    if (!a.way) return {};
    const v = (a.way * (rig.stride || 1) * HEIGHT) / ((a.count * a.ms) / 1000), round = (q) => Math.round(q * 10) / 10 || 0;
    return { move: Object.fromEntries(p.dirs.map((dir, i) => { const M = T.camera(p.yaws[i], p.pitch); return [dir, [round(M[2] * v), round(-M[5] * v)]]; })) };
  };
  /** When and where the blow lands, from the anchor, in each direction: the place for an effect of the game. */
  const eventOf = (p, a, d, has) => {
    if (!a.event) return {};
    const W = d.weapon, ev = (a.staff && W && W.staff && a.staff.event) || a.event, { at } = ev, frame = a.times.reduce((best, t, i) => (Math.abs(t - ev.time) < Math.abs(a.times[best] - ev.time) ? i : best), 0), time = a.times[frame], J = rig.joints.wrist, right = at !== 'hand.L' && at !== 'shield', palm = [J[0] * (right ? -1 : 1), J[1] - 0.045 * rig.unit, J[2]], spot = at === 'weapon' && W ? W.heel.map((v, e) => lerp(v, W.tip[e], ev.along == null ? (W.staff ? 0.95 : 0.7) : ev.along)) : palm;
    const points = Object.fromEntries(p.dirs.map((dir, i) => { const e = T.place(d.parts, { rig, pose: a.at(time, p.yaws[i], has), yaw: p.yaws[i], pitch: p.pitch, height: HEIGHT, size: SIZE, ground: GROUND, bones: true }), q = at === 'shield' && d.shield ? e.seen(d.shield.middle(e.bones)) : e.point(!right ? 'hand.L' : at === 'weapon' ? 'tool' : 'hand.R', spot); return [dir, [Math.round(q[0] - SIZE / 2), Math.round(q[1] - GROUND)]]; }));
    return { event: { frame, points } };
  };
  const manifest = (p, more) => Object.assign({ height: HEIGHT, smooth: SOFT, view: typeof p.s.view === 'number' ? p.pitch : p.s.view, directions: p.dirs, animations: Object.fromEntries(p.anims.map((a) => [a.name, Object.assign({ frames: a.count, ms: a.ms, loop: a.loop }, moveOf(p, a))])) }, more);

  /**
   * Sprite sheets of an outfit. o: { outfit, name='figure', view: side, rpg, isometric or degrees, directions: 1, 2, 4, 8 or a list, animations: [names],
   * fps=20: more frames for a second make the movement smoother and the sheets larger, effects=true, colors: { blade, hit, ground }, style: { colors=64, line },
   * padding=1, maxSize=4096, pack=false: without a grid, and without empty space } -> { files: { 'name_attack.png': Canvas, 'name_attack_fx.png': Canvas }, manifest, warnings }
   */
  const render = (o) => {
    const p = plan(o, ['outfit', 'effects', 'colors']), d = dress(p.s.outfit), name = p.s.name || 'figure', pal = paletteOf(d, p.pitch, p.style), list = [];
    for (const a of p.anims) p.yaws.forEach((yaw) => {
      const body = { file: name + '_' + a.name + '.png', animation: a.name, frames: [] }, extra = { file: name + '_' + a.name + '_fx.png', animation: a.name, frames: [] }, fx1 = p.s.effects && a.effects;
      list.push(body); if (fx1) list.push(extra);
      for (const t of a.times) { const fr = shoot(d, a.at(t, yaw, hasOf(d)), yaw, p.pitch); if (fr.cut) p.cut.add(a.name); body.frames.push(trim(done(fr, p.style, pal))); if (fx1) extra.frames.push(trim(effectsOf(d, a, t, yaw, p.pitch, p.colors, fr))); }
    });
    const made = assemble(list, p), info = manifest(p, { name, outfit: p.s.outfit || {} });
    for (const a of p.anims) { const extra = made.sheets.get(name + '_' + a.name + '_fx.png'); Object.assign(info.animations[a.name], made.sheets.get(name + '_' + a.name + '.png'), eventOf(p, a, d, hasOf(d)), extra ? { effects: extra } : {}); }
    return { files: made.files, manifest: info, warnings: made.warnings };
  };

  /** Picture of one piece alone, in the middle of size x size pixels, for a drop on the ground or an inventory. outfit: { chest: 'iron' } or { items: ['sword'] } */
  const icon = (outfit, size = SOFT ? 96 : 48) => {
    if (!(size >= 16 && size <= 256)) throw new Error('An icon must have from 16 to 256 pixels, got ' + size);
    return SOFT ? fx.reduce(draft(outfit, size * 3, 3), 3) : draft(outfit, size, 1);
  };
  const draft = (outfit, size, line) => {
    const [slot, name] = outfit.items ? ['item', outfit.items[0]] : Object.entries(outfit)[0] || [], room = size - 4 * line, style = look(), list = [], out = new Canvas(size, size, { mode: 'pixel' });
    if (slot === 'item') {
      const { object: o } = pick(items, name, 'item'), [x0, y0, x1, y1] = o.box, w = x1 - x0, h = y1 - y0, angle = h > w * 2.2 ? 45 : 0, c = Math.SQRT1_2; // what is long lies across the picture
      const im = T.miniature(o.full, o.box, { scale: room / (angle ? (w + h) * c : Math.max(w, h)), angle, pivot: [(x0 + x1) / 2, (y0 + y1) / 2], tones: o.tones });
      list.push(trim(im));
    } else if (slot === 'head') { // an empty helmet: nobody is in it
      const g = sheetOf(name), f = (small(g), faces(g)[0]), [x0, y0, x1, y1] = f.region, img = { width: f.img.width, height: f.img.height, data: f.img.data.slice() };
      if (!hasHair(g)) { hairOf1(g, f); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = (y * img.width + x) * 4, e = img.data; if (e[k + 3] >= 128 && (f.skin.has(x, y) || isSkin(e[k], e[k + 1], e[k + 2]))) e.set([30, 26, 34], k); } }
      list.push(trim(T.miniature(img, f.region, { scale: room / (Math.max(x1 - x0, y1 - y0) + 1), angle: 0, pivot: [(x0 + x1) / 2, (y0 + y1) / 2], inside: f.inside, tones: g.tones })));
    } else {
      if (!SLOTS.includes(slot)) throw new Error('Unknown slot: ' + slot + ' (have ' + SLOTS.join(', ') + ', items)');
      const g = sheetOf(name), hands = slot === 'gloves', see = hands ? (small(g), (k) => ['R', 'L'].map((S) => {
        // the gloves as they are drawn in the front view, upright; of a bracer only what is not the hand
        const arm = g.front.arm(S, 0), d = g.full.data, W = g.full.width, top = Math.round(g.py(g.cut.gloves)), hand = (y) => { const [a, b] = arm(y); let n = 0; for (let x = Math.ceil(a); x <= b; x++) { const q = (y * W + x) * 4; if (d[q] + d[q + 1] + d[q + 2] > (skin[0] + skin[1] + skin[2]) * 0.65 && isSkin(d[q], d[q + 1], d[q + 2])) n++; } return n / (b - a + 1); }; // leather has the hue of skin, but it is darker
        let low = Math.round(g.r.hand), bareRows = 0; for (let y = Math.round(g.r.wrist); y < low; y++) if (hand(y) > 0.5) bareRows++;
        if (bareRows > (low - g.r.wrist) * 0.4) { low = top + 2; while (low < g.r.hand && hand(low) <= 0.5) low++; }
        const mid = (y) => { const [a, b] = arm(y); return (a + b) / 2; }, lo = Math.round(lerp(top, low, 0.75)), edge = []; for (let y = top; y <= low; y++) edge.push(arm(y)); const x0 = Math.floor(Math.min(...edge.map((e) => e[0]))), x1 = Math.ceil(Math.max(...edge.map((e) => e[1])));
        return trim(T.miniature(g.full, [x0, top, x1, low], { scale: k * HEIGHT / g.H, angle: (Math.atan2(mid(lo) - mid(top), lo - top) * 180) / Math.PI, pivot: [(x0 + x1) / 2, (top + low) / 2], inside: (x, y) => { const e = edge[y - top]; return !!e && x >= e[0] && x <= e[1]; }, tones: g.tones }));
      })) : (k) => {
        const d = dress(whole(slot, name)), height = HEIGHT * k, S = Math.ceil(height * 1.3) * 2, fr = T.frame(d.slots[slot], { rig, pose: motions.STAND, yaw: 25, pitch: 12, height, size: S, ground: Math.round(S * 0.6), low: 0, tones: d.tones, ...(SOFT ? { soft: true, ss: 1 } : {}) }), im = T.finish(fr, { line: null, width: 2, sharp: 0.3 });
        return [trim(LOOK.flat ? T.tidy(im, fr) : im)];
      }, wide = (l) => Math.max(l.reduce((n, e) => n + e.w, l.length * 2 - 2), ...l.map((e) => e.h));
      let k = room / wide(see(1)); for (let n = 0; n < 8 && !list.length; n++, k *= 0.97) { const l = see(k); if (wide(l) <= room) list.push(...l); }
    }
    let x = Math.round((size - list.reduce((n, e) => n + e.w, list.length * 2 - 2)) / 2); const D = out.data, solid = (X, Y) => X >= 0 && Y >= 0 && X < size && Y < size && D[(Y * size + X) * 4 + 3] > 0;
    for (const e of list) { const y = Math.round((size - e.h) / 2); for (let r = 0; r < e.h; r++) D.set(e.data.subarray(r * e.w * 4, (r + 1) * e.w * 4), ((y + r) * size + x) * 4); x += e.w + 2; }
    for (let n = 0; style.line && n < line; n++) { const edge = []; for (let Y = 0; Y < size; Y++) for (let X = 0; X < size; X++) if (!solid(X, Y) && (solid(X - 1, Y) || solid(X + 1, Y) || solid(X, Y - 1) || solid(X, Y + 1))) edge.push((Y * size + X) * 4); for (const q of edge) D.set([...style.line, 255], q); }
    return out;
  };
  // where the gloves and the boots begin depends on the sleeves and the trousers; a piece ends where its own set does
  const whole = (slot, n) => (n === 'body' ? {} : { [slot]: n, ...(slot === 'chest' ? { gloves: n } : slot === 'legs' ? { boots: n } : {}) });

  /**
   * Layers, to change the equipment while the game runs: each slot of each set, and each item, has its own sheets, each with its own cell and anchor. The
   * game wears one layer for each slot and draws them in the order of the manifest, all from the same anchor. The poses depend only on the sheets and the
   * items of the figure, not on what is asked for: pieces that are made in another call fit. A movement that is different with something in the hands comes
   * more than once: "walk" has free hands, "walk@weapon", "walk@shield", "walk@weapon+shield" and "walk@staff" are for whoever wears layers with these
   * stances. The game takes the first one that exists: all the stances, the one of the weapon, the one of the shield, none.
   * o: { sets: [names], items: [names], body: true, icons: 96, or 48 in pixel art (pixels, 0 = none), name, view, directions, animations, fps, effects, colors, style, padding, maxSize, pack=true }
   * -> { files, manifest: { layers: { chest_iron: { slot, piece, icon, animations: { walk: { file, cell, anchor, columns, lines } } } }, order }, warnings }
   */
  const staffHas = () => {
    const names = Object.keys(sheets), worn = names.map((n) => dress(n === 'body' ? {} : { set: n }));
    return { staff: Math.max(...Object.values(items).filter((e) => e.staff).map((e) => e.below)), wide: wideOf(names), girth: T.girth(rig, worn.flatMap((d) => d.slots.chest.slice(0, 1)).map((q) => q.mesh), worn.flatMap((d) => d.slots.legs).map((q) => q.mesh)) };
  };
  const layers = (o) => {
    const p = plan(Object.assign({ body: true, pack: true, icons: SOFT ? 96 : 48 }, o), ['sets', 'items', 'body', 'icons', 'effects', 'colors']), name = p.s.name ? p.s.name + '_' : '', names = (p.s.body ? ['body'] : []).concat((p.s.sets || Object.keys(sheets)).filter((n) => n !== 'body')), things = p.s.items || Object.keys(items), list = [], info = {}, icons = {};
    names.forEach(sheetOf); things.forEach((n) => pick(items, n, 'item'));
    if (!names.length && !things.length) throw new Error('layers: there is nothing to make: choose sets, items or the body');
    const nude = dress({}), others = (slot) => Object.entries(nude.slots).filter(([k]) => k !== slot).flatMap((e) => e[1]), half = Math.max(8, p.style.colors >> 1);
    const stanceOf = (e) => (e.kind === 'weapon' ? (e.staff ? 'staff' : 'weapon') : e.kind === 'shield' ? 'shield' : undefined);
    const layer = (id, slot, piece, outfit, key, stance) => { const d = dress(outfit); return { id, slot, piece, stance, outfit, below: d.weapon && d.weapon.staff ? d.weapon.below : null, mine: d.slots[key], tones: d.tones, pal: d.tones ? paletteOf(d, p.pitch, p.style) : null }; };
    // a set without a helmet has the head of the body, drawn again: the character keeps its own, and the face does not change with the clothes
    const same = names.filter((n) => n !== 'body' && hasHair(sheets[n])), all = names.flatMap((n) => SLOTS.filter((k) => k !== 'head' || !same.includes(n)).map((k) => layer(k + '_' + n, k, n, whole(k, n), k)));
    for (const n of things) all.push(layer('item_' + n, items[n].kind, n, { items: [n] }, 'item:' + n, stanceOf(items[n])));
    // what the hands can hold, from nothing to both, and the poses that go with it
    const every = Object.values(items), staffs = every.filter((e) => e.staff), can = (k) => (every.some((e) => stanceOf(e) === k) ? [k] : []), holds = [[], ...[...can('weapon'), ...can('staff'), ...can('shield')].map((k) => [k]), ...[...can('weapon'), ...can('staff')].flatMap((k) => can('shield').map((e) => [k, e]))], wide = staffs.length ? staffHas() : null;
    const hasFor = (held) => Object.assign({ weapon: held.includes('weapon') || held.includes('staff'), shield: held.includes('shield') }, held.includes('staff') ? wide : {}), tries = (held) => (held.length > 1 ? [held.join('+')] : []).concat(held, '');
    /** The poses of a movement that are really different: [{ key: 'weapon+shield', has, for: [what the hands hold when they are used] }] */
    const stancesOf = (a) => {
      const list = [], look1 = (held) => { const has = hasFor(held); return JSON.stringify(p.yaws.map((yaw) => a.times.map((t) => a.at(t, yaw, has)))); };
      for (const held of holds) { const seen = look1(held), e = tries(held).map((k) => list.find((v) => v.key === k)).find(Boolean); if (e && e.seen === seen) e.for.push(held); else list.push({ key: held.join('+'), has: hasFor(held), seen, for: [held] }); }
      return list;
    };
    const sets1 = new Map(), rest = (slot) => { if (!sets1.has(slot)) sets1.set(slot, others(slot)); return sets1.get(slot); };
    /** In which order the game draws the slots in a direction, from back to front. */
    const orderOf = (yaw) => {
      const a = (yaw * Math.PI) / 180, near = Math.cos(a) * 0.6 - Math.sin(a) * 0.8 > -0.2 /* the side of the shield */, away = Math.cos(a) < -0.3;
      return [...(near ? [] : ['shield']), ...(away ? ['weapon', 'legs', 'boots', 'chest', 'head', 'weapon+', 'gloves', 'hip', 'hip+', 'cape', 'cape+', 'hair', 'hair+'] : ['hair', 'cape', 'hip', 'legs', 'boots', 'chest', 'cape+', 'head', 'hair+', 'hip+', 'weapon', 'weapon+', 'gloves']), ...(near ? ['shield', 'shield+'] : ['shield+'])];
    };
    /** For the clean edges of a layer: which parts of its picture are its own, and which ones the game draws after it. See finish(). */
    const laters = new Map(), laterThan = (L, yaw) => {
      const key = L.id + ':' + yaw; let list = laters.get(key); if (list) return list;
      const order = orderOf(yaw), at = order.indexOf(L.slot), over = order.indexOf(L.slot + '+');
      laters.set(key, (list = Object.entries(nude.slots).filter(([k]) => k !== L.slot).flatMap(([k, parts]) => parts.map(() => (order.indexOf(k) < at ? 0 : over < 0 || order.indexOf(k) > over ? 2 : 3))).concat(L.mine.map(() => 1))));
      return list;
    };
    /** All the layers in one pose: fn(layer, picture with only its pixels and the line around it where there is nothing else) */
    const poses = (mine, pose, yaw, style, fn) => {
      const bent = new Map(), low = groundOf(pose, yaw, p.pitch, bent), under = new Map();
      for (const L of mine) {
        const base = rest(L.slot), parts = base.concat(L.mine), n = base.length;
        if (!under.has(L.slot)) under.set(L.slot, { parts: n, saved: null });
        const fr = T.frame(parts, { rig, pose: L.below != null && pose.tool ? Object.assign({}, pose, { tool: L.below }) : pose /* the hands are at the same height from the ground on every staff */, yaw, pitch: p.pitch, height: HEIGHT, size: SIZE, ground: GROUND, bent, low, under: under.get(L.slot), tones: L.tones, ...SAMPLES }), im = L.tones ? done(fr, style, L.pal) : T.finish(fr, SOFT ? Object.assign({ own: laterThan(L, yaw) }, style) : style), D = im.data, own1 = (q) => fr.group[q] >= 0 && fr.owner[q] >= n, B = im.box;
        if (!SOFT) for (let y = B[1]; y <= B[3]; y++) for (let x = B[0]; x <= B[2]; x++) {
          const q = y * SIZE + x;
          if (D[q * 4 + 3] && !(fr.group[q] >= 0 ? own1(q) : (x > 0 && own1(q - 1)) || (x < SIZE - 1 && own1(q + 1)) || (y > 0 && own1(q - SIZE)) || (y < SIZE - 1 && own1(q + SIZE)))) D[q * 4 + 3] = 0;
        }
        fn(L, im, fr);
      }
      return { bent, low };
    };
    /**
     * An item can be before the body and behind it in the same picture: a cape on the shoulders, a blade that comes over the head. What is nearer to the
     * camera than the body beside it goes to a second picture, which the game draws after the body. nude: the frame of the body without the item.
     */
    const NEAR = Math.max(2, Math.round(HEIGHT * 0.03)), rings = []; for (let y = -NEAR; y <= NEAR; y++) for (let x = -NEAR; x <= NEAR; x++) rings.push([x * x + y * y, y * SIZE + x]); rings.sort((a, b) => a[0] - b[0]);
    const split = (im, fr, nude) => {
      const B = im.box, D = im.data, over = { width: SIZE, height: SIZE, box: B, data: new Uint8ClampedArray(D.length) };
      for (let y = Math.max(NEAR, B[1]); y <= Math.min(SIZE - 1 - NEAR, B[3]); y++) for (let x = Math.max(NEAR, B[0]); x <= Math.min(SIZE - 1 - NEAR, B[2]); x++) {
        const q = y * SIZE + x; if (!D[q * 4 + 3]) continue;
        let z = im.z ? im.z[q] : fr.group[q] >= 0 ? fr.depth[q] : -Infinity; if (z === -Infinity && !im.z) for (const d of [-1, 1, -SIZE, SIZE]) if (fr.group[q + d] >= 0) z = Math.max(z, fr.depth[q + d]); // the line around it
        const near = rings.find((r) => nude.group[q + r[1]] >= 0);
        if (near && z > nude.depth[q + near[1]]) { over.data.set(D.subarray(q * 4, q * 4 + 4), q * 4); if (im.over) over.data[q * 4 + 3] = im.over[q]; D[q * 4 + 3] = 0; }
      }
      return over;
    };
    const seen = new Map(all.map((L) => [L, []]));
    if (!LOOK.flat && p.style.colors) {
      for (const yaw of [0, 90, 180, 270]) poses(all, motions.STAND, yaw, { line: null }, (L, im) => seen.get(L).push(im));
      for (const L of all) L.pal = T.palette(seen.get(L), half).concat(p.style.line ? [p.style.line] : []);
    }
    seen.clear();
    const grounds = [], at = (key, a) => a.name + (key ? '@' + key : ''), fileOf = (L, key, a) => name + (L ? L.id + '_' : '') + a.name + (key ? '_' + key.replace('+', '_') : '');
    // the effects that follow a weapon or hit a shield come with it; the dust of the feet and of a fall is for everybody
    const withWeapon = (a) => !!a.effects && !!(a.effects.trail || a.effects.pierce != null || (a.effects.hit && a.effects.hit.on !== 'shield')), withShield = (a) => !!a.effects && !!a.effects.hit && a.effects.hit.on === 'shield';
    const brings = (L, a) => (L.slot === 'weapon' ? withWeapon(a) : L.slot === 'shield' && withShield(a)), hits = (L, a) => !!a.event && (L.slot === 'shield' ? a.event.at === 'shield' : L.slot === 'weapon' && a.event.at !== 'shield' && (L.stance === 'staff' || a.event.at === 'weapon'));
    const hasOn = (L, has) => (L && L.below != null && has.staff ? Object.assign({}, has, { staff: L.below }) : has);
    const usedIn = (L, e) => !L.stance || e.for.some((held) => held.includes(L.stance));
    for (const a of p.anims) {
      for (const e of stancesOf(a)) {
        const { key, has } = e, mine = all.filter((L) => usedIn(L, e));
        const painters = p.s.effects && a.effects ? [null].concat(mine.filter((L) => brings(L, a))) : [];
        p.yaws.forEach((yaw) => {
          const row = new Map(mine.map((L) => [L, { file: fileOf(L, key, a) + '.png', animation: a.name, frames: [] }])), before = new Map(mine.filter((L) => L.outfit.items).map((L) => [L, { file: fileOf(L, key, a) + '_over.png', animation: a.name, frames: [] }])), glow = painters.map((L) => ({ file: fileOf(L, key, a) + '_fx.png', animation: a.name, frames: [] }));
          for (const t of a.times) {
            const pose = a.at(t, yaw, has); let body = null;
            poses(mine, pose, yaw, p.style, (L, im, fr) => {
              if (!L.tones && L.pal) T.limit(im, L.pal);
              if (fr.cut) p.cut.add(a.name);
              if (before.has(L)) { body = body || shoot(nude, pose, yaw, p.pitch); before.get(L).frames.push(trim(split(im, fr, body))); }
              row.get(L).frames.push(trim(im));
            });
            painters.forEach((L, i) => { const d = dress(L ? L.outfit : {}), h = hasOn(L, has); glow[i].frames.push(trim(effectsOf(d, a, t, yaw, p.pitch, p.colors, shoot(d, a.at(t, yaw, h), yaw, p.pitch), h))); });
          }
          list.push(...row.values(), ...before.values(), ...glow);
        });
        grounds.push({ key, a, has, e });
      }
    }
    // sheets that came out equal (a head does not know what the hands hold) are written once
    const made = assemble(list, p), twins = new Map(), same1 = (a, b) => a.width === b.width && a.height === b.height && a.data.every((v, i) => v === b.data[i]);
    for (const [file, s1] of made.sheets) {
      const pages = s1.pages || [file]; let h = list.find((e) => e.file === file).animation + JSON.stringify(s1.rects || s1.anchor); for (const f of pages) { const im = made.files[f]; let n = im.width * 31 + im.height; for (let i = 0; i < im.data.length; i += 4) n = (Math.imul(n, 16777619) ^ (im.data[i] | (im.data[i + 1] << 8) | (im.data[i + 2] << 16) | (im.data[i + 3] << 24))) | 0; h += ':' + n; }
      const twin = twins.get(h), old = twin && (twin.pages || [twin.file]);
      if (twin && old.every((f, i) => same1(made.files[f], made.files[pages[i]]))) { for (const f of pages) delete made.files[f]; made.sheets.set(file, twin); } else twins.set(h, s1);
    }
    const sheet = (file) => (made.sheets.has(file) ? Object.assign({}, made.sheets.get(file)) : null);
    for (const L of all) {
      info[L.id] = Object.assign({ slot: L.slot, piece: L.piece }, L.stance ? { stance: L.stance } : {}, { animations: {} });
      if (p.s.icons && L.piece !== 'body') { info[L.id].icon = name + L.id + '_icon.png'; icons[info[L.id].icon] = icon(L.outfit.items ? L.outfit : { [L.slot]: L.piece }, p.s.icons); }
      for (const { key, a, has, e: used } of grounds) {
        if (!usedIn(L, used)) continue;
        const s1 = sheet(fileOf(L, key, a) + '.png'), over = L.outfit.items && sheet(fileOf(L, key, a) + '_over.png'), e = brings(L, a) && sheet(fileOf(L, key, a) + '_fx.png');
        if (s1 || over || e || hits(L, a)) info[L.id].animations[at(key, a)] = Object.assign(s1 || {}, over ? { over } : {}, e ? { effects: e } : {}, hits(L, a) ? eventOf(p, a, dress(L.outfit), hasOn(L, has)) : {});
      }
    }
    const moves1 = Object.fromEntries(grounds.map(({ key, a, has }) => { const e = sheet(fileOf(null, key, a) + '_fx.png'); return [at(key, a), Object.assign({ frames: a.count, ms: a.ms, loop: a.loop }, moveOf(p, a), e ? { effects: e } : {}, eventOf(p, a, nude, has))]; }));
    // what hangs behind is drawn first when the figure looks at the camera, and last when it looks away; "cape+" is the part of the cape before the body
    const order = Object.fromEntries(p.dirs.map((d, i) => [d, orderOf(p.yaws[i])]));
    return { files: Object.assign(made.files, icons), manifest: Object.assign(manifest(p), { animations: moves1, layers: info, order }), warnings: made.warnings, notes: same.length ? ['no helmet in ' + same.join(', ') + ': the character keeps its own head'] : [] };
  };

  return { rig, sheets, items: Object.keys(items), notes, height: HEIGHT, dress, still, render, layers, movements, icon, motion: move, size: SIZE, ground: GROUND,
    /** Where the middle of the head is in the picture of still(): [x, y] */
    headAt: (o) => { const s = Object.assign({ outfit: {}, animation: 'idle', time: 0, direction: 's', view: 'rpg' }, o), yaw = typeof s.direction === 'number' ? s.direction : pick(YAW, s.direction, 'direction'); const d = dress(s.outfit); return T.place(d.parts, { rig, pose: move(s.animation).at(s.time, yaw, hasOf(d)), yaw, pitch: camera(s.view), height: HEIGHT, size: SIZE, ground: GROUND }).point('head', [0, (rig.joints.neck[1] + 1) / 2, 0]); } };
}

return { create, locate, check, prompts, LOOKS, SLOTS, ITEM_KINDS, VIEWS, YAW, DIRECTIONS, MOTIONS: motions.MOTIONS, STAND: motions.STAND, RAMPS: fx.RAMPS };
});
