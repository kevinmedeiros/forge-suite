// Asset Forge 2D - characters with equipment that changes how they look ("paper doll").
// A character is a small figure with a skeleton. Each piece of equipment is attached to the body parts, so it follows every
// pose, direction and body shape. Every piece is exported as its own sheet, with the same frames as the body: the game
// draws the sheets one over the other.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../core'), require('../canvas'), require('../solids'), require('./wardrobe'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.character = factory(root.AF2D.core, root.AF2D.canvas, root.AF2D.solids, root.AF2D.wardrobe); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core, canvasMod, solids, wardrobe) {
'use strict';
const { Canvas } = canvasMod;
const { parseColor, shade, mix } = core;
const { mul, apply, add, rotX, rotY, rotZ, euler } = solids;

// ---------- choices ----------

/** Body shapes, as fractions of the height. Widths are half widths; arm, hand, leg and neck are radii. */
const BODIES = {
  average: { head: 0.3, legs: 0.35, shoulders: 0.135, waist: 0.1, hips: 0.102, depth: 0.088, armLength: 0.28, arm: 0.042, hand: 0.046, leg: 0.056, foot: 0.078 },
  slim: { head: 0.285, legs: 0.38, shoulders: 0.116, waist: 0.082, hips: 0.1, depth: 0.076, armLength: 0.285, arm: 0.034, hand: 0.038, leg: 0.049, foot: 0.07 },
  brute: { head: 0.24, legs: 0.34, shoulders: 0.19, waist: 0.145, hips: 0.125, depth: 0.125, armLength: 0.34, arm: 0.062, hand: 0.062, leg: 0.07, foot: 0.09 },
  chibi: { head: 0.43, legs: 0.24, shoulders: 0.135, waist: 0.112, hips: 0.108, depth: 0.095, armLength: 0.22, arm: 0.045, hand: 0.05, leg: 0.06, foot: 0.08 },
};

/** Camera height in degrees: 0 looks from the side, 90 from the top. */
const VIEWS = { side: 4, rpg: 24, isometric: 35 };

