'use strict';
// What a figure never does, and what the forge says when a drawing, a movement or a request cannot work.
const test = require('node:test');
const assert = require('node:assert/strict');
const { figure } = require('../src/index');
const motions = require('../src/generators/motions');
const turn = require('../src/generators/turnaround');
const { sheet, objects, shield } = require('../test-helpers/mannequin');

const body = sheet({ height: 400 }), sword = (more) => Object.assign({ kind: 'weapon', image: objects(), index: 0 }, more);
const make = (more) => figure.create(Object.assign({ height: 32, body }, more));

test('no sword drags on the ground when the figure walks or runs, and a movement where it does is announced', () => {
  const low = { duration: 600, loop: true, way: 0.6, keys: [[0, { armR: [0, 10, 0, 0], blade: [-60, -10, 0], footL: [0, 0, 0.1, 0, 0], footR: [0, 0, -0.1, 0, 0] }]] };
  const c = make({ items: { short: sword(), long: sword({ length: 0.78 }) }, motions: { crawl: low } }), [x, y, z] = c.rig.hand;
  // from the hand to the point there is 0.48 of the height of the figure, and 0.66 with the long one
  for (const [name, least] of [['walk', [0.25, 0.2]], ['run', [0.6, 0.6]]]) for (let i = 0; i < 24; i++) {
    const { M, T } = turn.posed(c.rig, c.motion(name).at(i / 24, 0, { weapon: true }))[turn.B.tool], up = (length) => turn.add(turn.apply(M, [-x, y, z + length]), T)[1], where = name + ' ' + (i / 24).toFixed(2);
    [0.48, 0.66].forEach((length, k) => assert.ok(up(length) > least[k], where + ': the point is at ' + up(length).toFixed(2)));
    assert.ok(up(0) > 0.44 && up(0) < 0.72, where + ': the hand is at ' + up(0).toFixed(2) + ', far from the waist');
  }
  assert.deepEqual(c.notes.items.map((n) => [n.code, n.item, /"(\w+)"/.exec(n.text)[1]]), [['ground', 'long', 'crawl']]); assert.match(c.notes.items[0].fix, /raise the point with "blade"/);
});

test('a pose with a mistake is refused with the place of the mistake', () => {
  const key = (pose) => ({ duration: 500, keys: [[0, {}], [0.5, pose], [1, {}]] });
  for (const [def, message] of [
    [key({ armr: [0, 0, 0, 0] }), /armr/], [key({ armR: [0, 0] }), /armR/], [key({ armR: [0, NaN, 0, 0] }), /armR/], [key({ stretch: 9 }), /stretch/],
    [Object.assign(key({}), { event: { time: 0.5, at: 'weapon', along: 7 } }), /along/], [Object.assign(key({}), { duration: Infinity }), /duration/],
  ]) assert.throws(() => motions.motion(def, 'blow').at(0.5, 0, {}), message);
});

test('names that would give two files the same name are refused, and lists are checked', () => {
  const wave = { duration: 400, keys: [[0, {}]] };
  for (const name of ['idle_p2', 'attack_fx', 'attack_weapon']) assert.throws(() => make({ motions: { [name]: wave } }), /the same file name/, name);
  assert.throws(() => make({ motions: { 'a/b': wave } }), /cannot be a part of the name of a file/);
  assert.ok(make({ motions: { attack_2: wave } }).motion('attack_2'));
  const c = make();
  for (const animations of [[], 'idle', ['idle', 'idle']]) assert.throws(() => c.render({ animations, directions: 1 }), /animations (needs a list|has "idle" twice)/);
  assert.throws(() => c.render({ animations: ['idle'], directions: [] }), /directions needs a list/);
});

test('the hand has room for one weapon, and the arm for one shield', () => {
  const two = make({ items: { a: sword(), b: sword(), wall: { kind: 'shield', image: shield() }, door: { kind: 'shield', image: shield() } } });
  assert.throws(() => two.still({ outfit: { items: ['a', 'b'] } }), /room for one weapon/); assert.throws(() => two.still({ outfit: { items: ['wall', 'door'] } }), /room for one shield/);
});

test('a drawing with a gap, and a back view that is the front again, are refused', () => {
  const cut = sheet({ height: 400 }), W = cut.width; for (let y = 151; y < 160; y++) for (let x = 0; x < 300; x++) cut.data.set([0, 255, 0, 255], (y * W + x) * 4);
  const code = (im, kind) => figure.check(im, kind).problems.map((p) => p.code);
  assert.deepEqual(code(cut), ['broken']); assert.deepEqual(code(sheet({ height: 400, figures: ['front', 'left', 'front', 'right'] })), ['same']);
  assert.deepEqual(code(sheet({ height: 120, figures: ['front', 'front', 'back', 'back'] }), { kind: 'diagonal' }), ['small']);
  assert.deepEqual(code(sheet({ height: 400, figures: ['front', 'front', 'back', 'back'] }), { kind: 'diagonal' }), []);
});

test('the sheets of a shorter staff have the same hands as those of the longest one', () => {
  const o = { animations: ['idle'], directions: ['s'], fps: 4, sets: [], icons: 0 }, staffs = (more) => Object.assign({ tall: sword({ length: 1.2, staff: true }) }, more);
  const one = make({ items: staffs() }).layers(o), two = make({ items: staffs({ cane: sword({ length: 0.9, staff: true }) }) }).layers(o), name = 'chest_body_idle_staff.png';
  assert.ok(two.files['item_cane_idle_staff.png']); assert.deepEqual(two.files[name].data, one.files[name].data);
});
