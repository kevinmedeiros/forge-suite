// RPG demo - a hero whose equipment changes how it looks: one sheet per piece, all with the same frames.
'use strict';

// A new piece is data: solids attached to body parts. It fits every body and follows every animation.
const HORNED_HELMET = {
  name: 'horned_helmet', slot: 'helmet', hides: ['hair'],
  colors: { metal: '#7d7468', band: '#b0793a', horn: '#e6dcc2' }, finish: { metal: 'metal', band: 'metal' },
  parts: [
    { shell: 'head', grow: 0.16, range: [0.05, 1], color: 'metal' },                                                       // dome: the top half of the head, 16% thicker
    { shell: 'head', grow: 0.24, range: [0.05, 0.24], color: 'band' },
    { on: 'head', shape: 'limb', at: [1.32, 0.48, 0], size: [0.24, 0.36, 0.24], top: 1.1, rotate: [0, 0, -62], mirror: true, color: 'horn' }, // mirror: one on each side
    { on: 'head', shape: 'cone', at: [1.62, 1.0, 0], size: [0.22, 0.42, 0.22], top: 0.1, rotate: [0, 0, -8], mirror: true, color: 'horn' },
  ],
};
// The same piece in other colors
const GOLD_CHEST = { item: 'plate_chest', name: 'gold_chest', colors: { metal: '#d9a53a', trim: '#8f2f2a', cloth: '#2f4f8f' } };

const KNIGHT = ['hair_short', 'plate_legs', 'plate_boots', 'plate_chest', 'plate_gloves', 'plate_helmet', 'cape', 'sword', 'shield'];
const ROGUE = ['leather_hood', 'leather_tunic', 'leather_gloves', 'leather_boots', 'trousers', 'axe'];
const MAGE = ['hair_long', 'mage_hat', 'mage_robe', 'mage_gloves', 'mage_shoes', 'staff'];

module.exports = function build(forge, ctx) {
  const { character } = forge, size = 72;
  const strip = (images) => {
    const c = forge.createCanvas(size * images.length, size, { mode: 'pixel' });
    images.forEach((img, i) => c.drawImage(img, i * size, 0));
    return c;
  };
  // the middle of a frame, without the empty space around the figure
  const view = (set, names) => set.frame(names, 'idle', 's', 0).crop(12, 10, size, size);

  const hero = character.create({ body: 'average', height: 48, view: 'rpg', directions: 4 });
  const set = hero.render([...KNIGHT, ...ROGUE, ...MAGE, GOLD_CHEST, HORNED_HELMET]);
  set.save(ctx, 'characters/hero');

  // one more piece in each picture
  const steps = [0, 1, 2, 3, 4, 5, 6, 9].map((n) => view(set, KNIGHT.slice(0, n)));
  ctx.save('characters/equipment', strip(steps));

  // the same armor on other bodies, and other looks
  const bodies = ['slim', 'brute', 'chibi'].map((body) => view(character.create({ body, animations: ['idle'] }).render(KNIGHT)));
  const recolored = KNIGHT.filter((n) => !/helmet|chest|cape/.test(n));
  ctx.save('characters/bodies', strip([view(set, KNIGHT), ...bodies, view(set, ROGUE), view(set, MAGE), view(set, [...recolored, 'gold_chest']), view(set, [...recolored, 'gold_chest', 'horned_helmet'])]));
};