const YAW = { s: 0, se: 45, e: 90, ne: 135, n: 180, nw: 225, w: 270, sw: 315 };
const DIRECTIONS = { 1: ['s'], 2: ['e', 'w'], 4: ['s', 'e', 'n', 'w'], 8: ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw'] };

/** Equipment slots, and the order in which the game draws them. `back`: pieces behind the torso in that frame (a helmet never is). */
const SLOTS = ['hair', 'helmet', 'chest', 'gloves', 'legs', 'boots', 'cape', 'weapon', 'offhand'];
const ORDER = {
  back: ['cape', 'offhand', 'weapon', 'legs', 'boots', 'chest', 'gloves', 'hair'],
  front: ['legs', 'boots', 'chest', 'cape', 'hair', 'helmet', 'weapon', 'gloves', 'offhand'],
};

// ---------- poses (degrees) ----------
// arm: [forward, sideways, elbow, twist]; leg: [forward, sideways, knee, toes up]; hand: [x, y, z] turn of the hand.
// y: height; pitch: falls forward (+) or backward (-); turn: 0 to 1, how much it turns to the side of the picture; spine: [bend forward, twist, lean]; head: [nod, turn, tilt].
const STANCE = { y: 0, pitch: 0, turn: 0, spine: [3, 0, 0], head: [0, 0, 0], armR: [18, 16, 58, 0], armL: [6, 16, 38, 0], legR: [-7, 5, 6, 0], legL: [8, 5, 6, 0], handR: [14, 40, 0], handL: [0, 0, 0] };

// A weapon that points to the viewer disappears, so in these directions the right hand turns in another way, like in
// hand-drawn sprites. A pose with its own handR keeps it.
const GRIP = [-20, 50, 25], GRIPS = { s: GRIP, se: GRIP, n: GRIP, nw: GRIP };

const swap = (pose) => {
  const out = {};
  for (const [k, v] of Object.entries(pose)) {
    if (k === 'spine' || k === 'head') out[k] = [v[0], -v[1], -v[2]];
    else if (/[LR]$/.test(k)) out[k.slice(0, -1) + (k.endsWith('L') ? 'R' : 'L')] = v;
    else out[k] = v;
  }
  return out;
};

// half a walk; the other half is the same with left and right swapped
const STEP = [
  { spine: [5, 7, 0], legL: [30, 3, 6, 8], legR: [-26, 3, 14, -14] },
  { spine: [5, 4, 0], legL: [16, 3, 16, 0], legR: [-18, 3, 48, -10] },
  { spine: [5, 0, 0], legL: [0, 3, 4, 0], legR: [14, 3, 58, 0] },
  { spine: [5, -4, 0], legL: [-14, 3, 6, 0], legR: [30, 3, 34, 4] },
];
// arms of the walk: [forward, elbow]. The right hand swings less, because it may hold a weapon
const WALK_L = [[-28, 24], [-16, 26], [0, 30], [16, 36], [28, 44], [16, 40], [0, 34], [-16, 28]];
const WALK_R = [[26, 56], [23, 56], [17, 56], [11, 56], [8, 56], [11, 56], [17, 56], [23, 56]];

const ANIMATIONS = {
  idle: { ms: 220, loop: true, poses: [
    {},
    { spine: [4, 0, 0], armR: [17, 17, 56, 0], armL: [5, 17, 36, 0], legR: [-8, 5, 10, 0], legL: [10, 5, 10, 0] },
    { spine: [5, 0, 0], head: [2, 0, 0], armR: [16, 18, 54, 0], armL: [4, 18, 34, 0], legR: [-9, 5, 15, 0], legL: [13, 5, 15, 0] },
    { spine: [4, 0, 0], armR: [17, 17, 56, 0], armL: [5, 17, 36, 0], legR: [-8, 5, 10, 0], legL: [10, 5, 10, 0] },
  ] },
  walk: { ms: 90, loop: true, poses: [...STEP, ...STEP.map(swap)].map((p, i) => Object.assign(p, { armL: [WALK_L[i][0], 14, WALK_L[i][1], 0], armR: [WALK_R[i][0], 14, WALK_R[i][1], 0] })) },
  attack: { ms: [110, 130, 50, 60, 90, 110], loop: false, hit: 3, poses: [
    { spine: [0, -16, 0], head: [0, 12, 0], armR: [70, 30, 90, 0], armL: [26, 18, 50, 0], legL: [16, 5, 14, 0], legR: [-14, 5, 10, 0] },
    { spine: [-7, -30, 0], head: [0, 24, 0], armR: [165, 26, 70, 0], armL: [44, 20, 50, 0], legL: [18, 5, 12, 0], legR: [-20, 5, 14, 0] },
    { spine: [10, 6, 0], head: [-4, -4, 0], armR: [120, 8, 20, 0], armL: [10, 22, 40, 0], handR: [40, 0, 0], legL: [30, 5, 30, 0], legR: [-24, 5, 12, -10] },
    { spine: [20, 28, 0], head: [-10, -22, 0], armR: [62, -8, 12, 0], armL: [-24, 24, 40, 0], handR: [70, 0, 0], legL: [36, 5, 40, 0], legR: [-30, 5, 12, -16] },
    { spine: [18, 34, 0], head: [-8, -28, 0], armR: [30, -18, 18, 0], armL: [-26, 24, 40, 0], handR: [70, 0, 0], legL: [34, 5, 38, 0], legR: [-28, 5, 12, -14] },
    { spine: [8, 14, 0], head: [-2, -10, 0], armR: [22, 4, 44, 0], armL: [-6, 20, 40, 0], handR: [24, 0, 0], legL: [18, 5, 18, 0], legR: [-16, 5, 10, 0] },
  ] },
  hurt: { ms: [70, 120, 110], loop: false, poses: [
    { spine: [-12, 8, 0], head: [-16, 0, 0], armR: [34, 34, 60, 0], armL: [30, 36, 60, 0], legL: [20, 6, 10, 0], legR: [-14, 6, 22, 0] },
    { spine: [-20, 12, 4], head: [-22, 0, 0], armR: [44, 46, 50, 0], armL: [40, 48, 50, 0], legL: [30, 6, 14, 10], legR: [-16, 6, 30, 0] },
    { spine: [6, 4, 0], head: [8, 0, 0], armR: [22, 22, 60, 0], armL: [14, 22, 44, 0], legL: [14, 6, 14, 0], legR: [-10, 6, 14, 0] },
  ] },
  die: { ms: [110, 110, 90, 90, 400], loop: false, poses: [
    { spine: [-14, 0, 0], head: [-14, 0, 0], armR: [40, 40, 40, 0], armL: [36, 42, 40, 0], legL: [14, 6, 20, 0], legR: [-4, 6, 26, 0] },
    { turn: 0.5, pitch: -24, spine: [8, 0, 0], head: [10, 0, 0], armR: [60, 44, 30, 0], armL: [56, 46, 30, 0], legL: [44, 8, 70, 0], legR: [30, 8, 74, 0] },
    { turn: 1, pitch: -55, spine: [10, 0, 0], head: [14, 0, 0], armR: [70, 56, 20, 0], armL: [66, 58, 20, 0], legL: [50, 8, 60, 0], legR: [38, 8, 66, 0] },
    { turn: 1, pitch: -84, spine: [2, 0, 0], head: [6, 0, 0], armR: [10, 70, 14, 0], armL: [6, 72, 14, 0], legL: [26, 10, 36, 0], legR: [12, 10, 30, 0] },
    { turn: 1, pitch: -90, spine: [0, 0, 0], head: [-4, 16, 0], armR: [0, 62, 10, 0], armL: [0, 66, 14, 0], legL: [10, 12, 18, 0], legR: [0, 10, 4, 0] },
  ] },
};

// ---------- body ----------

/** Solids of each body part, in units of the part: [1, 1, 1] is its left, top and front. Limbs are one solid. */
const PARTS = {
  head: [{ shape: 'ellipsoid', at: [0, 0.14, -0.04], size: [1, 0.86, 0.98] }, { shape: 'ellipsoid', at: [0, -0.34, 0.1], size: [0.84, 0.66, 0.84] }],
  neck: [{ shape: 'ellipsoid', at: [0, 0, 0], size: [1, 1, 1] }],
  torso: [{ shape: 'ellipsoid', at: [0, 0.32, 0], size: [1, 0.72, 1] }, { shape: 'ellipsoid', at: [0, -0.42, 0], size: ['waist', 0.62, 0.86] }],
  hips: [{ shape: 'ellipsoid', at: [0, 0, 0], size: [1, 1, 1] }],
  hand: [{ shape: 'ellipsoid', at: [0, 0, 0], size: [1, 1, 1] }],
  foot: [{ shape: 'ellipsoid', at: [0, 0, 0.1], size: [1, 1, 0.9], cut: [[0, -1, 0, 0.5]] }, { shape: 'ellipsoid', at: [0, 0.1, -0.4], size: [0.9, 1, 0.6], cut: [[0, -1, 0, 0.5]] }],
};
const LIMBS = ['upperArm', 'foreArm', 'thigh', 'shin'];
const PAIRED = [...LIMBS, 'hand', 'foot'];
const PART_NAMES = [...Object.keys(PARTS), ...LIMBS];

/** Lengths of a body (height = 1) and the size of each part: r = half sizes. */
function measure(body) {
  const b = body, headR = b.head / 2, footH = 0.042, torsoL = 1 - b.head * 0.965 - b.legs;
  const leg = b.legs - footH;
  return {
    body: b, hipY: b.legs, torsoL, headR, upper: b.armLength * 0.5, fore: b.armLength * 0.44, thigh: leg * 0.5, shin: leg * 0.5,
    r: {
      head: [headR * 0.94, headR, headR * 0.96], neck: [b.arm * 1.15, 0.05, b.arm * 1.15],
      torso: [b.shoulders, torsoL / 2, b.depth], hips: [b.hips, 0.062, b.depth * 0.94],
      upperArm: [b.arm, b.armLength * 0.25, b.arm], foreArm: [b.arm * 0.94, b.armLength * 0.22, b.arm * 0.94],
      hand: [b.hand, b.hand * 1.06, b.hand], thigh: [b.leg, leg * 0.25, b.leg], shin: [b.leg * 0.84, leg * 0.25, b.leg * 0.84],
      foot: [b.leg * 1.02, footH, b.foot],
    },
    ends: { upperArm: [1.06, 0.94], foreArm: [0.98, 0.9], thigh: [1.1, 0.9], shin: [0.94, 0.8] },
    waist: b.waist / b.shoulders,
  };
}

/** Centre and rotation of every part of the body in a pose, with the lowest point of the body on the ground. */
function skeleton(m, pose) {
  const p = Object.assign({}, STANCE, pose), b = m.body, out = {};
  const rootR = rotX(p.pitch), hipAt = [0, m.hipY, 0];
  const put = (name, joint, rot, offset) => { out[name] = { pos: add(joint, apply(rot, offset)), rot, r: m.r[name.split('.')[0]] }; };
  put('hips', hipAt, rootR, [0, 0.01, 0]);
  const spine = mul(rootR, mul(rotY(p.spine[1]), mul(rotX(p.spine[0]), rotZ(p.spine[2]))));
  put('torso', hipAt, spine, [0, m.torsoL / 2, 0]);
  const neckAt = add(hipAt, apply(spine, [0, m.torsoL, 0]));
  put('neck', neckAt, spine, [0, 0, 0]);
  // the head keeps most of its own direction when the spine bends
  const headRot = mul(rootR, mul(rotY(p.spine[1] + p.head[1]), mul(rotX(p.spine[0] * 0.5 + p.head[0]), rotZ(p.spine[2] + p.head[2]))));
  put('head', neckAt, headRot, [0, m.headR * 0.93, m.headR * 0.04]);
  for (const S of ['L', 'R']) {
    const side = S === 'L' ? 1 : -1, arm = p['arm' + S], leg = p['leg' + S];
    const shoulder = add(hipAt, apply(spine, [side * (b.shoulders * 0.96), m.torsoL * 0.82, 0]));
    const upper = mul(spine, mul(rotX(-arm[0]), mul(rotZ(side * arm[1]), rotY(side * arm[3]))));
    put('upperArm.' + S, shoulder, upper, [0, -m.upper / 2, 0]);
    const elbow = add(shoulder, apply(upper, [0, -m.upper, 0])), fore = mul(upper, rotX(-arm[2]));
    put('foreArm.' + S, elbow, fore, [0, -m.fore / 2, 0]);
    const h = p['hand' + S];
    put('hand.' + S, add(elbow, apply(fore, [0, -m.fore - b.hand * 0.55, 0])), mul(fore, euler([h[0], side * h[1], side * h[2]])), [0, 0, 0]);
    const hip = add(hipAt, apply(rootR, [side * b.hips * 0.54, 0, 0]));
    const thigh = mul(rootR, mul(rotX(-leg[0]), rotZ(side * leg[1])));
    put('thigh.' + S, hip, thigh, [0, -m.thigh / 2, 0]);
    const knee = add(hip, apply(thigh, [0, -m.thigh, 0])), shin = mul(thigh, rotX(leg[2]));
    put('shin.' + S, knee, shin, [0, -m.shin / 2, 0]);
    // the foot stays flat on the ground unless the pose turns it
    const flat = mul(rootR, mul(rotX(-leg[3]), rotZ(0)));
    put('foot.' + S, add(knee, apply(shin, [0, -m.shin, 0])), flat, [0, -m.r.foot[1] * 0.38, b.foot * 0.3]);
  }
  let low = Infinity;
  for (const part of Object.values(out)) {
    const R = part.rot, r = part.r;
    low = Math.min(low, part.pos[1] - Math.hypot(R[3] * r[0], R[4] * r[1], R[5] * r[2]));
  }
  // the soles are cut a little above the lowest point of the foot
  const lift = p.y - low - m.r.foot[1] * 0.5 * (p.pitch ? 0 : 1);
  for (const part of Object.values(out)) part.pos[1] += lift;
  return out;
}

/** One solid of a piece -> [{ part, solid, pos, rot }] in the space of the body part(s) it is attached to. */
function attach(m, def, where) {
  const fail = (text) => { throw new Error(where + ': ' + text); };
  const name = def.shell || def.on;
  if (!name) fail('each solid needs "shell" (follows a body part) or "on" (a shape attached to a body part)');
  const [base, only] = name.split('.');
  if (!PART_NAMES.includes(base) || (only && !(PAIRED.includes(base) && /^[LR]$/.test(only)))) {
    fail('unknown body part "' + name + '" (have ' + PART_NAMES.join(', ') + '; add .L or .R for one side of ' + PAIRED.join(', ') + ')');
  }
  const r = m.r[base], grow = 1 + (def.grow || 0), out = [];
  const sides = PAIRED.includes(base) ? (only ? [only] : ['L', 'R']) : def.mirror ? ['L', 'R'] : [''];
  for (const S of sides) {
    const sign = S === 'R' ? -1 : 1, part = PAIRED.includes(base) ? base + '.' + S : base;
    const unit = def.units === 'height' ? [1, 1, 1] : r;
    // cuts are written in units of the part: [nx, ny, nz, d] keeps nx*x + ny*y + nz*z <= d
    const cuts = (list, at, rot, scale) => list.map(([nx, ny, nz, d]) => {
      const n = [(sign * nx) / scale[0], ny / scale[1], nz / scale[2]], len = Math.hypot(...n);
      const u = n.map((v) => v / len);
      return { n: [0, 1, 2].map((i) => rot[i] * u[0] + rot[3 + i] * u[1] + rot[6 + i] * u[2]), d: d / len - (u[0] * at[0] + u[1] * at[1] + u[2] * at[2]) };
    });
    const range = def.range || [-1, 1], flat = [];
    if (range[1] < 1) flat.push([0, 1, 0, range[1]]);
    if (range[0] > -1) flat.push([0, -1, 0, -range[0]]);
    const wanted = (def.cut || []).concat(def.shell ? flat : []);
    const push = (solid, at, rot, more) => {
      const cut = cuts(wanted, at, rot, unit).concat(more ? cuts(more, at, rot, r) : []);
      out.push({ part, solid: solids.solid(solid, cut), at, rot });
    };
    if (def.shell) {
      if (LIMBS.includes(base)) {
        const e = m.ends[base];
        push({ type: 'limb', length: r[1] * 2, r0: r[0] * e[0] * grow, r1: r[0] * e[1] * grow }, [0, r[1], 0], solids.IDENTITY);
      } else for (const s of PARTS[base]) {
        const size = s.size.map((v, i) => (v === 'waist' ? m.waist : v) * r[i] * grow);
        push({ type: s.shape, size }, s.at.map((v, i) => v * r[i]), solids.IDENTITY, (s.cut || []).map((c) => [c[0], c[1], c[2], c[3] * grow]));
      }
      continue;
    }
    const at = (def.at || [0, 0, 0]).map((v, i) => v * unit[i] * (i ? 1 : sign));
    const t = def.rotate || [0, 0, 0], rot = euler([t[0], sign * t[1], sign * t[2]]);
    const size = def.size || [1, 1, 1];
    if (def.shape === 'limb') push({ type: 'limb', length: size[1] * 2 * unit[1], r0: size[0] * unit[0], r1: size[0] * unit[0] * (def.top == null ? 1 : def.top) }, add(at, apply(rot, [0, size[1] * unit[1], 0])), rot);
    else if (['ellipsoid', 'box', 'cone'].includes(def.shape)) push({ type: def.shape, size: size.map((v, i) => v * unit[i]), top: def.top == null ? 1 : def.top }, at, rot);
    else fail('unknown shape "' + def.shape + '" (have ellipsoid, box, cone, limb)');
  }
  return out;
}

// ---------- colours ----------

/** How the light changes each finish: amount of the five tones and the light where each one starts. */
const FINISHES = {
  skin: { tones: [-0.5, -0.24, 0, 0.14, 0.26], from: [-0.5, -0.06, 0.7, 0.94], shadow: '#7d3f4a' },
  cloth: { tones: [-0.46, -0.25, 0, 0.12, 0.22], from: [-0.36, 0.1, 0.68, 0.94] },
  leather: { tones: [-0.5, -0.27, 0, 0.16, 0.3], from: [-0.32, 0.14, 0.66, 0.9] },
  metal: { tones: [-0.58, -0.34, 0, 0.36, 0.74], from: [-0.24, 0.2, 0.6, 0.86] },
  glow: { tones: [0, 0, 0, 0.25, 0.5], from: [-0.9, -0.5, 0.3, 0.75] },
};
const LIGHT = [-0.46, 0.68, 0.571]; // from the top left, towards the viewer
const INK = '#140e10';

function paint(color, finish, where) {
  const f = FINISHES[finish];
  if (!f) throw new Error(where + ': unknown finish "' + finish + '" (have ' + Object.keys(FINISHES).join(', ') + ')');
  const tones = f.tones.map((t) => (!t ? parseColor(color) : t < 0 && f.shadow ? mix(color, f.shadow, -t).map(Math.round) : shade(color, t)));
  return { tones, from: f.from, ink: mix(tones[0], INK, 0.62).map(Math.round) };
}

/** Body parts that never come out through this solid, even if they are in front of it (a skirt and the legs). */
function overParts(def, where) {
  if (!def.over) return null;
  for (const name of def.over) if (!PART_NAMES.includes(name)) throw new Error(where + ': unknown body part "' + name + '" in over (have ' + PART_NAMES.join(', ') + ')');
  return new Set(def.over);
}

/** Piece of equipment ready to be drawn on a body. */
function fit(m, item) {
  const where = 'item "' + item.name + '"', paints = {}, list = [];
  if (!Array.isArray(item.parts) || !item.parts.length) throw new Error(where + ' has no parts: there is nothing to draw');
  item.parts.forEach((def, i) => {
    const at = where + ', part ' + (i + 1), key = def.color || Object.keys(item.colors)[0];
    if (!item.colors[key]) throw new Error(at + ': color "' + key + '" is not in colors (have ' + Object.keys(item.colors).join(', ') + ')');
    if (!paints[key]) paints[key] = paint(item.colors[key], (item.finish || {})[key] || 'cloth', at);
    for (const a of attach(m, def, at)) list.push(Object.assign(a, { paint: paints[key], weight: def.weight || 1, over: overParts(def, at), front: !ORDER.back.includes(item.slot) }));
  });
  return list;
}

// ---------- drawing ----------

/** Solids of a piece placed in a pose. band 0 = behind the torso, 1 = in front. */
function place(list, bones, yaw) {
  const c = Math.cos((yaw * Math.PI) / 180), s = Math.sin((yaw * Math.PI) / 180);
  const near = (p) => p[2] * c - p[0] * s;
  return list.map((a) => {
    const bone = bones[a.part], pos = add(bone.pos, apply(bone.rot, a.at));
    // arms are compared with the torso, legs with the hips, and what is on the head, torso or hips with its own part
    const ref = /^(thigh|shin|foot)/.test(a.part) ? bones.hips : a.part.includes('.') ? bones.torso : bone, limit = near(ref.pos) - ref.r[2] * 0.4;
    return { part: a.part, solid: a.solid, pos, rot: mul(bone.rot, a.rot), paint: a.paint, weight: a.weight, over: a.over, band: +(a.front || near(a.solid.type === 'limb' ? bone.pos : pos) >= limit) };
  });
}

/** Does the solid number id of the body cover this one where the body is in front? */
const covers = (figure, id, solid) => id >= 0 && !(solid.over && solid.over.has(figure[id].part.split('.')[0]));

/** Samples -> pixels of the box: the solid seen in most samples of the pixel wins. Samples hidden by the body do not count. */
function resolve(buf, list, box, body, figure) {
  const { w, h, ss, W } = buf, n = w * h;
  const pix = { w, h, box, id: new Int16Array(n).fill(-1), depth: new Float32Array(n).fill(-Infinity), light: new Float32Array(n) };
  // sums of each solid in the pixel: samples, depth and normal
  const sum = new Float64Array(list.length * 5), seen = [];
  for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
    let total = 0;
    for (const id of seen) sum.fill(0, id * 5, id * 5 + 5);
    seen.length = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const k = (y * ss + j) * W + x * ss + i, id = buf.id[k];
      if (id < 0 || (body && body.depth[k] > buf.depth[k] + 0.002 && covers(figure, body.id[k], list[id]))) continue;
      const v = id * 5;
      if (!sum[v]) seen.push(id);
      sum[v]++; sum[v + 1] += buf.depth[k]; sum[v + 2] += buf.nx[k]; sum[v + 3] += buf.ny[k]; sum[v + 4] += buf.nz[k];
      total++;
    }
    if (total * 2 < ss * ss) continue;
    let best = -1, score = 0;
    for (const id of seen) if (sum[id * 5] * list[id].weight > score) { score = sum[id * 5] * list[id].weight; best = id; }
    const v = best * 5, len = Math.hypot(sum[v + 2], sum[v + 3], sum[v + 4]) || 1, p = y * w + x;
    pix.id[p] = best; pix.depth[p] = sum[v + 1] / sum[v];
    pix.light[p] = (sum[v + 2] * LIGHT[0] + sum[v + 3] * LIGHT[1] + sum[v + 4] * LIGHT[2]) / len;
  }
  return pix;
}

