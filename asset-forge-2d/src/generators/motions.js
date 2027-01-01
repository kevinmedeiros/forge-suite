// Asset Forge 2D - movements of a figure made from a turnaround sheet.
// A movement is a smooth function of time, not a list of frames: the number of frames is a choice of the one who renders.
// Angles are degrees, lengths are fractions of the height. root: [sideways, up, forward] place of the hips; hips: their turn [forward, twist, lean];
// foot: [sideways, height, forward, toes up, toes out]: the foot stays there and the leg follows; arm: [forward, sideways, elbow, twist];
// hand: turn of the hand; spine: [bend forward, twist, lean]; head: [nod, turn, tilt]; pitch: falls forward; turn: 0 to 1, turns to the side of the picture.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./turnaround'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.motions = factory(root.AF2D.turnaround); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (turn) {
'use strict';
const { clamp, lerp, smooth } = turn, TAU = 2 * Math.PI, wave = (t, late) => Math.cos(TAU * (t - (late || 0))), part = (t) => t - Math.floor(t);

/** Guard: left foot in front, shoulders turned to the weapon side, the left hand free. Every movement begins and ends in it. */
const STAND = { y: 0, z: 0, pitch: 0, turn: 0, root: [0, -0.024, 0], hips: [0, -8, 0], spine: [5, -16, 0], head: [-2, 14, 0], armR: [8, 25, 30, 0], armL: [14, 20, 44, 0], legR: [0, 4, 0, 0], legL: [0, 4, 0, 0], footL: [0.012, 0, 0.1, 0, 4], footR: [0.014, 0, -0.1, 0, 26], handR: [46, 38, 0], handL: [0, 0, 0] };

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
const WALK = { stand: 0.6, front: 0.2, back: 0.215, heel: 24, toe: 52, roll: 0.5, lift: 0.055 }, RUN = { stand: 0.34, front: 0.17, back: 0.29, heel: 10, toe: 66, roll: 0.3, lift: 0.2, early: 0.72 };

function idle(t) {
  // one breath: the chest opens, then the arms and the sword follow
  const b = wave(t), late = wave(t, 0.09), low = wave(t, 0.05), side = Math.sin(TAU * t);
  return Object.assign({}, STAND, { root: [0.005 * side, -0.027 + 0.006 * low, 0.003 * b], hips: [0, -8 + 1.2 * side, 0.6 * side], spine: [5.6 - 2.2 * b, -16 + 1.5 * side, 0.5 * side], head: [-2.5 + 1.6 * late, 14 - 1.2 * side, 0], armR: [7 - 2.4 * late, 26.5 + 2.2 * late, 31 - 2 * late, 0], armL: [13 - 3 * late, 21 + 2.2 * late, 43 - 3.5 * late, 0], handR: [44 - 3.5 * wave(t, 0.14), 38, 0] });
}
function walk(t) {
  const s = wave(t), twist = 7 * wave(t, 0.01);
  return Object.assign({}, STAND, {
    root: [0.011 * wave(t, 0.3), -0.034 - 0.013 * Math.cos(2 * TAU * (t - 0.04)), 0.004 * Math.cos(2 * TAU * (t - 0.18))], hips: [2, -7 * s, 2.6 * wave(t, 0.28)],
    spine: [6 + 1.3 * Math.cos(2 * TAU * (t - 0.1)), twist, -1.4 * wave(t, 0.3)], head: [-4 - 1.2 * Math.cos(2 * TAU * (t - 0.16)), -twist * 0.85, 0.7 * wave(t, 0.3)],
    armL: [1 - 25 * wave(t, 0.03), 14, 28 - 11 * wave(t, 0.11), 0], armR: [8 + 14 * wave(t, 0.04), 21, 30 + 3 * wave(t, 0.14), 0], handR: [40 - 4 * wave(t, 0.16), 34, 0],
    footL: step(t, WALK), footR: step(t + 0.5, WALK),
  });
}
function run(t) {
  const s = wave(t, 0.02), twist = 13 * wave(t, 0.03);
  return Object.assign({}, STAND, {
    root: [0.008 * wave(t, 0.18), -0.046 - 0.026 * Math.cos(2 * TAU * (t - 0.14)), 0.006 * Math.cos(2 * TAU * (t - 0.35))], hips: [9, -11 * s, 3 * wave(t, 0.16)],
    spine: [17 + 2 * Math.cos(2 * TAU * (t - 0.2)), twist, -1.6 * wave(t, 0.18)], head: [-12 - 2 * Math.cos(2 * TAU * (t - 0.26)), -twist * 0.85, 0],
    armL: [2 - 44 * wave(t, 0.03), 14, 78 - 14 * wave(t, 0.1), 0], armR: [3 + 28 * wave(t, 0.04), 22, 56 + 6 * wave(t, 0.13), 0], handR: [60 - 6 * wave(t, 0.16), 26, 0],
    footL: step(t, RUN), footR: step(t + 0.5, RUN),
  });
}

