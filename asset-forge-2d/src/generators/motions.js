// Asset Forge 2D - movements of a figure made from a turnaround sheet.
// A movement is a smooth function of time, not a list of frames: the number of frames is a choice of the one who renders.
// Angles are degrees, lengths are fractions of the height. root: [sideways, up, forward] place of the hips; hips: their turn [forward, twist, lean];
// foot: [sideways, height, forward, toes up, toes out]: the foot stays there and the leg follows; arm: [forward, sideways, elbow, twist];
// hand: turn of the hand; open: [right, left], 0 = a fist, 1 = an open hand; shield: what armL is when that arm holds a shield; spine: [bend forward, twist, lean]; head: [nod, turn, tilt]; pitch: falls forward; turn: 0 to 1, turns to the side of the picture.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./turnaround'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.motions = factory(root.AF2D.turnaround); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (turn) {
'use strict';
const { clamp, lerp, smooth } = turn, TAU = 2 * Math.PI, wave = (t, late) => Math.cos(TAU * (t - (late || 0))), part = (t) => t - Math.floor(t);

/** The parts of a pose and how many numbers each one has; 0 = one number that is not in a list. */
const SIZES = { y: 0, z: 0, pitch: 0, turn: 0, stretch: 0, track: 0, plant: 0, butt: 0, root: 3, hips: 3, spine: 3, head: 3, armR: 4, armL: 4, legR: 4, legL: 4, footR: 5, footL: 5, handR: 3, handL: 3, blade: 3, hold: 3, end: 3, left: 2, elbow: 2, open: 2, shield: 4, cape: 4, hair: 3 };
/** Guard: knees soft, left side in front, the weapon ready. Every movement begins and ends in it. */
const STAND = { y: 0, z: 0, pitch: 0, turn: 0, stretch: 1, track: 0.86, root: [0, -0.04, 0], hips: [0, -14, 0], spine: [7, -18, 0], head: [-5, 15, 0], armR: [0, 24, 32, 0], armL: [4, 33, 42, 0], legR: [0, 4, 0, 0], legL: [0, 4, 0, 0], footL: [0.006, 0, 0.1, 0, 6], footR: [0.01, 0, -0.1, 0, 34], handR: [34, 30, 0], handL: [0, 0, 0], open: [0, 0], blade: [-18, -19, 40] };
/**
 * A long weapon - a staff, a spear - stands on the ground at the right side, and the hand closes around it at the height of the chest. Seen from
 * some directions that place is in front of the face: there the hand is a little more to the side, or to the front.
 */
const same = (yaw) => ((yaw % 360) + 360) % 360;
const SIDES = [[-0.84, 0.42], [-1.02, 0.06], [-0.5, 0.78], [-0.84, 0.42]]; // for 0, 45, 90 and 135 degrees: [to the left, forward]; the other half turn is the same
const sideOf = (yaw) => { const q = (((yaw % 180) + 180) % 180) / 45, i = Math.floor(q), f = q - i, a = SIDES[i], b = SIDES[(i + 1) % 4]; return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]; };
const standOf = (has) => -(has.wide || 0.17) - 0.07; // its end is beside the feet, and beside the hem of a robe
const staffRest = (yaw, has) => { const [x, z] = sideOf(yaw), out = z > 0.6 ? 8 : 0; return { hips: [0, -6 + out, 0], spine: [6, 2 + out * 1.5, 0], head: [-5, -2 - out * 1.5, 0], armR: [20, 30, 60, 0], armL: [4, 18, 40, 0], blade: [88, 0, 0], hold: [x, -0.42, z], butt: 1.5, end: [standOf(has), 0, z * 0.33 + 0.03], plant: 1, left: [0, -0.6], elbow: [0, 0] }; };

/**
 * Path of a foot in a cycle. f: 0 = it touches the ground. While it stands it goes back at the speed of the ground, so it never slides; then it
 * flies to the front and arrives with that same speed.
 */
function step(f, g) {
  f = part(f);
  const speed = -(g.front + g.back) / g.stand;
  if (f < g.stand) {
    const t = f / g.stand;
    return [g.wide || 0, 0, g.front + speed * f, t < 0.18 ? lerp(g.heel, 0, smooth(0, 0.18, t)) : -g.toe * Math.pow(smooth(g.roll, 1, t), 1.4), g.out || 3];
  }
  const t = (f - g.stand) / (1 - g.stand), m = speed * (1 - g.stand), t2 = t * t, t3 = t2 * t, z = (2 * t3 - 3 * t2 + 1) * -g.back + (t3 - 2 * t2 + t) * m + (3 * t2 - 2 * t3) * g.front + (t3 - t2) * m;
  const up = Math.sin(Math.PI * Math.pow(t, g.early || 0.85));
  return [g.wide || 0, g.lift * up * up * (0.35 + 0.65 * up), z, t < 0.5 ? lerp(-g.toe, -g.toe * 0.35, smooth(0, 0.5, t)) : lerp(-g.toe * 0.35, g.heel, smooth(0.5, 0.95, t)), g.out || 3];
}
const WALK = { stand: 0.58, front: 0.22, back: 0.24, heel: 26, toe: 56, roll: 0.45, lift: 0.1 }, RUN = { stand: 0.32, front: 0.15, back: 0.3, heel: 6, toe: 70, roll: 0.25, lift: 0.3, early: 0.66 };
/** Way over the ground in one cycle, in the lengths of the feet. */
const way = (g) => (g.front + g.back) / g.stand;