const NEXT = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const EDGE = 0.045; // difference of depth (in heights) that draws a line between two parts

/** Colour the pixels of one layer. target(band) gives the canvas; (ox, oy) is the corner of the frame. */
function ink(pix, list, under, figure, target, ox, oy, outline) {
  const { w, h, box } = pix;
  const depthUnder = (q, solid) => (under && covers(figure, under.id[q], solid) ? under.depth[q] : -Infinity);
  for (let y = box.y0 - 1; y <= box.y1 + 1; y++) for (let x = box.x0 - 1; x <= box.x1 + 1; x++) {
    const p = y * w + x, id = pix.id[p];
    if (id >= 0) {
      const { tones, from } = list[id].paint, l = pix.light[p];
      let tone = l < from[0] ? 0 : l < from[1] ? 1 : l < from[2] ? 2 : l < from[3] ? 3 : 4;
      // a part in front darkens the pixels beside it
      for (const [dx, dy] of NEXT) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const q = Y * w + X, d = Math.max(pix.depth[q], depthUnder(q, list[id]));
        if (d > pix.depth[p] + EDGE) { tone = Math.max(0, Math.min(tone, 2) - (dy > 0 ? 1 : 2)); break; }
      }
      target(list[id].band).setPixel(ox + x, oy + y, tones[tone]);
      continue;
    }
    if (!outline) continue;
    let best = -1;
    for (const [dx, dy] of NEXT) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const q = Y * w + X;
      if (pix.id[q] >= 0 && (best < 0 || pix.depth[q] > pix.depth[best])) best = q;
    }
    if (best < 0) continue;
    const src = list[pix.id[best]];
    if (under && under.id[p] >= 0) {
      // over the body the line is a shadow: it darkens whatever is below
      if (depthUnder(p, src) > pix.depth[best]) continue;
      const c = parseColor(INK); c[3] = 120;
      target(src.band).setPixel(ox + x, oy + y, c);
    } else target(src.band).setPixel(ox + x, oy + y, outline === true ? src.paint.ink : parseColor(outline));
  }
}

