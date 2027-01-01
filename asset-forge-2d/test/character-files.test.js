'use strict';
// Characters: the solids they are made of, the exported files and the messages. How they look is in character.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const forge = require('../src/index');
const solids = require('../src/solids');

const { character } = forge;
const bytes = (c) => Buffer.from(c.data.buffer, c.data.byteOffset, c.data.byteLength);

test('solids: the ray finds the same surface as a walk in small steps', () => {
  // inside tests written from the definition of each solid
  const inside = {
    ellipsoid: (s, x, y, z) => (x / s.size[0]) ** 2 + (y / s.size[1]) ** 2 + (z / s.size[2]) ** 2 <= 1,
    box: (s, x, y, z) => Math.abs(x) <= s.size[0] && Math.abs(y) <= s.size[1] && Math.abs(z) <= s.size[2],
    cone: (s, x, y, z) => { const w = 1 + ((s.top - 1) * (y / s.size[1] + 1)) / 2; return Math.abs(y) <= s.size[1] && (x / s.size[0]) ** 2 + (z / s.size[2]) ** 2 <= w * w; },
    // a limb is the union of all the balls between its two ends
    limb: (s, x, y, z) => { for (let i = 0; i <= 200; i++) { const t = i / 200, r = s.r0 + (s.r1 - s.r0) * t; if (x * x + (y + s.length * t) ** 2 + z * z <= r * r) return true; } return false; },
  };
  const shapes = [
    { type: 'ellipsoid', size: [0.5, 0.8, 0.3] }, { type: 'box', size: [0.5, 0.2, 0.7] }, { type: 'cone', size: [0.6, 0.5, 0.4], top: 0.3 },
    { type: 'cone', size: [0.3, 0.5, 0.3], top: 1.6 }, { type: 'cone', size: [0.5, 0.2, 0.5], top: 1 }, { type: 'limb', length: 0.8, r0: 0.4, r1: 0.2 }, { type: 'limb', length: 0.2, r0: 0.5, r1: 0.1 },
  ];
  const rng = forge.rng(5), step = 0.004;
  for (const shape of shapes) for (const cut of [null, [{ n: [0, 0.6, 0.8], d: 0.1 }]]) {
    const s = solids.solid(shape, cut), where = JSON.stringify(s);
    let hits = 0;
    for (let i = 0; i < 150; i++) {
      const d = [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)], len = Math.hypot(...d) || 1, [dx, dy, dz] = d.map((v) => v / len);
      const aim = [rng.range(-0.5, 0.5), rng.range(-0.7, 0.5), rng.range(-0.5, 0.5)], o = [aim[0] - dx * 3, aim[1] - dy * 3, aim[2] - dz * 3];
      let first = null;
      for (let t = 1; t < 5 && first === null; t += step) {
        const x = o[0] + t * dx, y = o[1] + t * dy, z = o[2] + t * dz;
        if (inside[s.type](s, x, y, z) && (!cut || cut[0].n[1] * y + cut[0].n[2] * z <= cut[0].d)) first = t;
      }
      const found = solids.intersect(s, o[0], o[1], o[2], dx, dy, dz);
      // a ray that only scratches the border may be missed by the walk
      if (first === null) continue;
      assert.ok(found, 'missed ' + where);
      assert.ok(Math.abs(solids.hit.t - first) <= step * 1.5, where + ': ' + solids.hit.t + ' instead of ' + first);
      assert.ok(solids.hit.nx * dx + solids.hit.ny * dy + solids.hit.nz * dz <= 1e-9, 'normal looks away from the viewer: ' + where);
      hits++;
    }
    assert.ok(hits > 20, 'only ' + hits + ' rays hit ' + where);
  }
});