function idle(t, yaw, has) {
  // one breath: the knees give, the chest opens, then the arms and the blade follow
  const b = wave(t), late = wave(t, 0.1), later = wave(t, 0.17), side = Math.sin(TAU * t), body = { stretch: 1 + 0.02 * b, root: [0.009 * side, -0.05 + 0.013 * b, 0.006 * b] };
  if (has.staff) {
    const r = staffRest(yaw, has), [x, z] = sideOf(yaw);
    return Object.assign({}, STAND, r, body, { hips: [0, r.hips[1] + 2 * side, 1.2 * side], spine: [8 - 4 * b, r.spine[1] + 2 * side, side], head: [-5 + 2 * late, r.head[1] - 2 * side, 0], armL: [4 - 5 * late, 18 + 4 * late, 40 - 8 * late, 0], hold: [x, -0.42 - 0.03 * late, z + 0.02 * late] });
  }
  return Object.assign({}, STAND, body, { hips: [0, -14 + 2 * side, 1.2 * side], spine: [9 - 4 * b, -18 + 3 * side, 1 * side], head: [-5 + 2 * late, 15 - 2 * side, 0], armR: [0 - 3 * late, 24 + 3 * late, 34 - 3 * late, 0], armL: [4 - 4 * late, 33 + 3 * late, 42 - 5 * late, 0], blade: [-18 + 3 * later, -19 + 2 * side, 40] });
}
/** The end of a staff on the way: it stands on the ground as long as the foot of the other side, and goes to the front with it. */
const STICK = { stand: 0.5, front: 0.235, back: 0.1616, heel: 0, toe: 0, roll: 0, lift: 0.07 };
function walk(t, yaw, has) {
  const s = wave(t, 0.02), up = Math.cos(2 * TAU * (t - 0.33)), late = Math.cos(2 * TAU * (t - 0.38)), w = has.weapon, h = has.shield, staff = has.staff, twist = (staff ? 7 : 13) * wave(t, 0.03);
  const pose = Object.assign({}, STAND, {
    track: 0.5, stretch: 1 + 0.028 * up, root: [0.02 * wave(t, 0.29), -0.03 + 0.022 * up, 0.006 * Math.cos(2 * TAU * (t - 0.2))], hips: [2, -11 * s, 4 * wave(t, 0.27)],
    spine: [5 - 1.5 * late, twist, -2.5 * wave(t, 0.29)], head: [-3, -twist * 0.9, 1.5 * wave(t, 0.29)],
    armL: h ? [20 - 12 * wave(t, 0.05), 16, 62 - 5 * wave(t, 0.13), -8] : [2 - 38 * wave(t, 0.05), 11, 30 - 16 * wave(t, 0.15), 0],
    armR: w ? [-8 + 19 * wave(t, 0.06), 23, 46 + 8 * wave(t, 0.17), 0] : [2 + 38 * wave(t, 0.05), 11, 30 + 16 * wave(t, 0.15), 0],
    blade: w ? [3 + 7 * wave(t, 0.1), -18 + 4 * wave(t, 0.2), 38] : null, handR: [0, 0, 0],
    footL: step(t, WALK), footR: step(t + 0.5, WALK),
  });
  if (!staff) return pose;
  const r = staffRest(yaw, has), [x, z] = sideOf(yaw), [, high, go] = step(t + 0.02, STICK);
  return Object.assign(pose, r, { hips: pose.hips, spine: [pose.spine[0], twist + r.spine[1], pose.spine[2]], head: [-3, -twist * 0.9 - r.spine[1], pose.head[2]], armL: pose.armL, hold: [x, -0.42 + 0.06 * up, z + 0.24 * wave(t, 0.03)], end: [standOf(has), high, z * 0.33 + go] });
}
function run(t, yaw, has) {
  // both feet are in the air from 0.32 to 0.5: there the body is highest and longest; over the standing foot it is lowest and shortest
  const s = wave(t, 0.02), up = Math.cos(2 * TAU * (t - 0.395)), twist = 19 * wave(t, 0.03), w = has.weapon, h = has.shield, staff = has.staff;
  const pose = Object.assign({}, STAND, {
    track: 0.4, stretch: 1 + 0.045 * up, root: [0.012 * wave(t, 0.18), -0.018 + 0.042 * up, 0.01 * Math.cos(2 * TAU * (t - 0.3))], hips: [10, -17 * s, 4 * wave(t, 0.16)],
    spine: [19 - 3 * up, twist, -2.5 * wave(t, 0.18)], head: [-8, -twist * 0.9, 0],
    armL: h ? [32 - 10 * wave(t, 0.03), 18, 78 - 4 * wave(t, 0.1), -22] : [4 - 58 * wave(t, 0.03), 12, 96 - 16 * wave(t, 0.1), 0],
    armR: w ? [-10 + 15 * wave(t, 0.03), 26, 82 + 6 * wave(t, 0.1), -6] : [4 + 58 * wave(t, 0.03), 12, 96 + 16 * wave(t, 0.1), 0],
    blade: w ? [34 + 6 * wave(t, 0.06), -24, 24] : null /* the elbow bent and the point up: a blade never goes over the ground */, handR: [0, 0, 0],
    footL: step(t, RUN), footR: step(t + 0.5, RUN),
  });
  if (!staff) return pose;
  // in one hand at the side, near its middle, with the head to the front
  return Object.assign(pose, staffRest(yaw, has), { hips: pose.hips, spine: [pose.spine[0], twist * 0.6, pose.spine[2]], head: [-8, -twist * 0.54, 0], armL: pose.armL, plant: 0, hold: [-0.86, -0.66 + 0.05 * wave(2 * t, 0.2), 0.16 + 0.2 * wave(t, 0.05)], blade: [46 - 5 * wave(t, 0.14), 12, 0], butt: 1.3 });
}