/** Eyes are whole pixels: a shape this small would change from frame to frame. */
function drawEyes(eyes, head, pix, view, canvas, ox, oy) {
  for (const side of [1, -1]) {
    const out = apply(view.matrix, apply(head.rot, [side * eyes.at[0] * head.r[0], eyes.at[1] * head.r[1], eyes.at[2] * head.r[2]]));
    if (out[2] < Math.hypot(...out) * 0.2) continue; // on the other side of the head
    const c = add(apply(view.matrix, head.pos), out), x0 = Math.round(view.x + c[0] * view.scale - eyes.w / 2), y0 = Math.round(view.y - c[1] * view.scale - eyes.h / 2);
    for (let y = y0; y < y0 + eyes.h; y++) for (let x = x0; x < x0 + eyes.w; x++) {
      const p = y * pix.w + x;
      if (pix.id[p] >= 0 && pix.depth[p] < c[2] + 0.04) canvas.setPixel(ox + x, oy + y, eyes.color);
    }
  }
}

const SAMPLES = 3;

/** Every animation as { name, poses, ms: [..], loop, hit }. */
function readAnimations(wanted, custom) {
  const all = Object.assign({}, ANIMATIONS, custom);
  return wanted.map((name) => {
    const a = pick(all, name, 'animation');
    a.poses.forEach((pose, i) => {
      for (const [k, v] of Object.entries(pose)) {
        const where = 'animation "' + name + '", pose ' + (i + 1) + ': ', rest = pick(STANCE, k, where + 'joint');
        if (Array.isArray(rest) ? !Array.isArray(v) || v.length !== rest.length : typeof v !== 'number') throw new Error(where + k + ' needs ' + (Array.isArray(rest) ? rest.length + ' numbers' : 'a number'));
      }
    });
    if (Array.isArray(a.ms) && a.ms.length !== a.poses.length) throw new Error('animation "' + name + '" has ' + a.poses.length + ' poses and ' + a.ms.length + ' times in ms');
    const ms = a.poses.map((_, i) => (Array.isArray(a.ms) ? a.ms[i] : a.ms || 100));
    return { name, poses: a.poses, ms, loop: a.loop !== false, hit: a.hit };
  });
}

