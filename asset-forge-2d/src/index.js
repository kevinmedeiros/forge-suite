// Asset Forge 2D - public API.
'use strict';
const fs = require('fs');
const path = require('path');
const core = require('./core');
const canvasMod = require('./canvas');
const noise = require('./noise');
const png = require('./png');
const font = require('./font');
const sprite = require('./generators/sprite');
const ui = require('./generators/ui');
const icons = require('./generators/icons');
const particles = require('./generators/particles');
const tileable = require('./generators/tileable');
const character = require('./generators/character');
const figure = require('./generators/figure');
const effects = require('./generators/skills'); // effects.js and the effects of skills
const figureFile = require('./figurefile');
const { fromPreset } = require('./preset');
const sheet = require('./sheet');

/** Create a canvas. opts: { mode: 'smooth'|'pixel', seed, background } */
function createCanvas(width, height, opts) { return new canvasMod.Canvas(width, height, opts); }

/** Save a Canvas (or {width,height,data}) as PNG. Creates parent dirs. */
function savePNG(canvas, file) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, png.encodePNG(canvas.width, canvas.height, canvas.data));
  return file;
}

function loadPNG(file) {
  const img = png.decodePNG(fs.readFileSync(file));
  const c = new canvasMod.Canvas(img.width, img.height);
  c.data.set(img.data);
  return c;
}

module.exports = {
  version: require('../package.json').version,
  Canvas: canvasMod.Canvas,
  createCanvas,
  savePNG,
  loadPNG,
  encodePNG: png.encodePNG,
  encodeAPNG: png.encodeAPNG,
  decodePNG: png.decodePNG,
  rng: core.createRng,
  color: core,
  Ramp: core.Ramp,
  PALETTES: core.PALETTES,
  noise,
  font,
  sprite,
  ui,
  icons,
  particles,
  tileable,
  character,
  figure,
  figureFile,
  effects,
  fromPreset,
  sheet,
};