// ---------- key poses ----------
// Each blow has the same rhythm: the body gathers (short and low), waits a moment far back, and then everything goes at once: long in the blow, short and low
// where it lands. It stays there, so that the eye sees it, and comes back slower.
const ATTACK = [
  [0, {}],
  [0.12, { stretch: 0.92, root: [0, -0.1, -0.03], hips: [2, -24, 0], spine: [15, -34, 0], head: [-6, 28, 0], armR: [30, 48, 80, -8], armL: [38, 16, 58, -8], blade: [64, -24, 18], shield: [38, 16, 70, -16] }],
  [0.25, { stretch: 1.06, root: [-0.01, -0.035, -0.085], hips: [-5, -32, 0], spine: [-14, -46, -7], head: [0, 41, 0], armR: [108, 44, 50, -8], armL: [70, 8, 30, 0], blade: [118, -28, 10], footL: [0.006, 0.07, 0.15, 16, 6], footR: [0.01, 0, -0.1, 0, 42], shield: [58, 14, 56, -22] }],
  [0.35, { stretch: 1.075, root: [-0.012, -0.03, -0.1], hips: [-6, -35, 0], spine: [-18, -50, -8], head: [2, 44, 0], armR: [116, 42, 46, -10], armL: [78, 7, 24, 0], blade: [128, -30, 10], footL: [0.006, 0.1, 0.22, 20, 6], footR: [0.01, 0, -0.1, 0, 44], shield: [55, 18, 52, -24] }],
  [0.41, { stretch: 1.1, root: [0, -0.08, 0.1], hips: [6, -4, 0], spine: [12, -8, 2], head: [-6, 10, 0], armR: [138, 11, 6, 4], armL: [6, 24, 50, 0], blade: [85, 26, 0], footL: [0.006, 0, 0.36, 0, 6], footR: [0.01, 0, -0.1, -18, 36], shield: [30, 24, 65, -28] }],
  [0.47, { stretch: 1, root: [0, -0.15, 0.17], hips: [12, 14, 0], spine: [30, 22, 6], head: [-17, -16, 0], armR: [79, -1, 4, 4], armL: [-44, 30, 40, 0], blade: [6, 34, 0], footL: [0.006, 0, 0.36, 0, 6], footR: [0.01, 0, -0.1, -38, 32], shield: [6, 28, 74, -30] }],
  [0.55, { stretch: 0.9, root: [0, -0.19, 0.19], hips: [14, 18, 0], spine: [31, 24, 7], head: [-20, -24, 0], armR: [56, 16, 16, -4], armL: [-58, 34, 36, 0], blade: [-18, 24, 4], footL: [0.006, 0, 0.36, 0, 6], footR: [0.01, 0, -0.1, -44, 32], shield: [-10, 30, 74, -26] }],
  [0.7, { stretch: 0.93, root: [0, -0.18, 0.18], hips: [13, 17, 0], spine: [29, 23, 6], head: [-18, -22, 0], armR: [52, 16, 20, -4], armL: [-50, 32, 40, 0], blade: [-15, 23, 8], footL: [0.006, 0, 0.36, 0, 6], footR: [0.01, 0, -0.1, -42, 32], shield: [-6, 28, 72, -24] }],
  [0.86, { stretch: 1.02, root: [0, -0.07, 0.06], hips: [2, -4, 0], spine: [12, 0, 1], head: [-6, 2, 0], armR: [24, 10, 16, 0], armL: [4, 22, 58, 0], blade: [-18, 4, 28], footL: [0.006, 0.05, 0.22, 8, 6], footR: [0.01, 0, -0.1, -8, 34], shield: [14, 24, 64, -12] }],
  [1, {}],
];
// seen from behind, a blow across the body would end hidden by the back: there the blade comes down on the outer side of its own arm
const changed = (keys, by) => keys.map(([t, p], i) => [t, Object.assign({}, p, by[i])]);
const ATTACKBACK = changed(ATTACK, { 4: { spine: [12, -20, 2], armR: [134, 24, 8, -4], blade: [92, -14, 0] }, 5: { hips: [12, 2, 0], spine: [28, -4, 4], head: [-16, 4, 0], armR: [84, 30, 8, -6], blade: [14, -34, 6] }, 6: { hips: [14, 2, 0], spine: [30, -4, 5], head: [-19, 2, 0], armR: [56, 36, 18, -6], blade: [-14, -46, 10] }, 7: { hips: [13, 1, 0], spine: [28, -5, 4], head: [-17, 3, 0], armR: [52, 36, 22, -6], blade: [-12, -45, 12] }, 8: { spine: [12, -12, 1], head: [-6, 10, 0], armR: [22, 30, 28, 0], blade: [-16, -32, 30] } });
// seen from the front, it would end on its own boot: there it goes on to the other side
const ATTACKFRONT = changed(ATTACK, { 6: { armR: [60, 8, 20, -4], blade: [-10, 46, 4] }, 7: { armR: [56, 9, 24, -4], blade: [-8, 43, 8] } });
const THRUST = [
  [0, {}],
  [0.16, { stretch: 0.92, root: [0, -0.11, -0.05], hips: [2, -32, 0], spine: [10, -44, 0], head: [-7, 40, 0], armR: [-25, 22, 96, 0], armL: [44, 24, 70, -6], blade: [4, 4, 30], footR: [0.01, 0, -0.1, 0, 44], shield: [44, 20, 78, -20] }],
  [0.34, { stretch: 0.89, root: [0, -0.13, -0.1], hips: [3, -38, 0], spine: [12, -52, 0], head: [-8, 47, 0], armR: [-38, 22, 108, 0], armL: [50, 27, 76, -6], blade: [4, 4, 28], footL: [0.006, 0.05, 0.18, 14, 6], footR: [0.01, 0, -0.1, 0, 48], shield: [48, 18, 84, -24] }],
  [0.42, { stretch: 1.09, root: [0, -0.16, 0.22], hips: [10, 20, 0], spine: [18, 26, 0], head: [-15, -26, 0], armR: [81, 20, 14, -4], armL: [-52, 28, 20, 0], blade: [14, 2, 20], footL: [0.006, 0, 0.48, 0, 6], footR: [0.01, 0, -0.1, -40, 36], shield: [6, 30, 78, -28] }],
  [0.5, { stretch: 1.04, root: [0, -0.2, 0.28], hips: [12, 25, 0], spine: [21, 28, 0], head: [-18, -32, 0], armR: [83, 20, 13, -4], armL: [-66, 30, 10, 0], blade: [14, 2, 20], footL: [0.006, 0, 0.48, 0, 6], footR: [0.01, 0, -0.1, -48, 36], shield: [-4, 32, 78, -28] }],
  [0.66, { stretch: 1, root: [0, -0.19, 0.26], hips: [11, 23, 0], spine: [20, 26, 0], head: [-16, -28, 0], armR: [77, 20, 20, -4], armL: [-60, 29, 16, 0], blade: [11, 4, 20], footL: [0.006, 0, 0.48, 0, 6], footR: [0.01, 0, -0.1, -46, 36], shield: [0, 30, 76, -26] }],
  [0.84, { stretch: 1.01, root: [0, -0.08, 0.08], hips: [2, -4, 0], spine: [11, -4, 0], head: [-6, 4, 0], armR: [24, 16, 32, 0], armL: [4, 20, 50, 0], blade: [-6, -4, 40], footL: [0.006, 0.05, 0.25, 8, 6], footR: [0.01, 0, -0.1, -10, 36], shield: [14, 26, 64, -14] }],
  [1, {}],
];
const THRUSTBACK = changed(THRUST, { 3: { hips: [10, 8, 0], spine: [18, 8, 0], head: [-15, -10, 0], armR: [78, 40, 12, -4], blade: [14, -18, 20] }, 4: { hips: [12, 10, 0], spine: [21, 9, 0], head: [-18, -12, 0], armR: [80, 42, 12, -4], blade: [14, -19, 20] }, 5: { hips: [11, 9, 0], spine: [20, 8, 0], head: [-16, -10, 0], armR: [74, 38, 18, -4], blade: [11, -17, 20] } }); // beside the head, and not behind it
// the blade goes up across the body, the blow pushes it and the whole body back, and the knees stop it
const guard = (arm, side) => [
  [0, {}],
  [0.15, { stretch: 1.03, root: [0, -0.045, 0.02], hips: [0, -8, 0], spine: [6, -8, 0], head: [-5, 7, 0], armR: arm, armL: [28, 26, 88, -6], blade: [46, side * 0.6, 20], footL: [0.006, 0.035, 0.15, 8, 6] }],
  [0.28, { stretch: 0.96, root: [0, -0.085, 0.045], hips: [1, -7, 0], spine: [13, -6, 0], head: [-9, 5, 0], armR: [arm[0] + 6, arm[1], arm[2] - 6, 0], armL: [25, 28, 104, -10], blade: [64, side, 0], footL: [0.006, 0, 0.2, 0, 6] }],
  [0.38, { stretch: 0.91, root: [0, -0.09, -0.1], hips: [-5, -16, 0], spine: [-14, -26, -6], head: [0, 24, 0], armR: [arm[0] - 8, arm[1] + 14, arm[2] + 4, 0], armL: [18, 31, 110, -12], blade: [86, side * 0.7, 0], footL: [0.006, 0.01, 0.2, 20, 6], footR: [0.01, 0, -0.1, 0, 38] }],
  [0.52, { stretch: 0.92, root: [0, -0.14, -0.075], hips: [0, -14, 0], spine: [5, -20, -3], head: [-4, 18, 0], armR: [arm[0] - 7, arm[1] + 9, arm[2] + 4, 0], armL: [24, 28, 104, -10], blade: [76, side * 0.8, 0], footL: [0.006, 0, 0.2, 0, 6], footR: [0.01, 0, -0.1, 0, 38] }],
  [0.74, { stretch: 1, root: [0, -0.06, -0.01], hips: [0, -12, 0], spine: [7, -12, 0], head: [-5, 11, 0], armR: [arm[0] - 16, arm[1] + 6, arm[2], 0], armL: [18, 29, 78, -6], blade: [44, side * 0.6, 20], footL: [0.006, 0.02, 0.15, 4, 6] }],
  [1, {}],
];
// the shield goes up, the blow pushes the whole body back, and the knees stop it
const BLOCK = [
  [0, {}],
  [0.14, { stretch: 0.94, root: [0, -0.08, -0.02], hips: [0, -14, 0], spine: [13, -12, 0], head: [-7, 12, 0], armR: [-12, 25, 66, 0], armL: [44, 8, 84, -34], blade: [8, -22, 38] }],
  [0.28, { stretch: 0.95, root: [0, -0.13, 0.075], hips: [5, -18, 0], spine: [23, -10, 0], head: [-15, 14, 0], armR: [-34, 30, 92, 0], armL: [72, 4, 86, -50], blade: [26, -24, 36], footL: [0.006, 0, 0.26, 0, 6], footR: [0.01, 0, -0.1, -10, 40] }],
  [0.36, { stretch: 0.95, root: [0, -0.133, 0.082], hips: [5, -18, 0], spine: [24, -10, 0], head: [-16, 14, 0], armR: [-36, 30, 94, 0], armL: [74, 4, 86, -50], blade: [28, -24, 36], footL: [0.006, 0, 0.26, 0, 6], footR: [0.01, 0, -0.1, -11, 40] }],
  [0.43, { stretch: 0.88, root: [0, -0.14, -0.105], hips: [-6, -26, 0], spine: [-15, -30, -6], head: [2, 31, 0], armR: [-24, 38, 82, -6], armL: [66, 8, 100, -46], blade: [18, -28, 32], footL: [0.006, 0.01, 0.26, 24, 6], footR: [0.01, 0, -0.1, 0, 42] }],
  [0.55, { stretch: 0.89, root: [0, -0.18, -0.085], hips: [0, -24, 0], spine: [6, -24, -2], head: [-6, 27, 0], armR: [-21, 35, 80, -6], armL: [64, 6, 98, -50], blade: [14, -26, 32], footL: [0.006, 0, 0.26, 0, 6], footR: [0.01, 0, -0.1, 0, 42] }],
  [0.74, { stretch: 0.97, root: [0, -0.1, 0], hips: [1, -17, 0], spine: [12, -17, 0], head: [-8, 18, 0], armR: [-14, 28, 72, 0], armL: [54, 8, 86, -44], blade: [6, -23, 38], footL: [0.006, 0, 0.26, 0, 6], footR: [0.01, 0, -0.1, 0, 38] }],
  [0.88, { stretch: 1.01, root: [0, -0.05, 0], spine: [8, -18, 0], armR: [-7, 25, 48, 0], armL: [32, 15, 72, -20], footL: [0.006, 0.03, 0.16, 4, 6], blade: [-10, -20, 40] }],
  [1, {}],
];
// the free hand gathers the light at the chest, and opens to the front
const CAST = [
  [0, {}],
  [0.15, { stretch: 0.93, root: [0, -0.1, -0.02], hips: [2, -12, 0], spine: [18, -10, 0], head: [2, 8, 0], armR: [-12, 29, 58, 0], armL: [34, 0, 112, 0], blade: [2, -24, 38] }],
  [0.32, { stretch: 1.04, root: [0, -0.045, -0.08], hips: [-4, 6, 0], spine: [-9, 26, 0], head: [-2, -24, 0], armR: [-16, 34, 74, 0], armL: [6, 20, 132, 0], blade: [18, -12, 36], footL: [0.006, 0.06, 0.13, 14, 6], footR: [0.01, 0, -0.1, 0, 36] }],
  [0.42, { stretch: 1.06, root: [0, -0.035, -0.095], hips: [-5, 9, 0], spine: [-13, 32, 0], head: [0, -29, 0], armR: [-20, 36, 82, 0], armL: [-4, 24, 136, 0], blade: [24, -8, 36], footL: [0.006, 0.1, 0.2, 18, 6], footR: [0.01, 0, -0.1, 0, 36], open: [0, 0.4] }],
  [0.5, { stretch: 1.05, root: [0, -0.13, 0.14], hips: [8, -32, 0], spine: [22, -46, 0], head: [-15, 46, 0], armR: [-36, 48, 92, 0], armL: [96, 18, 6, 0], blade: [24, -44, 36], handL: [0, 78, -50], footL: [0.006, 0, 0.36, 0, 6], footR: [0.01, 0, -0.1, -26, 40], open: [0, 1] }],
  [0.6, { stretch: 0.97, root: [0, -0.155, 0.16], hips: [9, -34, 0], spine: [26, -50, 0], head: [-17, 50, 0], armR: [-41, 48, 95, 0], armL: [92, 20, 11, 0], blade: [18, -48, 36], handL: [0, 80, -56], footL: [0.006, 0, 0.36, 0, 6], footR: [0.01, 0, -0.1, -32, 40], open: [0, 1] }],
  [0.74, { stretch: 0.98, root: [0, -0.145, 0.15], hips: [8, -32, 0], spine: [23, -46, 0], head: [-15, 46, 0], armR: [-34, 44, 89, 0], armL: [86, 18, 17, 0], blade: [16, -44, 36], handL: [0, 72, -46], footL: [0.006, 0, 0.36, 0, 6], footR: [0.01, 0, -0.1, -28, 40], open: [0, 0.9] }],
  [0.88, { stretch: 1.02, root: [0, -0.06, 0.05], hips: [2, -18, 0], spine: [10, -24, 0], head: [-6, 22, 0], armR: [-12, 28, 56, 0], armL: [44, 14, 54, 0], blade: [-6, -26, 38], footL: [0.006, 0.05, 0.22, 6, 6], footR: [0.01, 0, -0.1, -6, 36], open: [0, 0.3], handL: [0, 20, -10] }],
  [1, {}],
];
// seen from the front or from behind, the two hands would meet before the body: the chest turns less, and the open hand stays on its own side
const CASTWIDE = changed(CAST, { 4: { hips: [8, -18, 0], spine: [22, -14, 0], head: [-15, 14, 0], armL: [98, 26, 6, 0] }, 5: { hips: [9, -19, 0], spine: [26, -16, 0], head: [-17, 15, 0], armL: [94, 28, 11, 0] }, 6: { hips: [8, -18, 0], spine: [23, -15, 0], head: [-15, 14, 0], armL: [88, 25, 17, 0] }, 7: { spine: [10, -16, 0], head: [-6, 14, 0] } });
// ---------- the same blows with a long weapon ----------
// Both hands hold it, one at each side of its lower half, and it never goes through the body: see hold, butt and left in turnaround.js.
// beside: a place counted from the one of the guard, which depends on the direction: there it leaves the face free.
const beside = (yaw, out, up, front) => { const [x, z] = sideOf(yaw); return [x - out, up, z + front]; };
// how upright it comes back: seen from a diagonal its head would pass in front of the face
const upright = (yaw, from) => from + 110 * Math.max(0, -sideOf(yaw)[0] - 0.84);
const withStaff = (keys, arms) => keys.map(([t, p], i) => [t, arms[i] ? Object.assign({}, p, { armR: undefined, plant: 0 }, arms[i]) : p]).map(([t, p]) => { const q = Object.assign({}, p); if (q.armR === undefined) delete q.armR; return [t, q]; });
// over the right shoulder, and down to the front
const STAFFATTACK = (yaw) => withStaff(ATTACK, [null,
  { hold: beside(yaw, -0.1, -0.15, 0.06), blade: [92, 10, 0], butt: 1.15, left: [0.45, -0.4] },
  { hold: [-0.72, 0.3, -0.02], blade: [122, 26, 0], butt: 0.9, left: [1, -0.62] },
  { hold: [-0.74, 0.34, -0.1], blade: [132, 28, 0], butt: 0.9, left: [1, -0.62] },
  { hold: [-0.28, 0.08, 0.78], blade: [78, 3, 0], butt: 0.87, left: [1, -0.61], elbow: [25, 32] },
  { hold: [0.05, -0.52, 0.8], blade: [25, 4, 0], butt: 0.8, left: [1, -0.53], elbow: [20, 38] },
  { spine: [40, 32, 9], hold: [-0.12, -0.73, 0.58], blade: [2, -4, 0], butt: 0.77, left: [1, -0.63], elbow: [47, 66] },
  { spine: [37, 30, 8], hold: [-0.1, -0.78, 0.58], blade: [2, 13, 0], butt: 0.76, left: [1, -0.68], elbow: [47, 51] },
  { hold: beside(yaw, 0.14, -0.58, -0.02), blade: [upright(yaw, 55), 14, 0], butt: 1.1, left: [0.2, -0.5], elbow: [46, 22] }, null]);