function pick(table, value, what) {
  if (!Object.prototype.hasOwnProperty.call(table, value)) throw new Error((/: /.test(what) ? what.replace(/: (\w+)$/, ': unknown $1 ') : 'Unknown ' + what + ': ') + value + ' (have ' + Object.keys(table).join(', ') + ')');
  return table[value];
}

/**
 * Create a character.
 * opts: {
 *   body: 'average' | 'slim' | 'brute' | 'chibi' | { base: 'average', shoulders: 0.15, ... },
 *   height: 48 (pixels, standing), frame: pixels of each square frame (default: twice the height),
 *   view: 'rpg' | 'side' | 'isometric' | degrees, directions: 1 | 2 | 4 | 8 | ['s', 'e', ...],
 *   skin, eyes, underwear: colors, outline: true | color | false,
 *   animations: ['idle', 'walk', 'attack', 'hurt', 'die'], poses: { name: { poses: [...], ms, loop } } (your own animations)
 * }
 */
class Character {
  constructor(opts) {
    opts = opts || {};
    const b = opts.body || 'average', custom = typeof b === 'object';
    this.body = Object.assign({}, pick(BODIES, custom ? b.base || 'average' : b, 'body'), custom ? b : {});
    delete this.body.base;
    for (const key of Object.keys(this.body)) pick(BODIES.average, key, 'body measure');
    this.measures = measure(this.body);
    this.height = opts.height || 48;
    this.frame = opts.frame || Math.ceil(this.height / 4) * 8;
    this.pitch = typeof opts.view === 'number' ? opts.view : pick(VIEWS, opts.view || 'rpg', 'view');
    const dirs = Array.isArray(opts.directions) ? opts.directions : pick(DIRECTIONS, opts.directions || 4, 'directions');
    dirs.forEach((d) => pick(YAW, d, 'direction'));
    this.directions = dirs;
    this.animations = readAnimations(opts.animations || Object.keys(ANIMATIONS).concat(Object.keys(opts.poses || {})), opts.poses);
    this.outline = opts.outline == null ? true : opts.outline;
    this.pivot = { x: this.frame / 2, y: Math.round(this.frame * 0.77) };
    this.columns = Math.max(...this.animations.map((a) => a.poses.length));
    const colors = { skin: opts.skin || '#e8b48a', underwear: opts.underwear || '#8c8577', eyes: opts.eyes || '#2a1d22' };
    this.figure = fit(this.measures, { name: 'body', colors, finish: { skin: 'skin' }, parts: wardrobe.FIGURE });
    this.eyes = { color: parseColor(colors.eyes), at: wardrobe.EYES, w: Math.max(1, Math.round(this.height * 0.03)), h: Math.max(1, Math.round(this.height * this.body.head * 0.19)) };
  }

