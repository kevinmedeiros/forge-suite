// RPG demo - UI kit: 9-slice panels (parchment + dark), buttons in 4 states, bars, inventory slots, paper panels.
// Run: node bin/asset-forge-2d.js build projects/rpg_demo/generate_ui_kit.js --out out
'use strict';

module.exports = function build(forge, ctx) {
  const { ui, noise, sprite, icons } = forge;

  // 9-slice sources (import these in the engine as NinePatch / 9-slice sprites) + their margins
  for (const theme of ['parchment', 'dark', 'stone', 'forest']) {
    const src = ui.panelSource({ theme, size: 48, border: 8, seed: 4 });
    ctx.save('ui/panel_source_' + theme, src.image);
    ctx.saveJSON('ui/panel_source_' + theme + '.9slice', { margins: src.margins, border: src.border });
    ctx.save('ui/panel_' + theme, ui.panel(192, 128, { theme, source: src }));
  }

  // Buttons: 4 states each, with frame metadata for the engine
  for (const theme of ['parchment', 'dark']) {
    const bs = ui.buttonStates(112, 36, { theme, label: theme === 'parchment' ? 'Jogar' : 'Menu', gap: 0, vertical: true });
    ctx.save('ui/buttons_' + theme, bs.image);
    ctx.saveJSON('ui/buttons_' + theme + '.frames', { frameSize: { w: 112, h: 36 }, frames: bs.frames });
    for (const s of Object.keys(bs.frames)) ctx.save('ui/button_' + theme + '_' + s, ui.button(112, 36, { theme, label: theme === 'parchment' ? 'Jogar' : 'Menu', state: s }));
  }

  // Bars
  const bars = forge.createCanvas(180, 4 * 22 + 4);
  ['health', 'mana', 'stamina', 'xp'].forEach((kind, i) => {
    const b = ui.bar(180, 20, { kind, value: [0.8, 0.55, 0.9, 0.35][i], theme: 'dark' });
    ctx.save('ui/bar_' + kind, b);
    bars.drawImage(b, 0, 4 + i * 22);
  });
  ctx.save('ui/bars', bars);
  ctx.save('ui/bar_health_segmented', ui.bar(180, 20, { kind: 'health', value: 0.6, segments: 5, theme: 'dark' }));

  // Inventory slots with icons
  const slotIcons = [icons.potion({ size: 32, liquid: '#d83a3a' }), icons.sword({ size: 32 }), icons.shield({ size: 32 }), icons.gem({ size: 32 }), icons.key({ size: 32 }), sprite.template('coin')];
  const slots = forge.createCanvas(6 * 52 + 4, 56);
  slotIcons.forEach((ic, i) => {
    const s = ui.slot(48, { icon: ic, theme: 'dark', state: i === 1 ? 'selected' : i === 4 ? 'hover' : 'normal', rarity: i === 3 ? '#b070e0' : undefined });
    ctx.save('ui/slot_' + i, s);
    slots.drawImage(s, 4 + i * 52, 4);
  });
  ctx.save('ui/inventory_slots', slots);

  // Paper panels (light and dark) with torn edges
  ctx.save('ui/paper_light', noise.paper({ seed: 7, resolution: [220, 160], paper_cut: 0.55, cut_style: 'mixed' }));
  ctx.save('ui/paper_dark', noise.paper({ seed: 7, resolution: [220, 160], paper_cut: 0.7, cut_style: 'notches', variant: 'dark' }));
};