test('the files alone are enough to play the character with any equipment', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'af2d-char-'));
  const ctx = {
    save(name, c) { const f = path.join(dir, name.endsWith('.png') ? name : name + '.png'); forge.savePNG(c, f); return f; },
    saveJSON(name, o) { fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(o)); },
  };
  const gold = { item: 'plate_chest', name: 'gold_chest', colors: { metal: '#d8a83a' } };
  const set = character.create({ directions: 4 }).render(['hair_short', 'plate_helmet', 'cape', 'sword', 'shield', 'plate_gloves', 'plate_chest', gold]);
  set.save(ctx, 'hero');
  // what a game does: read character.json and draw the sheets in the order of "draw"
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'hero', 'character.json'), 'utf8'));
  const loaded = {}, load = (file) => loaded[file] || (loaded[file] = forge.loadPNG(path.join(dir, 'hero', file)));
  const play = (worn) => {
    const hidden = Object.values(worn).flatMap((n) => m.items[n].hides || []), out = forge.createCanvas(load(m.body).width, load(m.body).height, { mode: 'pixel' });
    for (const layer of m.draw) {
      const [slot, band] = layer.split('.');
      const file = layer === 'body' ? m.body : worn[slot] && !hidden.includes(slot) && m.items[worn[slot]][band];
      if (file) out.drawImage(load(file), 0, 0);
    }
    return out;
  };
  const worn = { hair: 'hair_short', helmet: 'plate_helmet', chest: 'gold_chest', gloves: 'plate_gloves', cape: 'cape', weapon: 'sword', offhand: 'shield' };
  assert.ok(bytes(play(worn)).equals(bytes(set.dress(Object.values(worn)))));
  assert.ok(!bytes(play(worn)).equals(bytes(play(Object.assign({}, worn, { chest: 'plate_chest' })))), 'other colors look the same');
  // the rows of the sheet
  assert.deepEqual(m.directions, ['s', 'e', 'n', 'w']);
  assert.deepEqual(Object.entries(m.animations).map(([n, a]) => [n, a.row, a.frames, a.ms.length]), [['idle', 0, 4, 4], ['walk', 4, 8, 8], ['attack', 8, 6, 6], ['hurt', 12, 3, 3], ['die', 16, 5, 5]]);
  const walk = m.animations.walk, frame = load(m.body).crop(2 * m.frame, (walk.row + m.directions.indexOf('n')) * m.frame, m.frame, m.frame);
  assert.ok(bytes(frame).equals(bytes(set.crop(set.body, 'walk', 'n', 2))));
});

test('your own items, bodies and animations', () => {
  const wave = { ms: 120, poses: [{ armL: [150, 20, 20, 0] }, { armL: [150, 40, 20, 0] }] };
  const ring = { name: 'ring', slot: 'helmet', colors: { gold: '#ffcc00' }, parts: [{ on: 'head', shape: 'cone', at: [0, 1.5, 0], size: [0.9, 0.1, 0.9] }] };
  const set = character.create({ body: { base: 'slim', head: 0.35 }, animations: ['wave'], poses: { wave }, directions: 1 }).render([ring]);
  assert.deepEqual(set.manifest().animations, { wave: { row: 0, frames: 2, ms: [120, 120], loop: true } });
  assert.ok(!bytes(set.crop(set.body, 'wave', 's', 0)).equals(bytes(set.crop(set.body, 'wave', 's', 1))));
  assert.ok(set.layer('ring').front.data.filter((v, i) => i % 4 === 3 && v === 255).length > 20);
});