// ---------- key poses ----------
const ATTACK = [
  [0, {}],
  [0.1, { root: [0, -0.036, -0.012], spine: [8, -20, 0], head: [-4, 18, 0], armR: [24, 30, 46, 0], armL: [22, 20, 46, 0], handR: [40, 30, 0] }],
  [0.27, { root: [0, -0.03, -0.045], hips: [-2, -20, 0], spine: [-5, -40, -4], head: [2, 36, 0], armR: [126, 40, 76, 0], armL: [48, 18, 42, 0], handR: [6, 0, -10], footL: [0.012, 0.012, 0.09, 6, 4] }],
  [0.37, { root: [0, -0.028, -0.05], hips: [-3, -22, 0], spine: [-7, -43, -4], head: [2, 38, 0], armR: [146, 36, 72, 0], armL: [54, 17, 36, 0], handR: [-4, 0, -8], footL: [0.012, 0.045, 0.16, 10, 4], footR: [0.014, 0, -0.1, 0, 32] }],
  [0.46, { root: [0, -0.082, 0.085], hips: [4, 2, 0], spine: [12, 4, 0], head: [-6, -2, 0], armR: [106, 8, 16, 0], armL: [10, 24, 48, 0], handR: [54, 0, 0], footL: [0.012, 0, 0.3, 0, 4], footR: [0.014, 0, -0.1, -16, 30] }],
  [0.53, { root: [0, -0.108, 0.125], hips: [6, 14, 0], spine: [20, 32, 3], head: [-11, -26, 0], armR: [58, -16, 10, 0], armL: [-26, 28, 46, 0], handR: [76, 0, 6], footL: [0.012, 0, 0.3, 0, 4], footR: [0.014, 0, -0.1, -30, 28] }],
  [0.62, { root: [0, -0.112, 0.132], hips: [6, 18, 0], spine: [22, 42, 4], head: [-12, -34, 0], armR: [32, -30, 22, 0], armL: [-34, 29, 46, 0], handR: [70, 0, 12], footL: [0.012, 0, 0.3, 0, 4], footR: [0.014, 0, -0.1, -33, 28] }],
  [0.74, { root: [0, -0.096, 0.112], hips: [5, 12, 0], spine: [18, 30, 2], head: [-9, -23, 0], armR: [28, -18, 30, 0], armL: [-16, 26, 46, 0], handR: [62, 8, 8], footL: [0.012, 0, 0.3, 0, 4], footR: [0.014, 0, -0.1, -24, 28] }],
  [0.88, { root: [0, -0.046, 0.03], hips: [1, -3, 0], spine: [8, -6, 0], head: [-4, 6, 0], armR: [14, 14, 32, 0], armL: [6, 22, 45, 0], handR: [50, 30, 2], footL: [0.012, 0.03, 0.18, 4, 4], footR: [0.014, 0, -0.1, -4, 26] }],
  [1, {}],
];
const THRUST = [
  [0, {}],
  [0.24, { root: [0, -0.05, -0.05], hips: [0, -22, 0], spine: [4, -42, 0], head: [-3, 38, 0], armR: [-22, 16, 100, 0], armL: [58, 10, 24, 0], handR: [66, 0, 0], footL: [0.012, 0, 0.1, 4, 4], footR: [0.014, 0, -0.1, 0, 34] }],
  [0.35, { root: [0, -0.056, -0.056], hips: [0, -24, 0], spine: [5, -45, 0], head: [-3, 41, 0], armR: [-27, 16, 106, 0], armL: [62, 10, 20, 0], handR: [68, 0, 0], footL: [0.012, 0.04, 0.17, 12, 4], footR: [0.014, 0, -0.1, 0, 34] }],
  [0.46, { root: [0, -0.142, 0.175], hips: [6, 12, 0], spine: [13, 25, 0], head: [-10, -23, 0], armR: [84, -4, 7, 0], armL: [-38, 26, 22, 0], handR: [84, 0, 0], footL: [0.012, 0, 0.4, 0, 4], footR: [0.014, 0, -0.1, -34, 30] }],
  [0.56, { root: [0, -0.15, 0.19], hips: [7, 15, 0], spine: [16, 29, 0], head: [-11, -27, 0], armR: [87, -4, 4, 0], armL: [-45, 26, 18, 0], handR: [86, 0, 0], footL: [0.012, 0, 0.4, 0, 4], footR: [0.014, 0, -0.1, -38, 30] }],
  [0.68, { root: [0, -0.134, 0.16], hips: [5, 10, 0], spine: [13, 20, 0], head: [-9, -18, 0], armR: [70, 2, 30, 0], armL: [-28, 24, 30, 0], handR: [76, 4, 0], footL: [0.012, 0, 0.4, 0, 4], footR: [0.014, 0, -0.1, -32, 30] }],
  [0.85, { root: [0, -0.058, 0.045], hips: [1, -4, 0], spine: [7, -8, 0], head: [-4, 8, 0], armR: [22, 17, 42, 0], armL: [4, 21, 42, 0], handR: [56, 26, 0], footL: [0.012, 0.035, 0.21, 6, 4], footR: [0.014, 0, -0.1, -6, 28] }],
  [1, {}],
];
const guard = (arm, hand, late) => [
  [0, {}],
  [0.2, { root: [0, -0.04, 0.01], hips: [0, -6, 0], spine: [6, -8, 0], head: [-1, 7, 0], armR: arm, armL: [42, 15, 74, 0], handR: hand }],
  [0.3, { root: [0, -0.042, 0.012], hips: [0, -5, 0], spine: [5, -6, 0], head: [0, 5, 0], armR: arm, armL: [45, 14, 79, 0], handR: hand }],
  // the blow arrives: first the blade, then the chest, then the knees
  [0.4, { root: [0, -0.046, -0.035], hips: [-1, -9, 0], spine: [-5, -15, -3], head: [4, 13, 0], armR: [arm[0] - 4, arm[1] + 2, arm[2] + 16, 0], armL: [44, 17, 90, 0], handR: [hand[0] - 2, hand[1] + late, 0], footR: [0.014, 0, -0.1, 0, 30] }],
  [0.52, { root: [0, -0.058, -0.03], hips: [0, -8, 0], spine: [0, -12, -2], head: [2, 11, 0], armR: [arm[0] - 1, arm[1] + 1, arm[2] + 7, 0], armL: [43, 16, 83, 0], handR: hand, footR: [0.014, 0, -0.1, 0, 30] }],
  [0.72, { root: [0, -0.038, -0.006], spine: [5, -9, 0], head: [0, 8, 0], armR: [arm[0] - 6, arm[1] + 3, arm[2], 0], armL: [38, 16, 70, 0], handR: hand }],
  [1, {}],
];
// the shield goes up, the blow pushes the whole body back, and the knees stop it
const BLOCK = [
  [0, {}],
  [0.14, { root: [0, -0.05, -0.006], hips: [0, -12, 0], spine: [8, -14, 0], head: [-2, 14, 0], armR: [2, 27, 42, 0], armL: [34, 10, 74, -30], handR: [44, 34, 0] }],
  [0.28, { root: [0, -0.082, 0.02], hips: [2, -18, 0], spine: [12, -14, 0], head: [-5, 20, 0], armR: [-14, 30, 54, 0], armL: [62, 4, 92, -58], handR: [46, 30, 0], footL: [0.012, 0, 0.16, 0, 4], footR: [0.014, 0, -0.1, 0, 32] }],
  [0.36, { root: [0, -0.084, 0.022], hips: [2, -18, 0], spine: [12, -14, 0], head: [-5, 20, 0], armR: [-15, 30, 55, 0], armL: [64, 4, 92, -59], handR: [46, 30, 0], footL: [0.012, 0, 0.16, 0, 4], footR: [0.014, 0, -0.1, 0, 32] }],
  [0.43, { root: [0, -0.098, -0.042], hips: [-2, -22, 0], spine: [-4, -22, -3], head: [4, 26, 0], armR: [-20, 36, 60, 0], armL: [52, 6, 112, -56], handR: [46, 26, 0], footL: [0.012, 0, 0.16, 8, 4], footR: [0.014, 0, -0.1, 0, 32] }],
  [0.56, { root: [0, -0.104, -0.03], hips: [0, -20, 0], spine: [6, -18, -1], head: [-1, 23, 0], armR: [-16, 32, 56, 0], armL: [58, 5, 100, -58], handR: [46, 28, 0], footL: [0.012, 0, 0.16, 0, 4], footR: [0.014, 0, -0.1, 0, 32] }],
  [0.74, { root: [0, -0.066, 0], hips: [1, -14, 0], spine: [9, -15, 0], head: [-3, 18, 0], armR: [-4, 28, 44, 0], armL: [52, 9, 84, -44], handR: [46, 33, 0], footL: [0.012, 0, 0.16, 0, 4], footR: [0.014, 0, -0.1, 0, 29] }],
  [0.88, { root: [0, -0.038, 0], spine: [6, -16, 0], armR: [5, 26, 34, 0], armL: [28, 16, 58, -16], footL: [0.012, 0.016, 0.125, 3, 4] }],
  [1, {}],
];
// the free hand gathers the light at the chest, and opens to the front
const CAST = [
  [0, {}],
  [0.16, { root: [0, -0.04, -0.01], hips: [0, -12, 0], spine: [9, -18, 0], head: [6, 14, 0], armR: [2, 26, 36, 0], armL: [30, 4, 96, 0] }],
  [0.34, { root: [0, -0.052, -0.035], hips: [-1, -4, 0], spine: [4, 6, 0], head: [5, -6, 0], armR: [-6, 30, 44, 0], armL: [22, 2, 124, 0], handR: [50, 30, 0], footL: [0.012, 0, 0.1, 5, 4] }],
  [0.44, { root: [0, -0.05, -0.042], hips: [-2, 0, 0], spine: [0, 12, 0], head: [3, -12, 0], armR: [-10, 32, 46, 0], armL: [16, 4, 130, 0], handR: [52, 30, 0], footL: [0.012, 0.03, 0.15, 10, 4] }],
  [0.52, { root: [0, -0.074, 0.07], hips: [4, -24, 0], spine: [11, -34, 0], head: [-6, 42, 0], armR: [-34, 34, 30, 0], armL: [92, 2, 8, 0], handR: [40, 26, 0], handL: [-38, 0, 0], footL: [0.012, 0, 0.27, 0, 4], footR: [0.014, 0, -0.1, -12, 30] }],
  [0.6, { root: [0, -0.08, 0.082], hips: [4, -25, 0], spine: [12, -36, 0], head: [-7, 44, 0], armR: [-38, 34, 30, 0], armL: [90, 2, 12, 0], handR: [40, 26, 0], handL: [-42, 0, 0], footL: [0.012, 0, 0.27, 0, 4], footR: [0.014, 0, -0.1, -15, 30] }],
  [0.74, { root: [0, -0.072, 0.07], hips: [3, -22, 0], spine: [10, -31, 0], head: [-5, 38, 0], armR: [-26, 32, 32, 0], armL: [84, 5, 20, 0], handR: [42, 28, 0], handL: [-34, 0, 0], footL: [0.012, 0, 0.27, 0, 4], footR: [0.014, 0, -0.1, -11, 30] }],
  [0.88, { root: [0, -0.04, 0.018], hips: [1, -12, 0], spine: [6, -20, 0], head: [-3, 20, 0], armR: [0, 27, 32, 0], armL: [38, 16, 40, 0], footL: [0.012, 0.03, 0.17, 4, 4], footR: [0.014, 0, -0.1, -2, 26] }],
  [1, {}],
];
const HURT = [
  [0, { root: [0, -0.028, -0.01], spine: [-4, -6, 0], head: [-6, 8, 0], armR: [22, 30, 46, 0], armL: [24, 28, 52, 0] }],
  [0.2, { root: [0, -0.034, -0.06], hips: [-4, 2, 2], spine: [-20, 14, 5], head: [-22, -4, 6], armR: [42, 44, 46, 0], armL: [46, 46, 52, 0], handR: [30, 0, -24], footL: [0.012, 0, 0.1, 12, 4], footR: [0.014, 0.03, -0.14, 0, 26] }],
  [0.38, { root: [0, -0.05, -0.072], hips: [-1, 0, 2], spine: [-8, 8, 3], head: [-4, 0, 4], armR: [34, 36, 54, 0], armL: [36, 36, 60, 0], handR: [36, 10, -12], footL: [0.012, 0, 0.1, 4, 4], footR: [0.014, 0, -0.175, 0, 26] }],
  [0.58, { root: [0, -0.062, -0.05], hips: [4, -4, 0], spine: [14, -4, 0], head: [13, 4, 0], armR: [22, 24, 56, 0], armL: [24, 22, 60, 0], handR: [42, 24, 0], footR: [0.014, 0, -0.175, 0, 26] }],
  [0.8, { root: [0, -0.036, -0.016], hips: [1, -7, 0], spine: [8, -12, 0], head: [2, 11, 0], armR: [13, 25, 40, 0], armL: [17, 21, 50, 0], footR: [0.014, 0.018, -0.13, 0, 26] }],
  [1, {}],
];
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