// the right hand pushes near the end, and the left one guides in front
const STAFFTHRUST = (yaw) => withStaff(THRUST, [null,
  { hold: [-0.55, -0.75, 0.1], blade: [14, 18, 0], butt: 0.7, left: [0.85, 0.62] },
  { hold: [-0.56, -0.8, -0.08], blade: [8, 20, 0], butt: 0.6, left: [1, 0.72] },
  { spine: [22, 2, 0], head: [-15, 2, 0], hold: [-0.34, -0.39, 0.02], blade: [13, 11, 0], butt: 0.48, left: [1, 0.64] },
  { spine: [27, 4, 0], head: [-18, 0, 0], hold: [-0.34, -0.39, 0.02], blade: [11, 14, 0], butt: 0.5, left: [1, 0.64] },
  { spine: [25, 3, 0], head: [-16, 0, 0], hold: [-0.34, -0.43, 0], blade: [11, 8, 0], butt: 0.56, left: [1, 0.6] },
  { hold: beside(yaw, -0.05, -0.51, 0.04), blade: [upright(yaw, 60), 12, 0], butt: 1.12, left: [0.15, 0.25], elbow: [25, 2] }, null]);
// it goes up, and then its head falls to the front: the spell leaves from it
const STAFFCAST = (yaw) => withStaff(CAST, [null,
  { hold: beside(yaw, 0, -0.42, 0.02), blade: [85, 6, 0], butt: 1.45 },
  { hold: beside(yaw, 0.03, 0.15, -0.04), blade: [92, 6, 0], butt: 1.37, elbow: [22, 0] },
  { hold: beside(yaw, 0.02, 0.17, -0.07), blade: [101, 9, 0], butt: 1.3, elbow: [14, 0] },
  { spine: [20, 12, 0], head: [-14, -12, 0], armL: [60, 10, 30, 0], hold: [-0.82, -0.3, 0.66], blade: [64, 12, 0], butt: 1.45 },
  { spine: [24, 20, 0], head: [-16, -20, 0], armL: [24, 30, 40, 0], hold: [-0.82, -0.5, 0.72], blade: [48, 13, 0], butt: 1.5 },
  { spine: [21, 18, 0], head: [-14, -18, 0], armL: [20, 28, 44, 0], hold: [-0.82, -0.48, 0.7], blade: [51, 13, 0], butt: 1.5 },
  { hold: beside(yaw, 0.02, -0.42, 0.01), blade: [78, 3, 0], butt: 1.46 }, null]);