test('wrong names say what exists', () => {
  const one = { animations: ['idle'], directions: 1 }, render = (item, opts) => character.create(Object.assign({}, one, opts)).render([].concat(item));
  const own = (changes) => Object.assign({ name: 'x', slot: 'helmet', colors: { a: '#fff' }, parts: [{ shell: 'head' }] }, changes);
  const cases = [
    [() => character.create({ body: 'fat' }), /^Unknown body: fat \(have average, slim/],
    [() => character.create({ body: { shoulder: 1 } }), /^Unknown body measure: shoulder \(have head, legs, shoulders/],
    [() => character.create({ directions: 3 }), /^Unknown directions: 3 \(have 1, 2, 4, 8\)/],
    [() => character.create({ animations: ['run'] }), /^Unknown animation: run \(have idle, walk/],
    [() => character.create({ poses: { run: { poses: [{}, { armX: 1 }] } } }), /^animation "run", pose 2: unknown joint armX \(have /],
    [() => character.create({ poses: { run: { poses: [{ armL: [1, 2] }] } } }), /^animation "run", pose 1: armL needs 4 numbers/],
    [() => character.create({ poses: { run: { ms: [90], poses: [{}, {}] } } }), /^animation "run" has 2 poses and 1 times/],
    [() => render('plate_hat'), /^Unknown item: plate_hat \(have hair_short/],
    [() => render(own({ name: '../x' })), /name with letters, digits, _ or -/],
    [() => render(own({ slot: 'hat' })), /^item "x": unknown slot "hat" \(have hair, helmet/],
    [() => render(own({ parts: [{ shell: 'head' }, { shell: 'tail' }] })), /^item "x", part 2: unknown body part "tail" \(have head, neck/],
    [() => render(own({ parts: [{ on: 'head', shape: 'ball' }] })), /^item "x", part 1: unknown shape "ball" \(have ellipsoid/],
    [() => render(own({ parts: [{ shell: 'head', color: 'b' }] })), /^item "x", part 1: color "b" is not in colors \(have a\)/],
    [() => render(own({ finish: { a: 'gold' } })), /unknown finish "gold" \(have skin, cloth/],
    [() => render({ item: 'plate_chest', colors: { steel: '#fff' } }), /^item "plate_chest" has no color "steel" \(have metal, trim, cloth\)/],
    [() => render(['sword', 'sword']), /^Two items are named "sword"/],
    [() => render(['sword', 'axe']).dress(), /^Two items in the slot "weapon": sword, axe/],
    [() => render(['sword']).dress(['axe']), /^Item "axe" was not rendered \(have sword\)/],
  ];
  for (const [fn, message] of cases) assert.throws(fn, { message });
});

test('a piece that leaves the frame says which size works', () => {
  const opts = { directions: 4, animations: ['attack'], frame: 72 };
  let message = '';
  assert.throws(() => character.create(opts).render(['staff']), (e) => { message = e.message; return /^item "staff" does not fit in the frame \(attack, \w\): make it smaller or set frame to \d+$/.test(message); });
  // the message is about the first frame that fails; following it always ends in a size that works
  for (let i = 0; i < 8 && message; i++) {
    opts.frame = Number(/\d+$/.exec(message)[0]); message = '';
    try { character.create(opts).render(['staff']); } catch (e) { message = e.message; }
  }
  assert.equal(message, '');
  assert.ok(opts.frame <= 128, 'frame ' + opts.frame);
});

/** Run the scripts of lab/character.html against a minimal fake DOM. Returns { page, set(controls), shown() }. */
function openCharacterPage() {
  const file = path.join(__dirname, '..', 'lab', 'character.html'), html = fs.readFileSync(file, 'utf8'), els = {}, timers = [];
  const element = (id) => {
    const e = {
      value: '', style: {}, classList: {}, children: [], nextElementSibling: {}, drawn: [], addEventListener() {}, setAttribute() {}, appendChild(c) { this.children.push(c); },
      getContext: () => ({ clearRect() { e.drawn = []; }, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData(img) { e.drawn.push(img.data); } }),
    };
    return id ? els[id] || (els[id] = e) : e;
  };
  for (const m of html.matchAll(/<input[^>]*\bid="(\w+)"[^>]*\bvalue="([^"]*)"/g)) element(m[1]).value = m[2];
  for (const m of html.matchAll(/<select id="(\w+)">(.*?)<\/select>/g)) {
    const options = [...m[2].matchAll(/<option(?: value="(\w+)")?( selected)?>([^<]*)/g)], o = options.find((x) => x[2]) || options[0];
    element(m[1]).value = o[1] || o[3];
  }
  const sandbox = { document: { getElementById: element, createElement: () => element() }, addEventListener() {}, innerWidth: 1280, innerHeight: 900, setTimeout: (fn) => timers.push(fn), clearTimeout() {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    vm.runInContext(m[1] ? fs.readFileSync(path.resolve(path.dirname(file), m[1]), 'utf8') : m[2], sandbox, { filename: m[1] || 'lab/character.html' });
  }
  return { page: sandbox.AF2DCharacterLab, set(controls) { for (const k of Object.keys(controls)) element(k).value = String(controls[k]); }, shown() { timers.pop()(); return element('main').drawn[0]; } };
}

test('the recipe exported by the character page builds the same character in Node', () => {
  const { page, set: change, shown } = openCharacterPage();
  const cases = [[{}, ['hair_short', 'plate_helmet', 'plate_chest', 'cape', 'sword']], [{ body: 'chibi', height: 64, view: 'side', directions: 2, skin: '#8a5a3c' }, ['mage_hat', 'mage_robe', 'staff']]];
  cases.forEach(([controls, items], frame) => { // the page moves to the next frame each time
    change(controls); page.wear(items); page.update();
    const inPage = shown(), recipe = JSON.parse(JSON.stringify(page.recipe()));
    assert.deepEqual(recipe.items.map((i) => i.item).sort(), items.slice().sort());
    const set = character.create(Object.assign({ animations: ['idle'] }, recipe)).render(recipe.items);
    const inNode = set.frame(null, 'idle', set.character.directions[0], frame);
    assert.ok(Buffer.from(inPage).equals(bytes(inNode)), JSON.stringify(recipe));
  });
});

test('frame() is the same picture as the frame cut from the whole sheet', () => {
  const set = character.create({ directions: 2, animations: ['idle', 'attack'] }).render(['cape', 'plate_chest', 'sword']);
  for (const names of [[], ['cape', 'sword'], undefined]) assert.ok(bytes(set.frame(names, 'attack', 'w', 3)).equals(bytes(set.crop(set.dress(names), 'attack', 'w', 3))));
});