/**
 * duration: milliseconds. rate: part of the frames per second that it needs (a slow movement needs fewer). wind: how hard the air pushes the cape.
 * effects, in time from 0 to 1: trail [from, to] and pierce follow the blade; hit { time, at: place on the blade, or on: 'shield' }; steps: when each foot touches the ground; fall.
 * event: { time, at: 'weapon', 'shield' or 'hand.L' }: when and where the blow lands or the spell leaves; the game puts its own effect there.
 */
const MOTIONS = {
  idle: { duration: 2400, rate: 0.5, loop: true, pose: idle, wind: 0 },
  walk: { duration: 960, loop: true, pose: walk, wind: 9 },
  run: { duration: 640, rate: 1.15, loop: true, pose: run, wind: 38, effects: { steps: [[0, 'L'], [0.5, 'R']] } },
  attack: { duration: 900, rate: 1.15, keys: ATTACK, event: { time: 0.5, at: 'weapon' }, effects: { trail: [0.37, 0.64] } },
  thrust: { duration: 850, rate: 1.15, keys: THRUST, event: { time: 0.46, at: 'weapon' }, effects: { pierce: 0.45, hit: { time: 0.46, at: 1, size: 0.48, sparks: 12, tilt: 10 } } },
  cast: { duration: 1050, keys: CAST, event: { time: 0.52, at: 'hand.L' } },
  // seen from the left front, a blade that crosses the body points to the camera: there the guard is upright
  parry: { duration: 800, keys: guard([66, 6, 48, 0], [14, -62, 0], -8), by: { yaws: [270, 315], keys: guard([64, 2, 56, 0], [34, -14, 0], 0) }, event: { time: 0.33, at: 'weapon' }, effects: { hit: { time: 0.33, at: 0.45, size: 0.55, sparks: 20, tilt: 30 } } },
  block: { duration: 820, keys: BLOCK, event: { time: 0.4, at: 'shield' }, effects: { hit: { time: 0.4, on: 'shield', size: 0.55, sparks: 16, tilt: 90 } } },
  hurt: { duration: 620, keys: HURT },
  die: { duration: 1700, keys: DIE, rest: { footL: null, footR: null, root: [0, 0, 0], hips: [0, 0, 0], spine: [5, -14, 0], head: [-2, 12, 0] }, effects: { fall: 0.755 } },
};

