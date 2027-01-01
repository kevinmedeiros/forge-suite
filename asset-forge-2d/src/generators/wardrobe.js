// Asset Forge 2D - the figure and the ready-made equipment of forge.character.
// A piece is data: solids attached to body parts. "shell" copies the shape of a body part and makes it thicker (grow), so the
// piece fits any body. "on" attaches another shape. Positions and sizes are in units of the part: [1, 1, 1] is its left, top
// and front; with units: 'height' they are fractions of the height of the character.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.AF2D = root.AF2D || {}; root.AF2D.wardrobe = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';

/** The body without equipment. */
const FIGURE = [
  { shell: 'head', color: 'skin' },
  { on: 'head', shape: 'ellipsoid', at: [0.98, -0.16, -0.02], size: [0.14, 0.2, 0.16], mirror: true, color: 'skin' },
  { on: 'head', shape: 'ellipsoid', at: [0, -0.3, 0.92], size: [0.09, 0.12, 0.12], color: 'skin' },
  { shell: 'neck', color: 'skin' },
  { shell: 'torso', color: 'underwear' },
  { shell: 'hips', color: 'underwear' },
  { shell: 'upperArm', color: 'skin' }, { shell: 'foreArm', color: 'skin' }, { shell: 'hand', color: 'skin' },
  { shell: 'thigh', color: 'skin' }, { shell: 'thigh', range: [0.1, 1], grow: 0.06, color: 'underwear' },
  { shell: 'shin', color: 'skin' }, { shell: 'foot', color: 'skin' },
];

/** Centre of the left eye, in units of the head. */
const EYES = [0.38, -0.08, 0.86];

// the face stays free: keeps what is above and behind this plane
const FACE = [0, -0.55, 1, 0.3];

// skirts stay in front of the legs in every pose
const LEGS = ['thigh', 'shin', 'foot'];