  /** All the frames: [{ animation, direction, index, x, y, yaw, bones }]. One row per animation and direction. */
  frames() {
    const out = [];
    let row = 0;
    for (const a of this.animations) for (const direction of this.directions) {
      const yaw = YAW[direction], side = yaw < 180 ? 90 : 270, grip = GRIPS[direction] ? { handR: GRIPS[direction] } : {};
      a.poses.forEach((pose, index) => out.push({ animation: a.name, direction, index, x: index * this.frame, y: row * this.frame, yaw: yaw + (side - yaw) * (pose.turn || 0), bones: skeleton(this.measures, Object.assign({}, grip, pose)) }));
      row++;
    }
    return out;
  }

  /** Draw the body and each item in every frame. items: see item(). Returns a DressSet. */
  render(items) {
    const list = (items || []).map((it) => getItem(it)), names = list.map((i) => i.name);
    names.forEach((n, i) => { if (names.indexOf(n) !== i) throw new Error('Two items are named "' + n + '": give one of them another name'); });
    const rows = this.animations.length * this.directions.length, size = [this.columns * this.frame, rows * this.frame];
    const sheet = () => new Canvas(size[0], size[1], { mode: 'pixel' });
    const body = sheet(), layers = list.map((item) => ({ item, solids: fit(this.measures, item), canvases: [null, null] }));
    const bodyBuf = solids.createBuffer(this.frame, this.frame, SAMPLES), buf = solids.createBuffer(this.frame, this.frame, SAMPLES);
    for (const f of this.frames()) {
      const { yaw } = f, view = { matrix: solids.camera(yaw, this.pitch), scale: this.height, x: this.pivot.x, y: this.pivot.y };
      const drawn = (into, placed, name) => {
        const box = solids.draw(into, placed, view), last = this.frame - 2; // one free pixel for the outline
        const over = Math.max(1 - box.x0, 1 - box.y0, box.x1 - last, box.y1 - last);
        if (box.x1 >= 0 && over > 0) {
          throw new Error(name + ' does not fit in the frame (' + f.animation + ', ' + f.direction + '): make it smaller or set frame to ' + (this.frame + Math.ceil(over / 2) * 8));
        }
        return box;
      };
      const figure = place(this.figure, f.bones, yaw), bodyBox = drawn(bodyBuf, figure, 'the body'), bodyPix = resolve(bodyBuf, figure, bodyBox, null);
      ink(bodyPix, figure, null, null, () => body, f.x, f.y, this.outline);
      drawEyes(this.eyes, f.bones.head, bodyPix, view, body, f.x, f.y);
      for (const layer of layers) {
        const own = place(layer.solids, f.bones, yaw), box = drawn(buf, own, 'item "' + layer.item.name + '"');
        if (box.x1 < 0) continue;
        ink(resolve(buf, own, box, bodyBuf, figure), own, bodyPix, figure, (band) => layer.canvases[band] || (layer.canvases[band] = sheet()), f.x, f.y, this.outline);
        solids.clear(buf, box);
      }
      solids.clear(bodyBuf, bodyBox);
    }
    return new DressSet(this, body, layers.map((l) => ({ item: l.item, back: l.canvases[0], front: l.canvases[1] })));
  }
}