const same = (yaw) => ((yaw % 360) + 360) % 360;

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

/**
 * Check and complete a movement: { duration, loop, pose: (t) => pose or keys: [[time, pose], ...], rest, rate, wind, effects, cape, by: { yaws, keys } }.
 * Times go from 0 to 1.
 */
function motion(def, name) {
  const fail = (m) => { throw new Error('Animation ' + name + ': ' + m); };
  if (!def || (typeof def.pose !== 'function' && (!Array.isArray(def.keys) || !def.keys.length))) fail('needs pose: (t) => pose, or keys: [[time, pose], ...]');
  if (!(def.duration > 0)) fail('duration must be a number of milliseconds, more than 0');
  if (def.event && !(def.event.time >= 0 && def.event.time <= 1 && ['weapon', 'shield', 'hand.L', 'hand.R'].includes(def.event.at))) fail('event needs time from 0 to 1 and at: weapon, shield, hand.L or hand.R');
  const ordered = (keys) => keys.every((k, i) => Array.isArray(k) && k[0] >= 0 && k[0] <= 1 && (!i || k[0] > keys[i - 1][0]));
  if (def.keys && !ordered(def.keys)) fail('the times of the keys must grow from 0 to 1');
  const rest = Object.assign({}, STAND, def.rest), raw = (t, yaw) => (def.pose ? Object.assign({}, rest, def.pose(t, yaw)) : turn.poseAt(def.by && def.by.yaws.includes(same(yaw)) ? def.by.keys : def.keys, t, def.loop, rest));
  let cape = def.cape;
  const at = (t, yaw) => { const p = raw(t, yaw || 0); if (!p.cape) { cape = cape || cloth((v) => raw(v, 0), def); p.cape = cape(t); } return p; };
  /** Number of frames and their times for a wanted speed. */
  const frames = (fps) => { const n = Math.max(def.loop ? 4 : 2, Math.round((def.duration / 1000) * fps * (def.rate || 1))); return { count: n, ms: Math.round(def.duration / n), times: Array.from({ length: n }, (_, i) => (def.loop ? i / n : i / (n - 1))) }; };
  return { name, duration: def.duration, loop: !!def.loop, hold: def.hold || 0, effects: def.effects || null, event: def.event || null, at, frames };
}
return { MOTIONS, STAND, motion, step };
});