const ITEMS = {
  // ---------- hair ----------
  hair_short: { slot: 'hair', colors: { hair: '#6b3f22' }, finish: { hair: 'leather' }, parts: [
    { shell: 'head', grow: 0.13, cut: [FACE] },
    { on: 'head', shape: 'ellipsoid', at: [0.22, 0.72, 0.5], size: [0.78, 0.3, 0.5], rotate: [20, 0, -14] },
  ] },
  hair_long: { slot: 'hair', colors: { hair: '#c98a3a' }, finish: { hair: 'leather' }, parts: [
    { shell: 'head', grow: 0.14, cut: [FACE] },
    { on: 'head', shape: 'ellipsoid', at: [-0.2, 0.7, 0.5], size: [0.8, 0.32, 0.5], rotate: [20, 0, 14] },
    { on: 'head', shape: 'ellipsoid', at: [0, -0.7, -0.62], size: [0.86, 1.15, 0.42] },
    { on: 'head', shape: 'ellipsoid', at: [0.92, -0.42, 0.18], size: [0.2, 0.72, 0.3], mirror: true },
  ] },

  // ---------- leather set ----------
  leather_hood: { slot: 'helmet', hides: ['hair'], colors: { leather: '#4f6b3a', lining: '#2f3d26' }, parts: [
    { shell: 'head', grow: 0.24, cut: [[0, -0.35, 1, 0.42]], color: 'leather' },
    { shell: 'head', grow: 0.15, cut: [[0, -0.35, 1, 0.52]], color: 'lining' },
    { on: 'head', shape: 'ellipsoid', at: [0, 0.36, -0.44], size: [0.96, 0.96, 1.02], rotate: [38, 0, 0], color: 'leather' },
    { on: 'torso', shape: 'cone', at: [0, 0.86, 0], size: [0.92, 0.3, 1.14], top: 0.62, color: 'leather' },
  ] },
  leather_tunic: { slot: 'chest', colors: { leather: '#8a5a34', shirt: '#c9b58c', belt: '#4a2e1c', buckle: '#d8a83a' }, finish: { leather: 'leather', belt: 'leather', buckle: 'metal' }, parts: [
    { shell: 'torso', grow: 0.13, color: 'leather' },
    { on: 'hips', shape: 'cone', at: [0, -0.35, 0], size: [1.3, 1.25, 1.42], top: 0.84, over: LEGS, color: 'leather' },
    { on: 'hips', shape: 'cone', at: [0, 0.95, 0], size: [1.16, 0.34, 1.3], color: 'belt' },
    { on: 'hips', shape: 'box', at: [0, 0.95, 1.3], size: [0.2, 0.36, 0.1], color: 'buckle', weight: 1.6 },
    { shell: 'upperArm', grow: 0.2, range: [-0.8, 1], color: 'shirt' },
  ] },
  leather_gloves: { slot: 'gloves', colors: { leather: '#5c3b22', cuff: '#8a5a34' }, finish: { leather: 'leather', cuff: 'leather' }, parts: [
    { shell: 'hand', grow: 0.16, color: 'leather' },
    { shell: 'foreArm', grow: 0.24, range: [-1, 0.1], color: 'leather' },
    { shell: 'foreArm', grow: 0.42, range: [-0.25, 0.2], color: 'cuff' },
  ] },
  leather_boots: { slot: 'boots', colors: { leather: '#5c3b22', cuff: '#8a5a34' }, finish: { leather: 'leather', cuff: 'leather' }, parts: [
    { shell: 'foot', grow: 0.16, color: 'leather' },
    { shell: 'shin', grow: 0.2, range: [-1, 0.5], color: 'leather' },
    { shell: 'shin', grow: 0.38, range: [0.1, 0.6], color: 'cuff' },
  ] },

  // ---------- plate set ----------
  plate_helmet: { slot: 'helmet', hides: ['hair'], colors: { metal: '#8e99ad', dark: '#23232c', trim: '#d8a83a', plume: '#b8322c' }, finish: { metal: 'metal', trim: 'metal' }, parts: [
    { shell: 'head', grow: 0.15, color: 'metal' },
    { on: 'head', shape: 'cone', at: [0, -0.4, 0.08], size: [1.0, 0.56, 1.06], top: 1.06, color: 'metal' },
    { shell: 'head', grow: 0.25, range: [-0.24, 0.06], cut: [[0, 0, -1, -0.42]], color: 'dark' },
    { shell: 'head', grow: 0.29, range: [-1, 0.5], cut: [[0, 0, -1, -0.3], [1, 0, 0, 0.1], [-1, 0, 0, 0.1]], color: 'trim' },
    { shell: 'head', grow: 0.24, range: [0.08, 0.24], color: 'trim' },
    { on: 'head', shape: 'ellipsoid', at: [0, 1.16, -0.3], size: [0.17, 0.42, 0.95], rotate: [-14, 0, 0], color: 'plume' },
  ] },
  plate_chest: { slot: 'chest', colors: { metal: '#8e99ad', trim: '#d8a83a', cloth: '#7a2a2a' }, finish: { metal: 'metal', trim: 'metal' }, parts: [
    { shell: 'torso', grow: 0.17, color: 'metal' },
    { on: 'hips', shape: 'cone', at: [0, 1.0, 0], size: [1.18, 0.26, 1.34], color: 'trim' },
    { on: 'hips', shape: 'cone', at: [0, -0.2, 0], size: [1.34, 1.0, 1.5], top: 0.86, over: LEGS, color: 'metal' },
    { on: 'hips', shape: 'box', at: [0, -0.7, 1.28], size: [0.36, 1.5, 0.22], over: LEGS, color: 'cloth' },
    { shell: 'upperArm', grow: 0.22, range: [-1, 0.4], color: 'metal' },
    { on: 'upperArm', shape: 'ellipsoid', at: [0.2, 0.86, 0], size: [1.75, 0.62, 1.8], cut: [[0, -1, 0, -0.5]], color: 'metal' },
    { on: 'upperArm', shape: 'cone', at: [0.2, 0.5, 0], size: [1.72, 0.1, 1.77], color: 'trim' },
  ] },
  plate_gloves: { slot: 'gloves', colors: { metal: '#8e99ad', trim: '#d8a83a' }, finish: { metal: 'metal', trim: 'metal' }, parts: [
    { shell: 'hand', grow: 0.24, color: 'metal' },
    { on: 'foreArm', shape: 'cone', at: [0, -0.3, 0], size: [1.14, 0.62, 1.14], top: 1.35, color: 'metal' },
    { on: 'foreArm', shape: 'cone', at: [0, 0.34, 0], size: [1.62, 0.13, 1.62], color: 'trim' },
  ] },
  plate_boots: { slot: 'boots', colors: { metal: '#8e99ad', trim: '#d8a83a' }, finish: { metal: 'metal', trim: 'metal' }, parts: [
    { shell: 'foot', grow: 0.2, color: 'metal' },
    { shell: 'shin', grow: 0.28, range: [-1, 0.8], color: 'metal' },
    { on: 'shin', shape: 'ellipsoid', at: [0, 0.9, 0.35], size: [1.2, 0.42, 1.25], color: 'trim' },
  ] },

  // ---------- mage set ----------
  mage_hat: { slot: 'helmet', colors: { cloth: '#3b3f8f', band: '#d8a83a' }, finish: { band: 'metal' }, parts: [
    { on: 'head', shape: 'cone', at: [0, 0.46, -0.04], size: [1.72, 0.07, 1.72], rotate: [-6, 0, 0], color: 'cloth' },
    { on: 'head', shape: 'cone', at: [0, 1.18, -0.1], size: [1.1, 0.74, 1.1], top: 0.42, rotate: [-6, 0, 0], color: 'cloth' },
    { on: 'head', shape: 'cone', at: [0.1, 2.05, -0.38], size: [0.47, 0.42, 0.47], top: 0.1, rotate: [-32, 0, -16], color: 'cloth' },
    { on: 'head', shape: 'cone', at: [0, 0.66, -0.05], size: [1.12, 0.13, 1.12], rotate: [-6, 0, 0], color: 'band' },
  ] },
  mage_robe: { slot: 'chest', colors: { cloth: '#3b3f8f', trim: '#d8a83a', sash: '#8f3b6a', lining: '#1f2047' }, finish: { trim: 'metal' }, parts: [
    { shell: 'torso', grow: 0.13, color: 'cloth' },
    { on: 'hips', shape: 'cone', at: [0, -1.35, 0], size: [1.62, 2.3, 1.95], top: 0.64, over: LEGS, color: 'cloth' },
    { on: 'hips', shape: 'cone', at: [0, -3.5, 0], size: [1.66, 0.2, 2.0], over: LEGS, color: 'trim' },
    { on: 'hips', shape: 'cone', at: [0, -3.52, 0], size: [1.5, 0.22, 1.82], over: LEGS, color: 'lining' },
    { on: 'hips', shape: 'cone', at: [0, 1.0, 0], size: [1.12, 0.34, 1.28], color: 'sash' },
    { shell: 'upperArm', grow: 0.24, color: 'cloth' },
    { on: 'foreArm', shape: 'cone', at: [0, 0.1, 0], size: [1.85, 0.9, 1.85], top: 0.66, color: 'cloth' },
    { on: 'foreArm', shape: 'cone', at: [0, -0.74, 0], size: [1.9, 0.12, 1.9], color: 'trim' },
  ] },
  mage_gloves: { slot: 'gloves', colors: { cloth: '#8f3b6a' }, parts: [{ shell: 'hand', grow: 0.1 }, { shell: 'foreArm', grow: 0.14, range: [-1, -0.75] }] },
  mage_shoes: { slot: 'boots', colors: { cloth: '#8f3b6a', sole: '#3a2433' }, parts: [
    { shell: 'foot', grow: 0.14, color: 'cloth' },
    { on: 'foot', shape: 'ellipsoid', at: [0, 0.3, 1.0], size: [0.5, 0.5, 0.35], color: 'cloth' },
    { shell: 'shin', grow: 0.16, range: [-1, -0.5], color: 'cloth' },
  ] },

  // ---------- legs, cape and hands ----------
  trousers: { slot: 'legs', colors: { cloth: '#3f4a63' }, parts: [
    { shell: 'hips', grow: 0.1 }, { shell: 'thigh', grow: 0.14 }, { shell: 'shin', grow: 0.16, range: [-0.8, 1] },
  ] },
  plate_legs: { slot: 'legs', colors: { metal: '#6f7990', cloth: '#3a3f55' }, finish: { metal: 'metal' }, parts: [
    { shell: 'hips', grow: 0.1, color: 'cloth' }, { shell: 'thigh', grow: 0.2, color: 'metal' }, { shell: 'shin', grow: 0.14, color: 'cloth' },
  ] },
  cape: { slot: 'cape', colors: { cloth: '#a8322c' }, parts: [
    { on: 'torso', shape: 'cone', at: [0, -0.95, -0.35], size: [1.62, 1.85, 2.1], top: 0.66, rotate: [5, 0, 0], cut: [[0, 0, 1, -0.75]], color: 'cloth' },
    { on: 'torso', shape: 'cone', at: [0, 0.84, -0.1], size: [1.04, 0.16, 1.3], top: 0.8, color: 'cloth' },
  ] },
  sword: { slot: 'weapon', colors: { blade: '#dde5ee', guard: '#d8a83a', grip: '#4a2e1c' }, finish: { blade: 'metal', guard: 'metal', grip: 'leather' }, parts: [
    { on: 'hand.R', units: 'height', shape: 'ellipsoid', at: [0, 0, 0.22], size: [0.028, 0.022, 0.32], cut: [[0, 0, -1, 0]], color: 'blade' },
    { on: 'hand.R', units: 'height', shape: 'box', at: [0, 0, 0.062], size: [0.07, 0.022, 0.014], color: 'guard' },
    { on: 'hand.R', units: 'height', shape: 'box', at: [0, 0, -0.02], size: [0.013, 0.013, 0.07], color: 'grip' },
    { on: 'hand.R', units: 'height', shape: 'ellipsoid', at: [0, 0, -0.1], size: [0.022, 0.022, 0.022], color: 'guard' },
  ] },
  axe: { slot: 'weapon', colors: { metal: '#aab4c4', wood: '#7a4f2c' }, finish: { metal: 'metal', wood: 'leather' }, parts: [
    { on: 'hand.R', units: 'height', shape: 'box', at: [0, 0, 0.16], size: [0.014, 0.014, 0.27], color: 'wood' },
    { on: 'hand.R', units: 'height', shape: 'cone', at: [0, -0.07, 0.34], size: [0.11, 0.055, 0.022], top: 0.45, color: 'metal' },
    { on: 'hand.R', units: 'height', shape: 'box', at: [0, 0.02, 0.34], size: [0.026, 0.045, 0.03], color: 'metal' },
  ] },
  staff: { slot: 'weapon', colors: { wood: '#7a4f2c', trim: '#d8a83a', gem: '#4fc3e8' }, finish: { wood: 'leather', trim: 'metal', gem: 'glow' }, parts: [
    { on: 'hand.R', units: 'height', shape: 'box', at: [0, 0, 0.12], size: [0.015, 0.015, 0.42], color: 'wood' },
    { on: 'hand.R', units: 'height', shape: 'cone', at: [0, 0, 0.53], size: [0.038, 0.03, 0.038], top: 1.3, rotate: [90, 0, 0], color: 'trim' },
    { on: 'hand.R', units: 'height', shape: 'ellipsoid', at: [0, 0, 0.6], size: [0.052, 0.052, 0.06], color: 'gem' },
  ] },
  shield: { slot: 'offhand', colors: { face: '#7a2a2a', rim: '#aab4c4', boss: '#d8a83a', wood: '#7a4f2c' }, finish: { rim: 'metal', boss: 'metal', wood: 'leather' }, parts: [
    { on: 'foreArm.L', units: 'height', shape: 'cone', at: [0.062, -0.03, 0.02], size: [0.145, 0.014, 0.145], rotate: [0, 0, -90], color: 'rim' },
    { on: 'foreArm.L', units: 'height', shape: 'cone', at: [0.054, -0.03, 0.02], size: [0.122, 0.012, 0.122], rotate: [0, 0, -90], color: 'wood' },
    { on: 'foreArm.L', units: 'height', shape: 'cone', at: [0.076, -0.03, 0.02], size: [0.118, 0.014, 0.118], top: 0.9, rotate: [0, 0, -90], color: 'face' },
    { on: 'foreArm.L', units: 'height', shape: 'ellipsoid', at: [0.088, -0.03, 0.02], size: [0.03, 0.045, 0.045], color: 'boss' },
  ] },
};

return { FIGURE, EYES, ITEMS };
});