/** The body and the items of one character, all with the same frames. */
class DressSet {
  constructor(character, body, layers) { this.character = character; this.body = body; this.layers = layers; }

  layer(name) {
    const l = this.layers.find((x) => x.item.name === name);
    if (!l) throw new Error('Item "' + name + '" was not rendered (have ' + this.layers.map((x) => x.item.name).join(', ') + ')');
    return l;
  }

  /** Sheets to draw, from the first to the last, when the character wears these items (names; all of them by default). */
  stack(names) {
    const worn = names ? names.map((n) => this.layer(n)) : this.layers, slots = worn.map((l) => l.item.slot);
    slots.forEach((s, i) => { if (slots.indexOf(s) !== i) throw new Error('Two items in the slot "' + s + '": ' + worn.filter((l) => l.item.slot === s).map((l) => l.item.name).join(', ')); });
    const hidden = new Set(worn.flatMap((l) => l.item.hides || []));
    const out = [this.body];
    for (const band of ['back', 'front']) for (const slot of ORDER[band]) {
      const l = worn.find((x) => x.item.slot === slot);
      if (l && !hidden.has(slot) && l[band]) out.push(l[band]);
    }
    return out;
  }

  /** The whole sheet of the character wearing these items (all of them by default). */
  dress(names) {
    const out = new Canvas(this.body.width, this.body.height, { mode: 'pixel' });
    for (const c of this.stack(names)) out.drawImage(c, 0, 0);
    return out;
  }

