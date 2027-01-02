'use strict';
// What a figure never does, and what the forge says when a drawing, a movement or a request cannot work.
const test = require('node:test');
const assert = require('node:assert/strict');
const { figure } = require('../src/index');
const motions = require('../src/generators/motions');
const turn = require('../src/generators/turnaround');
const hand = require('../src/generators/hand');
const { sheet, objects, shield } = require('../test-helpers/mannequin');

const body = sheet({ height: 400 }), sword = (more) => Object.assign({ kind: 'weapon', image: objects(), index: 0 }, more);
const make = (more) => figure.create(Object.assign({ height: 32, body }, more));

test('no sword drags on the ground in any movement, and a movement of one\'s own where it does is announced', () => {
  const low = { duration: 600, loop: true, way: 0.6, keys: [[0, { armR: [0, 10, 0, 0], blade: [-60, -10, 0], footL: [0, 0, 0.1, 0, 0], footR: [0, 0, -0.1, 0, 0] }]] }, dig = Object.assign({}, low, { loop: false, way: undefined });
  const c = make({ items: { short: sword(), long: sword({ length: 0.78 }) }, motions: { crawl: low, dig } }), [x, y, z] = c.rig.hand;
  // from the hand to the point there is 0.48 of the height of the figure, and 0.66 with the long one
  for (const [name, least, hand] of [['walk', [0.35, 0.3], 0.44], ['run', [0.6, 0.6], 0.44], ['idle', [0.25, 0.2], 0.44], ['block', [0.25, 0.2], 0.3], ['cast', [0.25, 0.2], 0.3], ['hurt', [0.1, 0.1], 0.3], ['attack', [0.01, -0.03], 0.1]]) for (let i = 0; i < 24; i++) {
    const { M, T } = turn.posed(c.rig, c.motion(name).at(i / 24, 0, { weapon: true }))[turn.B.tool], up = (length) => turn.add(turn.apply(M, [-x, y, z + length]), T)[1], where = name + ' ' + (i / 24).toFixed(2);
    [0.48, 0.66].forEach((length, k) => assert.ok(up(length) > least[k], where + ': the point is at ' + up(length).toFixed(2)));
    assert.ok(up(0) > hand && (!['walk', 'run', 'idle', 'block'].includes(name) || up(0) < 0.72), where + ': the hand is at ' + up(0).toFixed(2) + ', far from the waist');
  }
  assert.deepEqual(c.notes.items.map((n) => [n.code, n.item, /"(\w+)"/.exec(n.text)[1]]), [['ground', 'long', 'crawl'], ['ground', 'long', 'dig']]); assert.match(c.notes.items[0].fix, /raise the point with "blade"/);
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

test('a free hand goes around the hips, however wide they are', () => {
  for (const grow of [0, 0.035, 0.045]) {
    const c = figure.create({ height: 32, body: sheet({ height: 400, grow, arm: 20 }) }), J = c.rig.joints, body = c.rig.body;
    for (const name of ['idle', 'walk', 'run', 'attack', 'thrust', 'hurt']) for (const S of ['L', 'R']) for (let i = 0; i <= 16; i++) {
      const bones = turn.posed(c.rig, c.motion(name).at(i / 16, 0, { weapon: S === 'R' })), at = (bone, p) => { const b = bones[turn.B[bone + '.' + S]]; return turn.add(turn.apply(b.M, [Math.abs(p[0]) * (S === 'L' ? 1 : -1), p[1], p[2]]), b.T); };
      const way = turn.wayOut(body, bones, at('fore', J.elbow), at('hand', c.rig.hand)), deep = way ? Math.hypot(...way) : 0;
      assert.ok(deep < 0.016 /* of a margin of 0.028 */, `${name} ${S} ${(i / 16).toFixed(2)}, clothes ${grow} wider: ${deep.toFixed(3)} inside`);
    }
  }
});

test('what the arm hides in the side view has the tone that is seen beside it', () => {
  const N = 64, rows = 30, make = (hidden) => { const paint = new Float32Array(N * rows * 4), under = new Uint8Array(N * rows); for (let i = 0; i < N * rows; i++) { const j = i % N, in1 = j >= 20 && j < 34; paint.set(in1 ? hidden : [180, 190, 200, 255], i * 4); under[i] = in1 ? 1 : 0; } turn.level(paint, under, N); return [...paint.slice((15 * N + 27) * 4, (15 * N + 27) * 4 + 3)]; };
  make([60, 63, 67, 255]).forEach((v, e) => assert.ok(Math.abs(v - [180, 190, 200][e]) < 12, 'the same metal in shadow: ' + v)); // the front view has a shadow there
  assert.deepEqual(make([150, 40, 30, 255]).map(Math.round), [150, 40, 30], 'a red cloth stays as it was drawn');
});

test('an arm in front of a chest of the same colour has a line around it', () => {
  const c = figure.create({ height: 128, body: sheet({ height: 400 }), motions: { rest: { duration: 400, keys: [[0, { armL: [40, 0, 75, -45], armR: [0, 50, 0, 0] }]] } } });
  const im = c.still({ animation: 'rest', direction: 's' }), light = (x, y) => { const i = (Math.round(c.ground - y * 128) * im.width + Math.round(im.width / 2 + x * 128)) * 4; return im.data[i] + im.data[i + 1] + im.data[i + 2]; };
  for (const x of [-10, 0, 5]) { const down = Array.from({ length: 10 }, (_, i) => light(x / 128, 0.6 - i / 128)), dark = Math.min(...down); assert.ok(dark < 0.42 * Math.max(...down), `column ${x}: ${down.join(' ')}`); }
});

test('the frame of a blow shows the very moment, at any speed', () => {
  for (const name of ['attack', 'thrust', 'cast', 'parry', 'block']) { const m = motions.motion(motions.MOTIONS[name], name); for (const fps of [8, 12, 20, 30]) { const { times } = m.frames(fps); assert.ok(times.includes(m.event.time), name + ' ' + fps); assert.ok(times.every((t, i) => !i || t > times[i - 1]), name + ' ' + fps + ': ' + times); } }
});

test('a hand opens for a spell: the fingers go on from the wrist, apart, and it is the same hand', () => {
  const o = { side: 1, wrist: [0.17, 0.53, 0], at: [0.18, 0.49, 0], radius: 0, wide: 0.05, deep: 0.03, broad: 0.04, inks: Object.fromEntries(['palm', 'finger', 'tip'].map((k) => [k, [[20, 20, 20], [90, 60, 50], [180, 130, 110], [230, 180, 150]]])), pixels: 256, fine: 1 };
  const size = (open) => { const all = hand.fist(Object.assign({ open }, o)), y = [], z = []; for (const { name, mesh } of all) if (/finger/.test(name)) for (let i = 0; i < mesh.pos.length; i += 3) { assert.ok(Number.isFinite(mesh.pos[i])); y.push(mesh.pos[i + 1]); z.push(mesh.pos[i + 2]); } return [all.length, 0.49 - Math.min(...y), Math.max(...z) - Math.min(...z)]; };
  const fist = size(0), half = size(0.5), flat = size(1);
  assert.equal(fist[0], flat[0]); assert.ok(flat[1] > fist[1] * 1.8 && half[1] > fist[1] && half[1] < flat[1], 'longer: ' + [fist[1], half[1], flat[1]]); assert.ok(flat[2] > fist[2] * 1.15, 'wider: ' + [fist[2], flat[2]]);
  const c = make(), at = (t) => c.motion('cast').at(t, 0, {}).open[1]; assert.ok(at(0) === 0 && at(0.5) === 1 && at(1) === 0);
});

test('an arm with a shield stays at the side in a blow, and a movement can say where', () => {
  const c = make({ motions: { push: { duration: 400, keys: [[0, { armL: [0, 0, 0, 0], shield: [80, 0, 40, 0] }]] } } }), arm = (name, t, shield) => c.motion(name).at(t, 0, { weapon: true, shield });
  assert.deepEqual([arm('push', 0, true).armL, arm('push', 0, false).armL, arm('push', 0, true).shield], [[80, 0, 40, 0], [0, 0, 0, 0], undefined]);
  for (const name of ['attack', 'thrust']) for (let i = 0; i <= 20; i++) { const b = turn.posed(c.rig, arm(name, i / 20, true)), J = c.rig.hand, h = b[turn.B['hand.L']], e = b[turn.B.head].at, p = turn.add(turn.apply(h.M, [Math.abs(J[0]), J[1], J[2]]), h.T); assert.ok(p[1] < e[1], name + ' ' + i / 20 + ': the shield is not behind the head'); }
});

test('a blow that is seen from behind is not hidden by the back, and a movement can have keys for some directions', () => {
  const c = figure.create({ height: 64, body, items: { sword: sword() } }), [x, y, z] = c.rig.hand;
  for (const [name, t, least] of [['attack', 0.46, 0.3], ['attack', 0.55, 0.3], ['attack', 0.7, 0.3], ['thrust', 0.43, 0.2], ['thrust', 0.5, 0.2]]) { const b = turn.posed(c.rig, c.motion(name).at(t, 180, { weapon: true }))[turn.B.tool], point = turn.add(turn.apply(b.M, [-x, y, z + 0.48]), b.T); assert.ok(point[0] < -least, name + ': the point is beside the body: ' + point[0].toFixed(2)); }
  const key = (v) => [[0, { armR: [v, 0, 0, 0] }]], m = motions.motion({ duration: 400, keys: key(1), by: [{ yaws: [90], keys: key(2) }, { yaws: [180, 270], keys: key(3) }] }, 'wave');
  assert.deepEqual([0, 90, 180, 270, -90, 45].map((yaw) => m.at(0, yaw, {}).armR[0]), [1, 2, 3, 3, 3, 1]);
  for (const by of [{ keys: key(1) }, { yaws: [90] }, [{ yaws: [90], keys: [[0.5, {}], [0.2, {}]] }], { yaws: [90], keys: [[0, { arm: 1 }]] }]) assert.throws(() => motions.motion({ duration: 400, keys: key(1), by }, 'wave'), /by|must grow|unknown part/);
});