// the shield stops the blow, and the staff stays on the ground beside it: the hand goes up a little, so that the wrist rests
const STAFFBLOCK = (yaw) => withStaff(BLOCK, BLOCK.map((k, i) => (i && i < BLOCK.length - 1 ? { hold: beside(yaw, 0, -0.2, 0), blade: staffRest(yaw, {}).blade, plant: 1 } : null)));
// across the picture, with the hands far from each other: [place of the right hand, to where it points, turn of the body]
const ACROSS = [[[-0.5, 0.04, 0.82], -73, 0], [[-0.86, 0.06, 0.4], -128, -14], [[0.1, 0.02, 0.84], -42, 26]];
const STAFFGUARD = (yaw) => {
  const q = Math.round(same(yaw) / 45) % 8, [[x, y, z], to, twist] = ACROSS[q % 4 === 0 ? 0 : q % 4 === 1 ? 1 : 2], [x0, z0] = sideOf(yaw);
  const turnOf = (bend, turn, lean, nod) => ({ spine: [bend, turn + twist, lean], head: [nod, -turn - twist, 0] });
  // k: from the place of the guard (0) to across the picture (1). out, up, back: a little beside that place
  const key = (k, body, [out, up, back], [elev, side], more) => Object.assign({}, body, { hold: [lerp(x0, x, k) - out, lerp(-0.3, y, k) + up, lerp(z0, z, k) - back], blade: [lerp(84, elev, k), lerp(-90, to, k) + side, 0], butt: 1.35, left: [smooth(0.3, 1, k), -1] }, more);
  return withStaff(guard([62, 8, 56, 0], 46), [null,
    key(0.55, turnOf(6, -4, 0, -5), [0.02, -0.02, -0.07], [55, -3], { butt: 1.3, elbow: [12, 0] }),
    key(1, turnOf(13, -2, 0, -9), [-0.05, 0.04, -0.02], [33, 3], { butt: 1.45, left: [1, -0.97] }),
    key(1, turnOf(-10, -8, -5, 0), [0, 0.04, 0.19], [41, 0], { butt: 1.31 }),
    key(1, turnOf(5, -6, -3, -4), [-0.02, 0, 0.13], [34, 1], { left: [1, -0.97], elbow: [3, 9] }),
    key(0.5, turnOf(7, -4, 0, -5), [0.12, 0, -0.18], [50, -12], { butt: 1.24, left: [smooth(0.3, 1, 0.5), -0.98], elbow: [5, -13] }), null]);
};

