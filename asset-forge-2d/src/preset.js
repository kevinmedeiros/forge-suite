// Asset Forge 2D - renders a preset object, such as the JSON exported by lab/index.html.
// The lab calls this same function, so an exported JSON gives the same pixels in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./noise'), require('./generators/ui'), require('./generators/tileable'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.preset = factory(root.AF2D.noise, root.AF2D.ui, root.AF2D.tileable); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (noise, ui, tileable) {
'use strict';

/**
 * preset.preset: a tileable preset (wood, brick, ...), 'paper', 'paper_dark', 'panel' or 'button'.
 * Panels are resolution x resolution and buttons are three times wider than tall.
 */
function fromPreset(preset) {
  const name = preset && preset.preset;
  if (Object.prototype.hasOwnProperty.call(tileable.PRESETS, name)) return tileable.tileable(preset);
  if (name === 'paper') return noise.paper(preset);
  if (name === 'paper_dark') return noise.paper(Object.assign({ variant: 'dark' }, preset));
  const [w, h] = noise.sizeOf(preset && preset.resolution, 128);
  if (name === 'panel') return ui.panel(w, h, preset);
  if (name === 'button') return ui.button(w, Math.round(h / 3), preset);
  throw new Error('Unknown preset: ' + name + ' (have ' + Object.keys(tileable.PRESETS).concat('paper', 'paper_dark', 'panel', 'button').join(', ') + ')');
}

return { fromPreset };
});
