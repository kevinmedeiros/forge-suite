'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const forge = require('../src/index');

const { character } = forge;
// How characters look: the order of the pieces, the fit on each body and the frames.
const PLATE = ['plate_helmet', 'plate_chest', 'plate_gloves', 'plate_boots', 'plate_legs'];
const bytes = (c) => Buffer.from(c.data.buffer, c.data.byteOffset, c.data.byteLength);
const alpha = (c, p) => c.data[p * 4 + 3];
const color = (c, p) => (c.data[p * 4] << 16) | (c.data[p * 4 + 1] << 8) | c.data[p * 4 + 2];
const count = (c, test) => { let n = 0; for (let p = 0; p < c.width * c.height; p++) if (test(p)) n++; return n; };

/** An item in one flat color. */
function flat(name, hex) {
  const it = character.item(name), colors = {}, finish = {};
  for (const key of Object.keys(it.colors)) { colors[key] = hex; finish[key] = 'glow'; }
  return Object.assign(it, { colors, finish });
}
/** Opaque colors used by a sheet. */
function colorsOf(...sheets) {
  const out = new Set();
  for (const c of sheets) if (c) for (let p = 0; p < c.width * c.height; p++) if (alpha(c, p) === 255) out.add(color(c, p));
  return out;
}

test('characters are deterministic and every sheet has the frames of the body', () => {
  const opts = { directions: 2, animations: ['idle', 'attack'] };
  const a = character.create(opts).render(['sword', 'plate_chest']), b = character.create(opts).render(['plate_chest', 'sword']);
  assert.ok(bytes(a.dress()).equals(bytes(b.dress())));
  assert.ok(bytes(a.layer('sword').front).equals(bytes(b.layer('sword').front)), 'an item depends on the other items');
  assert.deepEqual([a.body.width, a.body.height], [6 * 96, 4 * 96]);
  for (const l of a.layers) for (const c of [l.back, l.front]) if (c) assert.deepEqual([c.width, c.height], [a.body.width, a.body.height]);
  assert.deepEqual(a.character.pivot, { x: 48, y: 74 });
});

test('the same armor covers every body in every frame', () => {
  for (const body of Object.keys(character.BODIES)) {
    const skin = '#00ff00', set = character.create({ body, directions: ['s', 'ne'], skin, eyes: skin, outline: false }).render(PLATE);
    const isSkin = (c) => (p) => alpha(c, p) === 255 && c.data[p * 4 + 1] > c.data[p * 4] + 40 && c.data[p * 4 + 1] > c.data[p * 4 + 2] + 40;
    const naked = count(set.body, isSkin(set.body)), sheet = set.dress(), dressed = count(sheet, isSkin(sheet));
    assert.ok(naked > 10000, body + ': the test does not see the skin');
    assert.ok(dressed < naked * 0.05, body + ': ' + dressed + ' of ' + naked + ' skin pixels still visible');
  }
});

test('the stack of sheets looks like the real depth of the pieces', () => {
  const names = ['plate_helmet', 'plate_chest', 'plate_gloves', 'plate_boots', 'cape', 'sword', 'shield'];
  const items = names.map((n, i) => flat(n, forge.color.toHex(forge.color.hslToRgb(i / names.length, 0.9, 0.4))));
  // the same pieces as one item: every pixel goes to the piece that is nearer
  const all = { name: 'all', slot: 'chest', colors: {}, finish: {}, parts: [] };
  items.forEach((it) => {
    const key = it.name, first = Object.keys(it.colors)[0];
    all.colors[key] = it.colors[first]; all.finish[key] = 'glow';
    for (const part of it.parts) all.parts.push(Object.assign({}, part, { color: key }));
  });
  const set = character.create({ directions: 8, animations: ['idle', 'walk', 'attack'], outline: false }).render([...items, all]);
  const owner = new Map();
  items.forEach((it) => { const l = set.layer(it.name); for (const c of colorsOf(l.back, l.front)) owner.set(c, it.name); });
  const stack = set.dress(names), depth = set.dress(['all']);
  let total = 0, wrong = 0;
  for (let p = 0; p < stack.width * stack.height; p++) {
    if (!alpha(stack, p) && !alpha(depth, p)) continue;
    total++;
    if (owner.get(color(stack, p)) !== owner.get(color(depth, p))) wrong++;
  }
  assert.ok(total > 50000);
  assert.ok(wrong < total * 0.06, ((100 * wrong) / total).toFixed(1) + '% of the pixels show the wrong piece');
});

test('a hat stays over the hair and a skirt over the legs in every frame', () => {
  const set = character.create({ directions: 8 }).render([flat('hair_long', '#ff0000'), flat('mage_hat', '#0000ff'), flat('leather_tunic', '#00ff00'), flat('trousers', '#ff00ff')]);
  const hat = set.dress(['mage_hat']), both = set.dress(['mage_hat', 'hair_long']), blue = colorsOf(set.layer('mage_hat').front);
  assert.equal(count(hat, (p) => alpha(hat, p) === 255 && blue.has(color(hat, p)) && color(hat, p) !== color(both, p)), 0);
  const tunic = set.dress(['leather_tunic']), dressed = set.dress(['leather_tunic', 'trousers']), green = colorsOf(set.layer('leather_tunic').front);
  const pixels = count(tunic, (p) => green.has(color(tunic, p)));
  const covered = count(tunic, (p) => green.has(color(tunic, p)) && color(tunic, p) !== color(dressed, p));
  assert.ok(covered < pixels * 0.01, covered + ' of ' + pixels + ' pixels of the tunic are behind the trousers');
});

test('the feet stay on the pivot and the figure has the height that was asked', () => {
  for (const height of [32, 48, 80]) {
    const set = character.create({ height, view: 'side', directions: ['s'], animations: ['idle', 'walk'], outline: false }).render();
    for (const f of set.character.frames()) {
      const c = set.crop(set.body, f.animation, 's', f.index), rows = [];
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (alpha(c, y * c.width + x)) { rows.push(y); break; }
      const feet = rows[rows.length - 1] + 1, where = f.animation + ' ' + f.index + ' at ' + height;
      assert.ok(Math.abs(feet - set.character.pivot.y) <= Math.max(1, height * 0.03), where + ': feet at ' + feet + ', pivot at ' + set.character.pivot.y);
      assert.ok(Math.abs(feet - rows[0] - height) <= height * 0.08, where + ': ' + (feet - rows[0]) + ' pixels tall');
    }
  }
});

test('a weapon is visible in every direction when the character stands', () => {
  const set = character.create({ directions: 8, animations: ['idle'] }).render(['plate_chest', 'sword', 'axe', 'staff']);
  for (const weapon of ['sword', 'axe', 'staff']) {
    const seen = set.character.directions.map((d) => {
      const without = set.frame(['plate_chest'], 'idle', d, 0), armed = set.frame(['plate_chest', weapon], 'idle', d, 0);
      return count(armed, (p) => color(armed, p) !== color(without, p) || alpha(armed, p) !== alpha(without, p));
    });
    assert.ok(Math.min(...seen) > Math.max(...seen) * 0.4, weapon + ': ' + set.character.directions.map((d, i) => d + ' ' + seen[i]).join(', '));
  }
});