const HURT = [
  [0, { stretch: 1.02, root: [0, -0.04, -0.03], spine: [-8, -4, 0], head: [-8, 6, 0], armR: [42, 30, 10, 0], armL: [26, 32, 56, 0], blade: [18, -28, 40] }],
  [0.16, { stretch: 1.05, root: [0, -0.03, -0.12], hips: [-10, 6, 4], spine: [-30, 20, 9], head: [-16, -8, 10], armR: [84, 57, 10, 0], armL: [64, 64, 40, 0], blade: [55, -60, 14], footL: [0.006, 0.03, 0.14, 26, 6], footR: [0.01, 0.045, -0.17, -10, 30] }],
  [0.34, { stretch: 0.92, root: [0, -0.11, -0.15], hips: [0, 2, 4], spine: [6, 10, 6], head: [14, -2, 8], armR: [50, 38, 28, 0], armL: [40, 40, 70, 0], blade: [34, -30, 16], footL: [0.006, 0, 0.1, 4, 6], footR: [0.01, 0, -0.3, 0, 30] }],
  [0.54, { stretch: 0.9, root: [0, -0.14, -0.12], hips: [6, -4, 0], spine: [28, -4, 2], head: [16, 4, 2], armR: [38, 20, 20, -4], armL: [30, 18, 84, 0], blade: [-8, -23, 24], footR: [0.01, 0, -0.3, 0, 30] }],
  [0.8, { stretch: 0.98, root: [0, -0.07, -0.04], hips: [1, -10, 0], spine: [14, -14, 0], head: [0, 12, 0], armR: [22, 24, 14, 0], armL: [24, 19, 72, 0], blade: [-25, -20, 40], footR: [0.01, 0.03, -0.18, 0, 32] }],
  [1, {}],
];
const STAFFHURT = (yaw) => withStaff(HURT, [
  { hold: beside(yaw, 0, -0.3, 0.04), blade: [90, 0, 0], butt: 1.5 }, { hold: beside(yaw, 0.1, -0.04, 0.1), blade: [100, 20, 0], butt: 1.5 }, { hold: beside(yaw, 0.08, -0.3, 0.06), blade: [94, 10, 0], butt: 1.5 },
  { hold: beside(yaw, 0.04, -0.34, 0.12), blade: [88, 0, 0], butt: 1.5, plant: 0.6 }, { hold: beside(yaw, 0, -0.4, 0.04), blade: [88, 0, 0], butt: 1.5, plant: 1 }, null]);
// to the knees, a moment there, and then down: the fall gets faster until the ground stops it
const DIE = [
  [0, { spine: [-14, 6, 0], head: [-16, 0, 0], armR: [38, 36, 44, 0], armL: [36, 38, 44, 0], legL: [18, 7, 20, 0], legR: [-10, 8, 28, 0] }],
  [0.1, { z: -0.01, turn: 0.1, spine: [-10, 4, 2], head: [-10, 0, 0], armR: [38, 34, 42, 0], armL: [40, 32, 54, 0], legL: [28, 7, 44, 0], legR: [-4, 8, 46, -8] }],
  [0.3, { z: -0.03, turn: 0.45, pitch: 4, spine: [22, -6, 4], head: [20, 0, 0], armR: [34, 26, 30, 0], armL: [44, 18, 76, 0], legL: [56, 6, 92, 0], legR: [8, 7, 82, -30], handR: [44, 0, -10] }],
  [0.42, { z: -0.04, turn: 0.62, pitch: 7, spine: [27, -4, 4], head: [25, 0, 0], armR: [32, 26, 30, 0], armL: [44, 20, 72, 0], legL: [54, 6, 94, 0], legR: [8, 7, 86, -32], handR: [46, 0, -10] }],
  [0.56, { z: -0.08, turn: 0.85, pitch: 26, spine: [24, 0, 4], head: [20, 0, 0], armR: [54, 30, 22, 0], armL: [56, 24, 50, 0], legL: [35, 6, 88, -20], legR: [6, 7, 86, -40], handR: [60, 0, -10] }],
  [0.68, { z: -0.17, turn: 1, pitch: 62, spine: [11, 4, 2], head: [0, 10, 0], armR: [108, 30, 20, 0], armL: [82, 36, 50, 0], legL: [15, 7, 44, -38], legR: [2, 8, 42, -50], handR: [70, 0, -8] }],
  [0.76, { z: -0.235, turn: 1, pitch: 88, spine: [0, 4, 0], head: [-12, 32, 0], armR: [136, 30, 24, 0], armL: [60, 50, 60, 0], legL: [2, 9, 20, -62], legR: [-4, 9, 10, -66], handR: [64, 0, 0] }],
  [0.82, { z: -0.24, turn: 1, pitch: 86, spine: [-3, 4, 0], head: [-14, 36, 0], armR: [134, 30, 26, 0], armL: [60, 50, 62, 0], legL: [1, 9, 17, -63], legR: [-4, 9, 7, -67], handR: [62, 0, 0] }],
  [0.9, { z: -0.24, turn: 1, pitch: 89, spine: [0, 4, 0], head: [-6, 40, 0], armR: [136, 30, 24, 0], armL: [60, 50, 60, 0], legL: [0, 9, 14, -64], legR: [-4, 9, 4, -68], handR: [64, 0, 0] }],
  [1, { z: -0.24, turn: 1, pitch: 89, spine: [0, 4, 0], head: [-6, 40, 0], armR: [136, 30, 24, 0], armL: [60, 50, 60, 0], legL: [0, 9, 14, -64], legR: [-4, 9, 4, -68], handR: [64, 0, 0] }],
];

// on the knees it still holds the staff upright, and then the staff falls beside it
const STAFFDIE = withStaff(DIE, [
  { hold: [-0.86, -0.36, 0.4], blade: [90, 0, 0], butt: 1.45 }, { hold: [-0.88, -0.34, 0.42], blade: [88, 0, 0], butt: 1.42 }, { hold: [-0.92, -0.06, 0.62], blade: [90, 0, 0], butt: 1.42 }, { hold: [-0.92, -0.04, 0.6], blade: [92, 0, 0], butt: 1.42 },
  { hold: [-0.96, 0.1, 0.56], blade: [98, 0, 0], butt: 1.42 }, { hold: [-1, 0.34, 0.5], blade: [92, 0, 0], butt: 1.42 }, { hold: [-1.09, 0.36, 0.27], blade: [94, 0, 0], butt: 1.42, elbow: [30, 0] }, { hold: [-1.09, 0.36, 0.29], blade: [93, 0, 0], butt: 1.42, elbow: [30, 0] },
  { hold: [-1.09, 0.36, 0.27], blade: [94, 0, 0], butt: 1.42, elbow: [30, 0] }, { hold: [-1.09, 0.36, 0.27], blade: [94, 0, 0], butt: 1.42, elbow: [30, 0] }]);