  /** One frame cut from a sheet: crop(sheet, 'walk', 's', 2). */
  crop(sheet, animation, direction, index) {
    const c = this.character, a = c.animations.findIndex((x) => x.name === animation), d = c.directions.indexOf(direction);
    if (a < 0 || d < 0) throw new Error('The character has no frames for ' + animation + ', ' + direction);
    const count = c.animations[a].poses.length; if (index && !(Number.isInteger(index) && index > 0 && index < count)) throw new Error(animation + ' has the frames 0 to ' + (count - 1) + ', got ' + index);
    return sheet.crop((index || 0) * c.frame, (a * c.directions.length + d) * c.frame, c.frame, c.frame);
  }

  /** One frame of the character wearing these items: frame(['sword'], 'walk', 's', 2). Much faster than cutting it from dress(). */
  frame(names, animation, direction, index) {
    const [first, ...rest] = this.stack(names).map((c) => this.crop(c, animation, direction, index));
    for (const c of rest) first.drawImage(c, 0, 0);
    return first;
  }

  /** What the game needs to play the sheets (character.json, see save). */
  manifest() {
    const c = this.character, n = c.directions.length, animations = {};
    c.animations.forEach((a, i) => {
      animations[a.name] = { row: i * n, frames: a.poses.length, ms: a.ms, loop: a.loop };
      if (a.hit != null) animations[a.name].hit = a.hit;
    });
    const items = {};
    for (const l of this.layers) {
      items[l.item.name] = { slot: l.item.slot };
      for (const band of ['back', 'front']) if (l[band]) items[l.item.name][band] = 'items/' + l.item.name + '.' + band + '.png';
      if (l.item.hides) items[l.item.name].hides = l.item.hides;
    }
    return { frame: c.frame, columns: c.columns, pivot: c.pivot, directions: c.directions, animations, body: 'body.png', draw: ['body', ...ORDER.back.map((s) => s + '.back'), ...ORDER.front.map((s) => s + '.front')], items };
  }

  /** Save body.png, items/*.png and character.json in a folder, with the ctx of the build script. */
  save(ctx, folder) {
    const m = this.manifest();
    ctx.save(folder + '/' + m.body, this.body);
    for (const l of this.layers) for (const band of ['back', 'front']) if (l[band]) ctx.save(folder + '/' + m.items[l.item.name][band], l[band]);
    ctx.saveJSON(folder + '/character', m);
    return m;
  }
}

/**
 * An item ready to use: a name of ITEMS, a copy of one with other colors ({ item: 'plate_chest', name: 'gold_chest',
 * colors: { metal: '#d8a83a' } }) or your own item ({ name, slot, colors, finish, hides, parts }).
 */
function getItem(item) {
  const spec = typeof item === 'string' ? { item } : item, base = spec.item ? pick(wardrobe.ITEMS, spec.item, 'item') : {};
  const out = Object.assign({ name: spec.item }, base, spec, { colors: Object.assign({}, base.colors, spec.colors) });
  delete out.item;
  for (const key of Object.keys(out.colors)) if (spec.item && !(key in base.colors)) throw new Error('item "' + out.name + '" has no color "' + key + '" (have ' + Object.keys(base.colors).join(', ') + ')');
  if (!/^[\w-]+$/.test(out.name || '')) throw new Error('An item needs a name with letters, digits, _ or - (it is the name of its files), got "' + (out.name || '') + '"');
  if (!SLOTS.includes(out.slot)) throw new Error('item "' + out.name + '": unknown slot "' + out.slot + '" (have ' + SLOTS.join(', ') + ')');
  return out;
}

const create = (opts) => new Character(opts);

return { create, item: getItem, ITEMS: wardrobe.ITEMS, BODIES, VIEWS, SLOTS, ORDER, ANIMATIONS, STANCE, PARTS: PART_NAMES, FINISHES: Object.keys(FINISHES) };
});
