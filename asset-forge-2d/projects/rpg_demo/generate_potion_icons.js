// RPG demo - potion icons and item icons (variations of one base: same bottle, different liquid/shape).
'use strict';

module.exports = function build(forge, ctx) {
  const { icons, sprite } = forge;
  const potions = [
    { name: 'health', liquid: '#d83a3a', shape: 'round' },
    { name: 'mana', liquid: '#3a6ad8', shape: 'round' },
    { name: 'stamina', liquid: '#4aa83a', shape: 'flask' },
    { name: 'poison', liquid: '#8a3ab8', shape: 'tall' },
    { name: 'antidote', liquid: '#e0c040', shape: 'diamond' },
    { name: 'elixir', liquid: '#f08a2a', shape: 'round', glow: true },
  ];
  const sheetItems = [];
  for (const p of potions) {
    const img = icons.potion(Object.assign({ size: 64 }, p));
    ctx.save('icons/potion_' + p.name, img);
    sheetItems.push({ name: p.name, image: img });
    ctx.save('icons/potion_' + p.name + '_32', icons.potion(Object.assign({ size: 32 }, p)));
  }
  const sheet = sprite.packSheet(sheetItems, { columns: 6, padding: 0 });
  ctx.save('icons/potions_sheet', sheet.image);
  ctx.saveJSON('icons/potions_sheet.frames', sheet.frames);

  for (const n of ['sword', 'shield', 'gem', 'key', 'scroll']) ctx.save('icons/item_' + n, icons.icon(n, { size: 64 }));
};