/**
 * duration: milliseconds. rate: part of the frames per second that it needs (a slow movement needs fewer). wind: how hard the air pushes the cape.
 * effects, in time from 0 to 1: trail [from, to] and pierce follow the blade; hit { time, at: place on the blade, or on: 'shield' }; steps: when each foot touches the ground; fall.
 * way: how far the ground goes in one cycle, in the same lengths as the feet; from it the game knows how fast to move the figure.
 * event: { time, at: 'weapon', 'shield' or 'hand.L', along: for a weapon, 0 = the hand, 1 = its point }: when and where the blow lands or the spell leaves; the game puts its own effect there.
 */
const MOTIONS = {
  idle: { duration: 1500, rate: 0.6, loop: true, pose: idle, wind: 0 },
  walk: { duration: 800, loop: true, pose: walk, wind: 9, way: way(WALK) },
  run: { duration: 540, rate: 1.1, loop: true, pose: run, wind: 38, way: way(RUN), effects: { steps: [[0, 'L'], [0.5, 'R']] } },
  attack: { duration: 720, rate: 1.15, keys: ATTACK, by: [{ yaws: [180], keys: ATTACKBACK }, { yaws: [0], keys: ATTACKFRONT }], event: { time: 0.46, at: 'weapon' }, staff: { keys: STAFFATTACK }, effects: { trail: [0.37, 0.58] } },
  thrust: { duration: 700, rate: 1.15, keys: THRUST, by: { yaws: [180], keys: THRUSTBACK }, event: { time: 0.43, at: 'weapon', along: 1 }, staff: { keys: STAFFTHRUST }, effects: { pierce: 0.42, hit: { time: 0.43, at: 1, size: 0.48, sparks: 12, tilt: 10 } } },
  cast: { duration: 900, keys: CAST, by: { yaws: [0, 180], keys: CASTWIDE }, event: { time: 0.5, at: 'hand.L' }, staff: { keys: STAFFCAST, event: { time: 0.59, at: 'weapon', along: 1 } } },
  // seen from the left front, a blade that crosses the body points to the camera: there the guard is upright
  parry: { duration: 660, keys: guard([62, 8, 56, 0], 46), by: [{ yaws: [270, 315], keys: guard([62, 4, 60, 0], 10) }, { yaws: [45], keys: guard([62, 18, 56, 0], 20) /* not over the face */ }], event: { time: 0.33, at: 'weapon', along: 0.45 }, staff: { keys: STAFFGUARD }, effects: { hit: { time: 0.33, at: 0.45, size: 0.55, sparks: 20, tilt: 30 } } },
  block: { duration: 720, keys: BLOCK, event: { time: 0.4, at: 'shield' }, staff: { keys: STAFFBLOCK }, effects: { hit: { time: 0.4, on: 'shield', size: 0.55, sparks: 16, tilt: 90 } } },
  hurt: { duration: 560, keys: HURT, staff: { keys: STAFFHURT } },
  die: { duration: 1350, keys: DIE, staff: { keys: STAFFDIE }, rest: { blade: null, footL: null, footR: null, root: [0, 0, 0], hips: [0, 0, 0], spine: [5, -14, 0], head: [-2, 12, 0] }, effects: { fall: 0.755 } },
};

/** A pose with what it does not say; its own handR is used in place of the direction of the weapon. */
const whole = (pose, rest) => Object.assign({}, rest || STAND, pose.handR && !pose.blade ? { blade: null } : {}, pose);

/** The cape is a pendulum on the shoulders: it arrives late, goes too far and comes back. Returns its pose for any time. */
function cloth(at, def) {
  const N = 240, loop = !!def.loop, T = def.duration / 1000, dt = T / N, wind = def.wind || 0, table = [], rest = 4 + wind;
  const where = (i) => { const p = at(loop ? part(i / N) : clamp(i / N, 0, 1)), r = p.root || [0, 0, 0], lean = (p.spine[0] * Math.PI) / 180; return [r[0] - Math.sin((p.spine[2] * Math.PI) / 180) * 0.3, r[2] + (p.z || 0) + Math.sin(lean) * 0.3, r[1] + (p.y || 0), p.spine[1]]; };
  const path = Array.from({ length: N + 3 }, (_, i) => where(i - 1)), acc = (i, c) => (path[i + 2][c] - 2 * path[i + 1][c] + path[i][c]) / (dt * dt), speed = (i) => Math.hypot(path[i + 2][1] - path[i + 1][1], path[i + 2][0] - path[i + 1][0]) / dt + (Math.abs(path[i + 2][3] - path[i + 1][3]) / dt) * 0.002;
  let a = rest, va = 0, b = 0, vb = 0, air = 0;
  for (let turn = 0; turn < (loop ? 5 : 1); turn++) for (let i = 0; i < N; i++) {
    const k = 62, c = 6.5; // about 1.2 swings each second, and they die out soon
    va += (-k * (a - rest) - c * va + clamp(acc(i, 1), -30, 30) * 95 + clamp(acc(i, 2), -20, 20) * (wind ? 40 : 18)) * dt; a = clamp(a + va * dt, -4, 66);
    vb += (-k * b - c * vb - clamp(acc(i, 0), -20, 20) * 80 - clamp(acc(i, 3), -6000, 6000) * 0.16) * dt; b = clamp(b + vb * dt, -22, 22);
    air = lerp(air, clamp(0.45 + wind * 0.028 + speed(i) * 1.1, 0, 2), 0.06);
    table[i] = [a, b, air];
  }
  const loops = Math.max(1, Math.round(T * (1 + wind * 0.05)));
  return (t) => { const x = (loop ? part(t) : clamp(t, 0, 1)) * N, i = Math.floor(x), p = table[loop ? i % N : Math.min(N - 1, i)], q = table[loop ? (i + 1) % N : Math.min(N - 1, i + 1)], f = x - i; return [lerp(p[0], q[0], f), lerp(p[1], q[1], f), lerp(p[2], q[2], f), t * loops]; };
}

/** Hair is a softer pendulum on the head. Returns [sideways, up, forward], in parts of the height of the figure. */
function swing(at, def) {
  const N = 240, loop = !!def.loop, dt = def.duration / 1000 / N, wind = (def.wind || 0) * 0.0005, table = [], rad = Math.PI / 180;
  const where = (i) => { const p = at(loop ? part(i / N) : clamp(i / N, 0, 1)), r = p.root || [0, 0, 0], long = 0.4 * (p.stretch || 1), lean = (p.spine[0] + (p.pitch || 0)) * rad, yaw = (p.spine[1] + p.head[1]) * rad; return [r[0] - Math.sin(p.spine[2] * rad) * long + Math.sin(yaw) * 0.05, r[1] + Math.cos(lean) * long, r[2] + (p.z || 0) + Math.sin(lean) * long]; };
  const path = Array.from({ length: N + 3 }, (_, i) => where(i - 1)), x = [0, 0, -wind], v = [0, 0, 0], k = 190, c = 13, most = [0.036, 0.022, 0.038];
  for (let turn = 0; turn < (loop ? 6 : 1); turn++) for (let i = 0; i < N; i++) {
    for (let e = 0; e < 3; e++) { const acc = clamp((path[i + 2][e] - 2 * path[i + 1][e] + path[i][e]) / (dt * dt), -28, 28); v[e] += (-k * (x[e] + (e === 2 ? wind : 0)) - c * v[e] - acc * 1.1) * dt; x[e] += v[e] * dt; }
    table[i] = x.map((q, e) => most[e] * Math.tanh(q / most[e])); // never more than a little
  }
  return (t) => { const q = (loop ? part(t) : clamp(t, 0, 1)) * N, i = Math.floor(q), a = table[loop ? i % N : Math.min(N - 1, i)], b = table[loop ? (i + 1) % N : Math.min(N - 1, i + 1)]; return a.map((w, e) => lerp(w, b[e], q - i)); };
}

/**
 * Check and complete a movement: { duration, loop, pose: (t) => pose or keys: [[time, pose], ...], rest, rate, wind, effects, cape, hair, way, by: { yaws, keys } or a list of them }: other keys for some directions.
 * Times go from 0 to 1. pose(t, yaw, has) also gets the direction and what the figure holds: has = { weapon, shield, staff }; staff: { keys, event } for a long weapon; its keys can be a function of the direction.
 */
function motion(def, name) {
  const fail = (m) => { throw new Error('Animation ' + name + ': ' + m); };
  if (!def || (typeof def.pose !== 'function' && (!Array.isArray(def.keys) || !def.keys.length))) fail('needs pose: (t) => pose, or keys: [[time, pose], ...]');
  if (!(def.duration > 0 && def.duration < Infinity)) fail('duration must be a number of milliseconds, more than 0');
  for (const e of [def.event, def.staff && def.staff.event]) if (e && !(e.time >= 0 && e.time <= 1 && ['weapon', 'shield', 'hand.L', 'hand.R'].includes(e.at))) fail('event needs time from 0 to 1 and at: weapon, shield, hand.L or hand.R');
  for (const e of [def.event, def.staff && def.staff.event]) if (e && e.along != null && !(e.along >= 0 && e.along <= 1.5)) fail('event: along must be from 0 (the hand) to 1 (the point of the weapon)');
  const sides = [].concat(def.by || []); for (const e of sides) if (!e || !Array.isArray(e.yaws) || !Array.isArray(e.keys) || !e.keys.length) fail('by needs yaws: [degrees, ...] and keys: [[time, pose], ...]');
  const own = def.staff && def.staff.keys, known = new Map(), staffKeys = (yaw) => { if (typeof own !== 'function') return own; const k = same(yaw); if (!known.has(k)) known.set(k, own(k)); return known.get(k); };
  const check = (p, where) => {
    if (!p || typeof p !== 'object' || Array.isArray(p)) fail(where + ' needs a pose, like { armR: [40, 10, 60, 0] }');
    for (const [k, v] of Object.entries(p)) {
      const n = SIZES[k]; if (n === undefined) fail(where + ': unknown part ' + k + ' (have ' + Object.keys(SIZES).join(', ') + ')');
      if (v == null && n) continue; // as in the pose at rest
      const list = n ? v : [v]; if (!Array.isArray(list) || (n && list.length !== n && !(n > 4 && list.length === 4)) || !list.every(Number.isFinite)) fail(where + ': ' + k + ' needs ' + (n ? n + ' numbers' : 'a number'));
      if (k === 'stretch' && !(v >= 0.3 && v <= 3)) fail(where + ': stretch must be from 0.3 to 3');
    }
    return p;
  };
  const ordered = (keys) => keys.every((k, i) => Array.isArray(k) && k[0] >= 0 && k[0] <= 1 && (!i || k[0] > keys[i - 1][0]));
  if ([def, ...sides].some((e) => e.keys && !ordered(e.keys)) || (Array.isArray(staffKeys(0)) && !ordered(staffKeys(0)))) fail('the times of the keys must grow from 0 to 1');
  for (const [what, keys] of [['key', def.keys], ['staff key', staffKeys(0)], ...sides.map((e) => ['by key', e.keys])]) for (const k of Array.isArray(keys) ? keys : []) check(k[1], what + ' ' + k[0]);
  if (def.rest) check(def.rest, 'rest'); if (typeof def.pose === 'function') check(def.pose(0, 0, {}), 'pose');
  // a movement that turns the hand does not say where the weapon points
  const hand = def.keys && def.keys.some((k) => k[1].handR) && !def.keys.some((k) => k[1].blade), rest = Object.assign({}, STAND, hand ? { blade: null } : {}, def.rest);
  // an arm with a shield has keys of its own: it covers the body while the other one strikes
  const arms = new Map(), armed = (keys, shield) => {
    if (!keys.some((k) => k[1].shield)) return keys;
    const id = arms.get(keys) || [null, null], i = shield ? 1 : 0; arms.set(keys, id);
    return id[i] || (id[i] = keys.map(([t, p]) => { const q = Object.assign({}, p); if (shield && q.shield) q.armL = q.shield; delete q.shield; return [t, q]; }));
  };
  const raw = (t, yaw, has) => {
    const h = has || {}, base = h.staff && (rest.blade || own) ? Object.assign({}, rest, staffRest(yaw, h)) : rest;
    if (def.pose) return whole(def.pose(t, yaw, h), base);
    return turn.poseAt(armed(h.staff && own ? staffKeys(yaw) : (sides.find((e) => e.yaws.includes(same(yaw))) || def).keys, h.shield && !h.staff), t, def.loop, base);
  };
  let cape = def.cape, hair = def.hair;
  const at = (t, yaw, has) => { const p = raw(t, yaw || 0, has); if (!p.cape) { cape = cape || cloth((v) => raw(v, 0), def); p.cape = cape(t); } if (!p.hair) { hair = hair || swing((v) => raw(v, 0), def); p.hair = hair(t); } p.grip = [has && has.weapon ? 1 : 0, has && has.staff && p.hold && p.left ? p.left[0] : 0, has && has.staff ? 1 : 0]; if (has && has.staff && p.hold) { const M = turn.camera(turn.turned(yaw || 0, p), 0); p.tool = has.staff; p.girth = has.girth; p.eye = [M[6], M[7], M[8]]; } return p; };
  /** Number of frames and their times for a wanted speed. The frame of the event shows the very moment of the blow, and not the one just before or after it. */
  const frames = (fps) => {
    const n = Math.max(def.loop ? 4 : 2, Math.round((def.duration / 1000) * fps * (def.rate || 1))), times = Array.from({ length: n }, (_, i) => (def.loop ? i / n : i / (n - 1)));
    if (!def.loop && def.event) { const i = Math.round(def.event.time * (n - 1)); if (i > 0 && i < n - 1) times[i] = def.event.time; }
    return { count: n, ms: Math.max(1, Math.round(def.duration / n)), times };
  };
  if (def.staff && !(Array.isArray(staffKeys(0)) && staffKeys(0).length)) fail('staff needs keys: [[time, pose], ...]');
  return { name, duration: def.duration, loop: !!def.loop, hold: def.hold || 0, effects: def.effects || null, event: def.event || null, way: def.way || 0, staff: def.staff || null, at, frames };
}
return { MOTIONS, STAND, motion, step, whole };
});
