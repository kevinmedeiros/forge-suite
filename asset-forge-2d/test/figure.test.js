'use strict';
// Sprites from a drawn character (forge.figure). The drawings are made by code: see test-helpers/mannequin.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const forge = require('../src/index');
const reader = require('../src/generators/sheetread');
const motions = require('../src/generators/motions');
const turn = require('../src/generators/turnaround');
const { sheet, objects, shield, BODY, STEEL, ROBE } = require('../test-helpers/mannequin');

const { figure } = forge;
const CLI = path.join(__dirname, '..', 'bin', 'asset-forge-2d.js');
const bytes = (c) => Buffer.from(c.data.buffer, c.data.byteOffset, c.data.byteLength);
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, what + ': ' + a + ' is not ' + b + ' (+-' + d + ')');
const CUTS = { gloves: 0.585, boots: 0.33 }; // where the mannequin changes from sleeve to glove and from trousers to boot

let made; // one character for all the tests that only look at it
const hero = () => made || (made = figure.create({
  height: 64, body: sheet({ height: 480 }), sets: { steel: sheet({ height: 480, colors: STEEL, grow: 0.008 }) }, diagonal: sheet({ height: 480, figures: ['front', 'front', 'back', 'back'] }),
  items: { sword: { kind: 'weapon', image: objects(), index: 0 }, scabbard: { kind: 'hip', image: objects(), index: 1 }, cape: { kind: 'cape', image: objects(), index: 2 }, tail: { kind: 'hair', image: objects(), index: 1 } },
}));
const ink = (im) => { const s = new Set(); for (let q = 0; q < im.width * im.height; q++) if (im.data[q * 4 + 3]) s.add(q); return s; };

test('a sheet drawn in different ways is accepted and measured the same', () => {
  const cases = { plain: {}, small: { height: 330 }, large: { height: 1100 }, noisy: { noise: 14 }, 'other order': { swap: true }, 'other scales': { scales: [1, 0.975, 1.02, 1] }, 'arms near': { arm: 11 }, 'big head': { head: 1.9 }, armour: { colors: STEEL, grow: 0.01 }, 'other green': { background: [12, 226, 40] } };
  for (const [name, o] of Object.entries(cases)) {
    const r = reader.read(sheet(o));
    assert.ok(r.ok, name + ': ' + JSON.stringify(r.problems));
    const top = 0.872 + 0.128 * (o.head || 1); // the figure is always as tall as the picture, so a big head makes the body smaller
    near((r.base - r.neck) / r.height, 0.872 / top, 0.02, name + ' neck');
    near((r.base - r.crotch) / r.height, 0.5 / top, 0.05, name + ' crotch');
    near((r.base - r.hand) / r.height, 0.46 / top, 0.02, name + ' hand');
    assert.equal(r.problems.some((p) => p.code === 'swapped'), !!o.swap, name);
  }
});

test('a sheet that cannot work is refused, and the message says what to ask for', () => {
  const cases = {
    background: { background: [240, 240, 240] }, figures: { figures: ['front', 'left', 'back'] }, heights: { scales: [1, 0.88, 1, 1] }, feet: { drop: [0, 0.08, 0, 0] }, small: { height: 240 },
    arms: { arm: -6 }, legs: { legs: 0.03 }, direction: { same: true }, views: { figures: ['front', 'front', 'back', 'right'] }, cut: { margin: 0 },
  };
  for (const [code, o] of Object.entries(cases)) {
    const r = figure.check(sheet(o)), p = r.problems.find((q) => q.level === 'error');
    assert.equal(r.ok, false, code);
    assert.equal(p && p.code, code, JSON.stringify(r.problems));
    assert.match(p.fix, /^(Ask for|Use) .{20,}\.$/, code);
  }
  assert.throws(() => figure.create({ body: sheet({ arm: -6 }) }), (e) => e.problems.length > 0 && /sheet "body" cannot be used:\n- The arms touch.+Ask for/.test(e.message));
  assert.throws(() => figure.create({ body: sheet(), diagonal: sheet({ figures: ['front', 'back'] }) }), /diagonal sheet of "body" cannot be used:\n- Found 2/);
  assert.throws(() => figure.create({ body: sheet(), items: { x: { kind: 'weapon', image: sheet({ background: [255, 255, 255] }) } } }), /item "x" cannot be used:\n- The border/);
});

test('the other sheets are checked too: diagonal views and separate objects', () => {
  assert.ok(figure.check(sheet({ figures: ['front', 'front', 'back', 'back'] }), { kind: 'diagonal' }).ok);
  assert.ok(!figure.check(sheet({ figures: ['front', 'back'] }), { kind: 'diagonal' }).ok);
  assert.ok(figure.check(objects(), { kind: 'items', count: 3 }).ok);
  assert.match(figure.check(objects(), { kind: 'items', count: 4 }).problems[0].text, /Found 3 .+ has 4/);
  assert.throws(() => figure.check(objects(), { kind: 'item' }), /Unknown kind of sheet/);
});

test('hair over the shoulders moves with the head, and clothes of the same colour stay with the body', () => {
  const hair = [40, 150, 160], dressed = Object.assign({}, BODY, { hair, chest: [200, 160, 60], gloves: [60, 60, 70], legs: [70, 74, 90], boots: [150, 50, 50] });
  const r = reader.read(sheet({ height: 600, colors: dressed, head: 1.8, locks: 0.09 }));
  assert.ok(r.ok, JSON.stringify(r.problems));
  for (const v of ['front', 'left', 'back', 'right']) {
    assert.ok(r.hang[v], v);
    near(r.hang[v].deep * r.u, 0.09 / 1.1, 0.02, v);
  }
  // the body below it has no hair any more, and the picture of the head still has it
  const count = (img, y0, y1) => { let n = 0; for (let y = Math.round(y0); y < y1; y++) for (let x = 0; x < img.width; x++) { const i = (y * img.width + x) * 4, d = img.data; if (d[i + 3] > 127 && d[i + 2] > d[i] + 40) n++; } return n; };
  const from = r.neck + r.U * 0.01, to = r.neck + r.U * 0.1;
  assert.ok(count(r.whole, from, to) > 500);
  assert.equal(count(r.img, from, to), 0);
  for (const colors of [BODY, Object.assign({}, dressed, { chest: hair })]) assert.ok(Object.values(reader.read(sheet({ height: 600, colors, head: 1.8 })).hang).every((h) => h === null || h.deep < 0.02));
});

test('the arm of a profile is found, also when it hangs straight down', () => {
  for (const hang of [0, -0.03, -0.06]) {
    const g = figure.create({ height: 48, body: sheet({ colors: STEEL, hang }) }).sheets.body;
    for (const S of ['L', 'R']) for (const t of [0.5, 0.54, 0.6]) {
      const e = g.armSide(S)(g.py(t)), want = 0.014 + hang + ((-0.048 - 0.014 - hang) * (t - 0.47)) / 0.19;
      near((g.r.axis.left - (e[0] + e[1]) / 2) / g.H, want, 0.016, 'hang ' + hang + ', arm ' + S + ' at ' + t);
    }
  }
});

test('green inside the drawing is not background', () => {
  const colors = Object.assign({}, STEEL, { chest: [40, 130, 62] }), g = figure.create({ height: 48, body: sheet({ colors }) }).sheets.body, i = (Math.round(g.py(0.7)) * g.full.width + Math.round(g.r.front)) * 4, p = g.full.data.subarray(i, i + 4);
  assert.ok(p[3] === 255 && p[1] > p[0] * 2 && p[1] > p[2] * 1.6, 'the coat is ' + [...p]);
});

test('a robe is found with its hem, and one that hides the feet is refused', () => {
  for (const [name, o] of Object.entries({ long: { robe: 0.11 }, short: { robe: 0.24 }, 'big head': { robe: 0.12, head: 1.9 }, hair: { robe: 0.12, locks: 0.05 }, noisy: { robe: 0.11, noise: 14 }, 'other order': { robe: 0.11, swap: true } })) {
    const r = reader.read(sheet(o)), top = 0.872 + 0.128 * (o.head || 1);
    assert.ok(r.ok && r.robe, name + ': ' + JSON.stringify(r.problems));
    for (const v of ['front', 'left', 'back', 'right']) near((r.base - r.robe.hem[v]((r.V[v].x0 + r.V[v].x1) / 2)) / r.height, o.robe / top, 0.012, name + ' ' + v + ' hem');
    near((r.base - r.hand) / r.height, 0.46 / top, 0.02, name + ' hand');
  }
  assert.equal(reader.read(sheet()).robe, null);
  assert.deepEqual(figure.check(sheet({ robe: 0.12, locks: 0.1 })).problems.map((p) => p.code), ['neck'], 'hair that hides the neck');
  const hidden = figure.check(sheet({ robe: 0.02 })); assert.ok(!hidden.ok && /boots/.test(hidden.problems.find((p) => p.level === 'error').fix));
});

test('the gloves and the boots begin where the drawing changes', () => {
  const g = hero().sheets.steel;
  near(g.cut.gloves, CUTS.gloves, 0.012, 'gloves');
  near(g.cut.boots, CUTS.boots, 0.012, 'boots');
});

test('a figure in the pose of the sheet is the drawing', () => {
  const c = hero(), r = c.sheets.body.r, H = c.height, rest = Object.assign({}, turn.REST, { armR: [0, 0, 0, 0], armL: [0, 0, 0, 0], legR: [0, 0, 0, 0], legL: [0, 0, 0, 0], cape: [0, 0, 0, 0] });
  // the limbs of REST hang straight; these angles put them where the drawing has them
  const J = c.rig.joints, out = (a, b) => (Math.atan2(b[0] - a[0], a[1] - b[1]) * 180) / Math.PI, arm = out(J.shoulder, J.elbow), leg = out(J.hip, J.knee);
  const im = c.still({ pose: Object.assign(rest, { armR: [0, arm, 0, 0], armL: [0, arm, 0, 0], legR: [0, leg, 0, 0], legL: [0, leg, 0, 0] }), view: 0, direction: 's', style: { line: null } });
  let both = 0, one = 0;
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) {
    const X = Math.round(r.front + ((x + 0.5 - im.width / 2) * r.height) / H), Y = Math.round(r.base - ((c.ground - y - 0.5) * r.height) / H);
    const drawn = Y >= 0 && Y < r.img.height && X >= r.V.front.x0 && X <= r.V.front.x1 && r.img.data[(Y * r.img.width + X) * 4 + 3] > 127, made1 = im.data[(y * im.width + x) * 4 + 3] > 127;
    if (drawn && made1) both++; else if (drawn || made1) one++;
  }
  assert.ok(both / (both + one) > 0.88, 'overlap ' + (both / (both + one)).toFixed(3));
});

test('a piece of equipment changes its own place, and the rest stays', () => {
  const c = hero(), base = c.still({ direction: 's' }), S = base.width, J = c.rig.joints, H = c.height;
  const rows = (slot) => { const im = c.still({ outfit: { [slot]: 'steel' }, direction: 's' }), l = []; for (let q = 0; q < S * S; q++) { const i = q * 4, a = base.data[i + 3], b = im.data[i + 3]; if (!a !== !b || Math.abs(base.data[i] - im.data[i]) + Math.abs(base.data[i + 1] - im.data[i + 1]) + Math.abs(base.data[i + 2] - im.data[i + 2]) > 90) l.push((c.ground - Math.floor(q / S)) / H); } return l; };
  const limits = { head: [J.neck[1] - 0.1, 1.2], chest: [J.hip[1] - 0.2, J.neck[1] + 0.07], gloves: [0.3, 0.8], legs: [0.12, 0.66], boots: [-0.2, 0.45] };
  for (const [slot, [lo, hi]] of Object.entries(limits)) {
    const l = rows(slot), off = l.filter((t) => t < lo || t > hi).length;
    assert.ok(l.length > 20, slot + ' changes only ' + l.length + ' pixels');
    assert.ok(off <= l.length * 0.03, slot + ' changes ' + off + ' of ' + l.length + ' pixels outside its place');
  }
  assert.throws(() => c.still({ outfit: { hat: 'steel' } }), /Unknown slot: hat/);
  assert.throws(() => c.still({ outfit: { head: 'gold' } }), /Unknown set: gold/);
});

test('every movement is smooth, loops close and planted feet do not slide', () => {
  const rig = hero().rig, J = rig.joints, N = 1920, B = turn.B, pole = figure.create({ height: 64, body: sheet({ height: 480 }), items: { pole: { kind: 'weapon', image: objects(), index: 0, length: 0.95 } } }).dress({ items: ['pole'] }), staff = { weapon: true, staff: pole.weapon.below, wide: pole.wide, girth: pole.girth }, all = [{}, { weapon: true }, staff, { weapon: true, shield: true }];
  for (const [name, def] of Object.entries(motions.MOTIONS)) for (const has of name === 'walk' || name === 'run' || name === 'cast' ? all : [{}, staff]) {
    const m = motions.motion(def, name), most = has.staff && !['walk', 'run', 'idle', 'cast'].includes(name) ? 1.5 : 0.75 /* two hands slide along the staff */, at = (t) => { const b = turn.posed(rig, m.at(t, 0, has)), on = (bone, p) => turn.add(turn.apply(b[B[bone]].M, p), b[B[bone]].T); return [on('head', [0, 1, 0]), on('hand.R', [-J.wrist[0], J.wrist[1], J.wrist[2] + 0.3]), on('hand.L', J.wrist), on('foot.R', [-J.ankle[0], 0, J.ankle[2]]), on('foot.L', [J.ankle[0], 0, J.ankle[2]]), on('shin.R', [-J.knee[0], J.knee[1], J.knee[2]]), on('shin.L', J.knee)]; };
    // a blow may be as fast as it wants, but its speed changes little by little: with very short steps, a jump is what remains
    const path1 = Array.from({ length: N + 1 }, (_, i) => at(i / N)), speed = (i, k) => path1[i + 1][k].map((v, e) => (v - path1[i][k][e]) * N);
    for (let k = 0; k < 7; k++) for (let i = 0, last = speed(0, k); i + 1 < N; i++) { const v = speed(i + 1, k); assert.ok(Math.hypot(v[0] - last[0], v[1] - last[1], v[2] - last[2]) < most, name + (has.staff ? ' with a staff' : '') + ': point ' + k + ' jumps at ' + (i / N).toFixed(3)); last = v; }
    if (def.loop) path1[0].forEach((p, k) => near(Math.hypot(...p.map((v, e) => v - path1[N][k][e])), 0, 1e-6, name + ' closes'));
  }
  // while it stands, the sole stays on the ground and goes back with the speed that the manifest gives, also with short legs
  for (const stride of [1, 0.7]) for (const [name, stand] of [['walk', 0.4], ['run', 0.2]]) {
    const m = motions.motion(motions.MOTIONS[name], name), legs = Object.assign({}, rig, { stride }), sole = (t) => { const b = turn.posed(legs, m.at(t, 0))[B['foot.L']], p = turn.add(turn.apply(b.M, [J.ankle[0], 0, rig.foot.ball]), b.T); return [p[0], p[1], p[2] + m.way * stride * t]; }, p = sole(stand / 2);
    for (let t = 0.1; t <= stand; t += 0.02) assert.ok(Math.hypot(...sole(t).map((v, e) => v - p[e])) < 0.008, name + ' slides at ' + t.toFixed(2));
  }
});

test('the manifest gives the speed of the ground, and the figure stays on its feet with it', () => {
  const c = hero(), r = c.render({ animations: ['walk', 'attack'], directions: 8, fps: 10 }), { walk, attack } = r.manifest.animations, m = c.motion('walk'), speed = (m.way * c.rig.stride * c.height) / ((walk.frames * walk.ms) / 1000);
  assert.equal(attack.move, undefined);
  near(walk.move.e[0], speed, 0.06); assert.equal(walk.move.e[1], 0); near(walk.move.s[1], speed * Math.sin((26 * Math.PI) / 180), 0.06); near(walk.move.n[1], -walk.move.s[1], 0.01);
  for (const d of ['s', 'e', 'nw']) { // the sole, in pixels of the screen
    const yaw = figure.YAW[d], at = (t) => turn.place(c.dress({}).parts, { rig: c.rig, pose: m.at(t, yaw), yaw, pitch: 26, height: c.height, size: c.size, ground: c.ground, bones: true }).point('foot.L', [c.rig.joints.ankle[0], 0, c.rig.foot.ball]), a = at(0.12), b = at(0.38), s = (0.26 * walk.frames * walk.ms) / 1000;
    for (const e of [0, 1]) near(b[e] - a[e] + walk.move[d][e] * s, 0, 0.6, d + ' slides');
  }
});

test('more frames for a second make more frames, and the movement lasts the same', () => {
  const c = hero(), count = (fps) => c.render({ animations: ['walk', 'idle'], directions: 1, fps }).manifest.animations, a = count(10), b = count(24);
  assert.equal(a.walk.frames, 8); assert.equal(b.walk.frames, 19);
  for (const k of ['walk', 'idle']) near(a[k].frames * a[k].ms, b[k].frames * b[k].ms, 20, k);
  assert.throws(() => c.render({ fps: 0 }), /fps must be from 4 to 60/);
  assert.throws(() => c.render({ fsp: 12 }), /Unknown option: fsp/);
});

test('the face is the same picture in every frame, and only the hair swings', () => {
  const still = figure.create({ height: 64, look: 'pixel', sway: 0, body: sheet({ height: 480 }), diagonal: sheet({ height: 480, figures: ['front', 'front', 'back', 'back'] }) }), soft = figure.create({ height: 64, look: 'pixel', body: sheet({ height: 480 }), diagonal: sheet({ height: 480, figures: ['front', 'front', 'back', 'back'] }) }), H = soft.height;
  const shots = (c, animation, direction) => {
    const list = new Set(), side = Math.round(Math.sin((figure.YAW[direction] * Math.PI) / 180) * 2);
    for (let i = 0; i < 12; i++) {
      const o = { animation, direction, time: i / 12 }, im = c.still(o), S = im.width, row = (y) => { const l = []; for (let x = 0; x < S; x++) if (im.data[(y * S + x) * 4 + 3]) l.push(x); return l; };
      // the head moves by whole pixels; its first rows do not swing, and say where it is
      let top = 0; while (!row(top).length) top++;
      const x0 = row(top + 1)[0], n = row(top + 1).length, h = Math.round((1 - c.rig.joints.neck[1]) * H * 0.62), out = [];
      for (let y = top; y < top + h; y++) for (let x = side + 1; x < side + n - 1; x++) out.push(...im.data.subarray((y * S + x0 + x) * 4, (y * S + x0 + x) * 4 + 4));
      list.add(Buffer.from(out).toString('base64'));
    }
    return list.size;
  };
  for (const [animation, direction] of [['walk', 's'], ['walk', 'e'], ['idle', 'se'], ['run', 'sw']]) for (const c of [still, soft]) assert.equal(shots(c, animation, direction), 1, animation + ' ' + direction + ' has different faces');
  assert.throws(() => figure.create({ body: sheet({ height: 400 }), sway: 9 }), /sway must be from 0/);
});

test('the sheets have what the manifest says, in every direction', () => {
  const c = hero(), dirs = ['s', 'ne', 'w'], r = c.render({ name: 'hero', outfit: { set: 'steel', items: ['sword', 'scabbard', 'cape', 'tail'] }, animations: ['walk', 'attack', 'die'], directions: dirs, fps: 8, maxSize: 1000 });
  assert.deepEqual(r.warnings, []);
  for (const [name, a] of Object.entries(r.manifest.animations)) {
    const im = r.files[a.file];
    assert.equal(a.file, 'hero_' + name + '.png');
    assert.equal(im.width, a.cell[0] * a.columns); assert.equal(im.height, a.cell[1] * a.lines * dirs.length);
    assert.ok(a.columns * a.lines >= a.frames && im.width <= 1000);
    for (let d = 0; d < dirs.length; d++) for (let i = 0; i < a.columns * a.lines; i++) {
      const X = (i % a.columns) * a.cell[0], Y = (d * a.lines + Math.floor(i / a.columns)) * a.cell[1];
      let n = 0, edge = 0;
      for (let y = 0; y < a.cell[1]; y++) for (let x = 0; x < a.cell[0]; x++) if (im.data[((Y + y) * im.width + X + x) * 4 + 3]) { n++; if (!x || !y || x === a.cell[0] - 1 || y === a.cell[1] - 1) edge++; }
      assert.ok(i < a.frames ? n > 300 : n === 0, name + ' ' + dirs[d] + ' frame ' + i + ': ' + n + ' pixels');
      assert.equal(edge, 0, name + ' ' + dirs[d] + ' frame ' + i + ' is cut by its cell');
    }
  }
  // the trail of the blade is only there during the blow
  const a = r.manifest.animations.attack.effects, fx = r.files[a.file], count = r.manifest.animations.attack.frames, used = Array.from({ length: count }, (_, i) => { let n = 0; for (let y = 0; y < a.cell[1]; y++) for (let x = 0; x < a.cell[0]; x++) if (fx.data[((Math.floor(i / a.columns) * a.cell[1] + y) * fx.width + (i % a.columns) * a.cell[0] + x) * 4 + 3]) n++; return n; });
  assert.ok(used[0] === 0 && used[count - 1] === 0 && Math.max(...used) > 60, 'trail: ' + used);
  assert.deepEqual(Object.keys(c.render({ name: 'hero', animations: ['attack'], directions: 1, fps: 6, effects: false }).files), ['hero_attack.png']);
});

test('a painted figure has soft edges and is solid inside, and pixel art has hard edges and few colours', () => {
  const body = sheet({ height: 480 }), o = { animation: 'walk', time: 0.3, direction: 'e' }, count = (im) => {
    const r = { soft: 0, solid: 0, lost: 0, colours: new Set() }, a = (x, y) => im.data[(y * im.width + x) * 4 + 3];
    for (let y = 2; y < im.height - 2; y++) for (let x = 2; x < im.width - 2; x++) {
      const v = a(x, y); if (!v) continue;
      r.colours.add([...im.data.subarray((y * im.width + x) * 4, (y * im.width + x) * 4 + 3)].join()); if (v === 255) { r.solid++; continue; }
      r.soft++; let near1 = false; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (!a(x + i, y + j)) near1 = true; if (!near1) r.lost++;
    }
    return r;
  };
  const fine = count(figure.create({ height: 128, body }).still(o)), hard = count(figure.create({ height: 128, look: 'pixel', body }).still(o));
  assert.ok(fine.soft > 150 && fine.soft < fine.solid * 0.25 && fine.colours.size > 256, JSON.stringify([fine.soft, fine.solid, fine.colours.size])); assert.ok(fine.lost <= fine.solid * 0.004, fine.lost + ' of ' + fine.solid + ' pixels inside the figure let the game show through');
  assert.ok(hard.soft === 0 && hard.colours.size <= 64, JSON.stringify([hard.soft, hard.colours.size]));
  assert.equal(figure.create({ body }).height, 256); assert.equal(figure.create({ body, look: 'pixel' }).height, 128);
});

test('directions that do not fit in a sheet go on in another file, with the same frames', () => {
  const c = hero(), o = { name: 'h', outfit: { items: ['sword'] }, animations: ['attack'], directions: 8, fps: 6 }, one = c.render(o), many = c.render(Object.assign({ maxSize: 420 }, o)), A = one.manifest.animations.attack, B = many.manifest.animations.attack;
  const at = (r, a, dir, i) => { const turns = a.turns || 8, im = r.files[a.pages ? a.pages[Math.floor(dir / turns)] : a.file], X = (i % a.columns) * a.cell[0], Y = ((dir % turns) * a.lines + Math.floor(i / a.columns)) * a.cell[1], out = []; for (let y = 0; y < a.cell[1]; y++) out.push(Buffer.from(im.data.subarray(((Y + y) * im.width + X) * 4, ((Y + y) * im.width + X + a.cell[0]) * 4))); return Buffer.concat(out); };
  assert.equal(A.pages, undefined); assert.ok(B.pages.length > 1 && B.pages[0] === B.file && B.pages[1] === 'h_attack_p2.png' && B.turns * B.pages.length >= 8, JSON.stringify(B.pages)); assert.deepEqual(many.warnings, []);
  for (const im of Object.values(many.files)) assert.ok(im.width <= 420 && im.height <= 420, im.width + 'x' + im.height);
  for (const [a, b] of [[A, B], [A.effects, B.effects]]) for (let d = 0; d < 8; d++) for (let i = 0; i < A.frames; i++) assert.ok(at(one, a, d, i).equals(at(many, b, d, i)), a.file + ' direction ' + d + ' frame ' + i);
  assert.ok(Buffer.compare(forge.figureFile.preview(one), forge.figureFile.preview(many)) === 0, 'the same preview');
  assert.match(c.render(Object.assign({}, o, { maxSize: 50 })).warnings.join(), /more than 50 pixels: some devices cannot load it/);
});

test('the anchor is a whole pixel with any height and any length of a weapon', () => {
  for (const [height, length] of [[40, 0.5], [41, 0.61], [43, 0.77], [47, 0.95]]) {
    const c = figure.create({ height, body: sheet({ height: 400 }), items: { pole: { kind: 'weapon', image: objects(), index: 0, length } } }), a = c.render({ outfit: { items: ['pole'] }, animations: ['idle', 'attack'], directions: ['e'], fps: 4 }).manifest.animations;
    for (const [name, { anchor, cell, event }] of Object.entries(a)) assert.ok([...anchor, ...cell, ...(event ? event.points.e : [])].every(Number.isInteger), height + ' ' + name + ': ' + anchor);
  }
});

test('the same input gives the same bytes', () => {
  const one = () => { const c = figure.create({ height: 48, body: sheet({ height: 400 }), items: { sword: { kind: 'weapon', image: objects(), index: 0 } } }), r = c.render({ outfit: { items: ['sword'] }, animations: ['attack'], directions: ['se'], fps: 8 }); return Object.values(r.files).map(bytes).concat(Buffer.from(JSON.stringify(r.manifest))); };
  const a = one(), b = one();
  a.forEach((x, i) => assert.ok(x.equals(b[i])));
});

test('layers put together are the figure rendered at once', () => {
  const c = hero(), o = { animations: ['attack', 'die'], directions: ['s', 'n', 'e'], fps: 4 }, L = c.layers(Object.assign({ items: ['sword', 'cape'] }, o)), R = c.render(Object.assign({ outfit: { head: 'steel', boots: 'steel', items: ['sword', 'cape'] }, effects: false }, o)), S = 400;
  const chosen = { head: 'head_steel', chest: 'chest_body', gloves: 'gloves_body', legs: 'legs_body', boots: 'boots_steel', weapon: 'item_sword', cape: 'item_cape' };
  const put = (out, files, a, count, d, i) => { // as the game does it, over what is there
    const r = figure.locate(a, count, d, o.directions.length, i); if (!r) return; const im = files[r.file];
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const k = ((r.y + y) * im.width + r.x + x) * 4, v = im.data[k + 3] / 255, q = (y + r.top + S / 2) * S + x + r.left + S / 2; if (!v) continue; const old = out.get(q) || [0, 0, 0, 0], all = v + old[3] * (1 - v); out.set(q, [0, 1, 2].map((e) => (im.data[k + e] * v + old[e] * old[3] * (1 - v)) / all).concat(all)); }
  };
  for (const name of o.animations) {
    let all = 0, other = 0, paint = 0, gap = 0; const held = name + '@weapon'; assert.ok(L.manifest.animations[held], 'a hand that holds something is closed around it');
    o.directions.forEach((dir, d) => {
      for (let i = 0; i < L.manifest.animations[held].frames; i++) {
        const a = new Map(), b = new Map();
        for (const entry of L.manifest.order[dir]) { const l = L.manifest.layers[chosen[entry.replace('+', '')]], e = l && l.animations[held], q = e && (entry.endsWith('+') ? e.over : e); if (q && q.file) put(a, L.files, q, L.manifest.animations[held].frames, d, i); }
        put(b, R.files, R.manifest.animations[name], R.manifest.animations[name].frames, d, i);
        for (const q of new Set([...a.keys(), ...b.keys()])) { const u = a.get(q) || [0, 0, 0, 0], v = b.get(q) || [0, 0, 0, 0]; all++; if (Math.abs(u[3] - v[3]) > 0.35) other++; else if (u[3] > 0.8 && [0, 1, 2].reduce((n, e) => n + Math.abs(u[e] - v[e]), 0) > 120) paint++; if (v[3] === 1 && u[3] < 0.85) gap++; }
      }
    });
    assert.ok(gap / all < 0.002, name + ': ' + gap + ' pixels between two pieces let the game show through');
    assert.ok(other / all < 0.03, name + ': ' + ((other / all) * 100).toFixed(1) + '% of the silhouette is different');
    assert.ok(paint / all < 0.05, name + ': ' + ((paint / all) * 100).toFixed(1) + '% of the pixels have another colour');
  }
});

test('equipment that is made later fits, a staff has its own poses, and each piece has an icon', () => {
  const make = (more) => figure.create(Object.assign({ height: 48, body: sheet({ height: 480 }), sets: { steel: sheet({ height: 480, colors: STEEL, grow: 0.008 }) }, items: { sword: { kind: 'weapon', image: objects(), index: 0 } } }, more)), o = { animations: ['run', 'attack'], directions: ['s', 'n'], fps: 5 };
  const first = make(), all = first.layers(Object.assign({ icons: 32 }, o)), alone = first.layers(Object.assign({ body: false, sets: ['steel'], items: [] }, o)), A = all.manifest;
  assert.deepEqual(Object.keys(alone.manifest.layers), figure.SLOTS.map((k) => k + '_steel'));
  for (const [id, l] of Object.entries(alone.manifest.layers)) for (const [name, a] of Object.entries(l.animations)) { assert.deepEqual(a, A.layers[id].animations[name], id); assert.deepEqual(alone.files[a.file].data, all.files[a.file].data, a.file); }
  const axe = make({ items: { axe: { kind: 'weapon', image: objects(), index: 0, length: 0.5 }, sword: { kind: 'weapon', image: objects(), index: 0 } } }).layers(Object.assign({ body: false, sets: [], items: ['axe'] }, o)).manifest; // another day, another weapon
  assert.deepEqual(Object.values(axe.animations).map((a) => [a.frames, a.ms]), Object.values(A.animations).map((a) => [a.frames, a.ms]));
  // each sheet is as small as what it has
  const area = (id) => { const im = all.files[A.layers[id].animations.run.file]; return im.width * im.height; }, grid = first.layers(Object.assign({ pack: false }, o)), pixels = (r) => Object.values(r.files).reduce((n, im) => n + im.width * im.height, 0);
  assert.ok(area('boots_steel') < area('chest_steel')); assert.ok(pixels(all) < pixels(grid) * 0.6, pixels(all) + ' pixels, ' + pixels(grid) + ' in a grid');
  for (const [id, l] of Object.entries(A.layers)) for (const [name, a] of Object.entries(l.animations)) { // the same frames in the two ways
    const g = grid.manifest.layers[id].animations[name], count = A.animations[name].frames; if (!a.file) { assert.equal(g.file, undefined); continue; }
    assert.equal(a.rects.length, count * 2);
    const seen = (r, files) => { const out = new Map(); if (r) for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const im = files[r.file], k = ((r.y + y) * im.width + r.x + x) * 4; if (im.data[k + 3]) out.set((x + r.left) + ',' + (y + r.top), im.data.subarray(k, k + 4).join()); } return out; };
    for (const [d, i] of [[0, 0], [1, 1], [1, count - 1]]) assert.deepEqual(seen(figure.locate(a, count, d, 2, i), all.files), seen(figure.locate(g, count, d, 2, i), grid.files), id + ' ' + name);
  }
  // the trail and the blow belong to the weapon, the dust to everybody
  const w = A.layers.item_sword.animations['attack@weapon'], hand = A.animations['attack@weapon'].event; assert.ok(w.effects && all.files[w.effects.file] && w.event.points.s); assert.equal(hand.frame, w.event.frame); assert.notDeepEqual(hand.points, w.event.points); assert.ok(all.files[A.animations.run.effects.file] && !A.animations['attack@weapon'].effects && !A.layers.item_sword.animations['run@weapon'].effects);
  for (const id of ['chest_steel', 'boots_steel', 'gloves_steel', 'item_sword']) { const im = all.files[A.layers[id].icon]; let x0 = 99, x1 = -1, y0 = 99, y1 = -1; for (const q of ink(im)) { const x = q % 32, y = (q - x) / 32; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } assert.equal(im.width, 32); assert.ok(x0 > 0 && y0 > 0 && x1 < 31 && y1 < 31 && Math.max(x1 - x0, y1 - y0) >= 24, id + ' ' + [x0, y0, x1, y1]); }
  assert.equal(A.layers.chest_body.icon, undefined);
  // sword and staff in the same character: a movement comes again when the hands hold something else
  const two = make({ items: { sword: { kind: 'weapon', image: objects(), index: 0 }, staff: { kind: 'weapon', image: objects(), index: 0, length: 0.95 } } }).layers(Object.assign({ sets: [], icons: 0 }, o)).manifest;
  assert.deepEqual(Object.keys(two.animations), ['run', 'run@weapon', 'run@staff', 'attack', 'attack@weapon', 'attack@staff']); assert.deepEqual(Object.keys(two.layers.item_sword.animations), ['run@weapon', 'attack@weapon']); assert.deepEqual(Object.keys(two.layers.item_staff.animations), ['run@staff', 'attack@staff']);
  assert.equal(two.layers.item_staff.stance, 'staff'); assert.deepEqual(Object.keys(two.layers.chest_body.animations), Object.keys(two.animations)); assert.ok(two.layers.item_staff.animations['attack@staff'].event);
  assert.throws(() => first.icon({ hat: 'steel' }), /Unknown slot: hat/); assert.throws(() => first.icon({ items: ['bow'] }), /Unknown item: bow/); assert.throws(() => first.layers({ body: false, sets: [], items: [] }), /nothing to make/);
});

test('a robe moves as cloth: it keeps its length, covers the legs and never jumps', () => {
  const c = figure.create({ height: 64, body: sheet({ height: 480, colors: STEEL }), sets: { robe: sheet({ height: 480, robe: 0.12 }) } }), d = c.dress({ chest: 'robe' }), [cloth] = d.slots.chest, N = cloth.mesh.columns, M = turn.camera(0, 26), rows = Math.round(cloth.mesh.rows * 0.4);
  const at = (a, t) => { const pose = a.at(t, 0), q = cloth.pts(turn.posed(c.rig, pose), pose, M); assert.ok(q.every(Number.isFinite), a.name + ' ' + t); return q; }, far = (p, q, i, j) => Math.hypot(p[i] - q[j], p[i + 1] - q[j + 1], p[i + 2] - q[j + 2]);
  for (const name of Object.keys(figure.MOTIONS)) {
    const a = c.motion(name), n = 240; let last = null;
    for (let k = 0; k <= n; k++) {
      const q = at(a, k / n); let jump = 0, low = 1;
      if (last) for (let i = 0; i < q.length; i += 3) jump = Math.max(jump, far(q, last, i, i));
      for (let i = 1; i < N * rows * 3; i += 3) low = Math.min(low, q[i]);
      assert.ok(jump < 0.06, name + ' ' + k + ' jumps ' + jump.toFixed(3));
      if (name !== 'die') assert.ok(low > -0.03, name + ' ' + k + ' is under the ground: ' + low.toFixed(3));
      last = q;
    }
    if (a.loop) { const p = at(a, 0), q = at(a, 1); for (let i = 0; i < p.length; i += 3) assert.ok(far(p, q, i, i) < 1e-3, name + ' closes'); }
  }
  // a column keeps its length, also over a raised knee
  const q = at(c.motion('run'), 0.3), long = (p) => { let s = 0; for (let r = 0; r < rows; r++) s += far(p, p, r * N * 3, (r + 1) * N * 3); return s; }; near(long(q) / long(cloth.mesh.pos), 1, 0.06, 'length');
  // the trousers of the body are green: nothing of them passes through the cloth
  const green = (im) => { let n = 0; for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3] && im.data[i + 1] > im.data[i] + 18 && im.data[i + 1] > im.data[i + 2] + 18) n++; return n; };
  for (const animation of ['walk', 'run', 'attack', 'thrust']) for (const direction of ['s', 'e', 'n', 'w']) for (const time of [0, 0.3, 0.55, 0.8]) {
    const o = { animation, direction, time }, all = green(c.still(o)), seen = green(c.still(Object.assign({ outfit: { chest: 'robe', boots: 'robe' } }, o)));
    assert.ok(all > 15 && seen <= all * 0.08, animation + ' ' + direction + ' ' + time + ': ' + seen + ' of ' + all + ' pixels of the trousers are seen');
  }
});

test('a shield turns with the arm, and the blow lands on it', () => {
  const c = figure.create({ height: 64, body: sheet({ height: 480 }), items: { wall: { kind: 'shield', image: shield() } } }), outfit = { items: ['wall'] }, blue = (im) => { let n = 0; for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3] && im.data[i + 2] > im.data[i] + 50) n++; return n; }, see = (direction, animation, time) => blue(c.still({ outfit, direction, animation: animation || 'idle', time: time || 0 }));
  assert.ok(see('sw') > 150 && see('w') > 150 && see('s') > 70, 'its front: ' + [see('sw'), see('w'), see('s')]);
  assert.ok(see('e') < see('w') * 0.3, 'from the other side there is only the back');
  assert.ok(see('s', 'block', 0.4) > see('s') * 1.3, 'it goes up in front of the body');
  const o = { directions: ['s', 'e', 'n', 'w'], animations: ['block'], fps: 5 }, r = c.render(Object.assign({ outfit }, o)), e = r.manifest.animations.block.event, im = (d) => c.still({ outfit, animation: 'block', time: e.frame / (r.manifest.animations.block.frames - 1), direction: d });
  for (const d of ['s', 'w']) { const p = im(d), i = ((c.ground + e.points[d][1]) * p.width + Math.round(c.size / 2) + e.points[d][0]) * 4; assert.ok([-2, 0, 2].some((x) => p.data[i + x * 4 + 2] > p.data[i + x * 4] + 50), d + ': the point is on the shield'); }
  const L = c.layers(o).manifest; assert.equal(L.layers.item_wall.slot, 'shield'); assert.deepEqual(L.order.s.slice(-2), ['shield', 'shield+']); assert.equal(L.order.e[0], 'shield'); assert.ok(L.layers.item_wall.animations.block.effects && L.layers.item_wall.animations.block.event);
  const plain = { directions: 1, fps: 4, view: 'side' }; assert.ok(c.render(Object.assign({ outfit }, plain)).manifest.animations.block, 'with a shield'); assert.ok(!c.render(plain).manifest.animations.block && !hero().render(plain).manifest.animations.block, 'without one');
});

test('the pixel look has flat tones, lines and the same shape', () => {
  const spec = { height: 64, body: sheet({ height: 480 }), sets: { steel: sheet({ height: 480, colors: STEEL, grow: 0.008 }) }, items: { sword: { kind: 'weapon', image: objects(), index: 0 } } }, c = figure.create(Object.assign({ look: 'pixel' }, spec)), o = { outfit: { set: 'steel', items: ['sword'] }, animation: 'walk', time: 0.2 };
  for (const direction of ['s', 'e', 'nw']) {
    const a = c.still(Object.assign({ direction }, o)), b = hero().still(Object.assign({ direction }, o)), A = ink(a), B = ink(b), colors = new Set(), same = (im, s) => { let n = 0; for (const q of s) if (s.has(q + 1) && [0, 1, 2].every((e) => im.data[q * 4 + e] === im.data[q * 4 + 4 + e])) n++; return n / s.size; };
    for (const q of A) { assert.equal(a.data[q * 4 + 3], 255); colors.add([...a.data.subarray(q * 4, q * 4 + 3)].join()); }
    assert.ok(colors.size <= 60 && colors.has('18,12,22'), direction + ': ' + colors.size + ' colours');
    assert.ok(same(a, A) > same(b, B) * 1.3, direction + ': ' + same(a, A).toFixed(2) + ' of the neighbours are equal, painted ' + same(b, B).toFixed(2));
    near(A.size / B.size, 1, 0.06, direction + ' size');
  }
  const d = { directions: ['s', 'e'], animations: ['walk'], fps: 5 }, L = c.layers(Object.assign({ items: ['sword'] }, d)), R = c.render(Object.assign({ outfit: o.outfit, effects: false }, d)), tones = (files) => { const s = new Set(); for (const im of files) for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3]) s.add((im.data[i] << 16) | (im.data[i + 1] << 8) | im.data[i + 2]); return s; };
  const layer = tones(Object.entries(L.files).filter(([n]) => /_steel_|item_/.test(n)).map((e) => e[1])), whole = tones(Object.values(R.files));
  assert.ok([...whole].filter((k) => !layer.has(k)).length <= whole.size * 0.1, 'the layers have the tones of the figure');
  assert.throws(() => figure.create(Object.assign({ look: 'oil' }, spec)), /Unknown look: oil \(have painted, pixel\)/);
});

test('the manifest says when and where a blow lands', () => {
  const c = hero(), r = c.render({ outfit: { items: ['sword'] }, animations: ['attack', 'cast', 'walk'], directions: ['s', 'e', 'w'], fps: 12 }), A = r.manifest.animations;
  assert.equal(A.walk.event, undefined);
  for (const [name, wanted] of [['attack', 0.46], ['cast', 0.5]]) {
    const time = A[name].event.frame / (A[name].frames - 1);
    near(time, wanted, 0.07, name);
    assert.deepEqual(Object.keys(A[name].event.points), ['s', 'e', 'w']);
    for (const d of ['s', 'e', 'w']) { // the point is on the hand or on the blade
      const im = c.still({ outfit: { items: ['sword'] }, animation: name, time, direction: d }), [x, y] = A[name].event.points[d]; let n = 0;
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (im.data[((c.ground + y + j) * im.width + Math.round(c.size / 2) + x + i) * 4 + 3]) n++;
      assert.ok(n > 5, name + ' ' + d + ': nothing at ' + [x, y]);
    }
  }
  assert.ok(A.cast.event.points.e[0] > 12 && A.cast.event.points.w[0] < -12, 'the hand points to the front');
  assert.throws(() => motions.motion({ duration: 1, keys: [[0, {}]], event: { time: 2, at: 'weapon' } }, 'x'), /event needs time/);
});

test('a weapon points where the pose says, and a helmet does not swing', () => {
  const c = figure.create({ height: 64, body: sheet({ height: 480 }), sets: { steel: sheet({ height: 480, colors: STEEL }) }, items: { sword: { kind: 'weapon', image: objects(), index: 0 }, pole: { kind: 'weapon', image: objects(), index: 0, length: 0.9 }, lance: { kind: 'weapon', image: objects(), index: 0, length: 0.9, staff: false } } });
  const aim = (pose) => turn.apply(turn.posed(c.rig, motions.whole(pose))[turn.B.tool].R, [0, 0, 1]);
  // where a wrist gets to, exactly; where it does not, as near as it goes
  for (const [armR, blade, to] of [[[0, 10, 20, 0], [0, 0], [0, 0, 1]], [[0, 10, 90, 0], [90, 0, 30], [0, 1, 0]], [[140, 30, 80, 0], [180, 0], [0, 0, -1]], [[120, 20, 60, 0], [0, 90, 45], [1, 0, 0]]]) aim({ armR, blade }).forEach((v, e) => near(v, to[e], 1e-4, armR + ' ' + blade));
  assert.ok(turn.missed(c.rig, motions.whole({ armR: [0, 10, 20, 0], blade: [180, 0] })) > 90, 'an arm that hangs cannot point to the back');
  assert.notDeepEqual(aim({ handR: [60, 0, 0] }), aim({}), 'a hand that is turned by the pose stays so');
  const cast = (item) => c.render({ outfit: { items: [item] }, animations: ['cast'], directions: ['e'] }).manifest.animations.cast.event;
  assert.ok(cast('pole').points.e[0] > cast('sword').points.e[0] + 4 && cast('pole').frame > cast('sword').frame, 'the spell leaves from the head of the staff');
  const [loose, still] = [1, 0].map((sway) => figure.create({ height: 64, sway, body: sheet({ height: 480 }), sets: { steel: sheet({ height: 480, colors: STEEL }) } })), same = (outfit) => [0, 0.2, 0.4, 0.7].every((time) => Buffer.compare(...[loose, still].map((f) => Buffer.from(f.still({ outfit, animation: 'run', direction: 'n', time }).data))) === 0);
  assert.ok(!same({}) && same({ head: 'steel' }), 'hair swings, a helmet does not');
  const bad = (staff) => () => motions.motion({ duration: 1, keys: [[0, {}]], staff }, 'x');
  assert.throws(bad({ keys: [] }), /staff needs keys/); assert.throws(bad({ keys: [[0, {}]], event: { time: 3, at: 'weapon' } }), /event needs time/);
});

test('a staff is held like a person holds it, and never goes through the body or the clothes', () => {
  const long = { pole: { kind: 'weapon', image: objects(), index: 0, length: 0.95 }, lance: { kind: 'weapon', image: objects(), index: 0, length: 0.95, staff: false } };
  const figures = { trousers: [{}], robe: [{ robe: 0.07 }], child: [{ head: 2 }], armour: [{}, { colors: STEEL, grow: 0.02 }] };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v) => v.map((w) => w / Math.hypot(...v)), degrees = (v) => (Math.asin(Math.max(-1, Math.min(1, v))) * 180) / Math.PI;
  for (const [name, [body, steel]] of Object.entries(figures)) {
    const c = figure.create({ height: 64, body: sheet({ height: 480, ...body }), sets: steel ? { steel: sheet({ height: 480, ...steel }) } : {}, items: long }), { rig } = c, J = rig.joints, worn = c.dress({ set: steel ? 'steel' : undefined, items: ['pole'] }), W = worn.weapon, has = { weapon: true, staff: W.below, wide: worn.wide, girth: worn.girth };
    const solid = [worn.slots.chest[0], ...worn.slots.legs], lance = c.dress({ items: ['lance'] });
    assert.ok(W.staff && !lance.weapon.staff && !lance.girth, name);
    for (const a of ['idle', 'walk', 'run', 'attack', 'thrust', 'cast', 'parry', 'hurt', 'die']) for (const yaw of [0, 45, 90, 315]) for (let i = 0; i < 12; i++) {
      const m = c.motion(a), t = m.loop ? i / 12 : i / 11, p = m.at(t, yaw, has), bones = turn.posed(rig, p), at = (b, q) => { const e = bones[turn.B[b]]; return turn.add(turn.apply(e.M, q), e.T); }, where = [name, a, yaw, t.toFixed(2)].join(' ');
      const heel = at('tool', W.heel), tip = at('tool', W.tip), d = unit(turn.sub(tip, heel));
      assert.ok(p.hold, where);
      for (const [S, side] of [['R', -1], ['L', 1]]) {
        if (S === 'L' && p.left[0] < 1) continue;
        const of = (b, q) => at(b + S, [Math.abs(q[0]) * side, q[1], q[2]]), palm = turn.sub(of('hand.', rig.hand), heel), arm = unit(turn.sub(of('fore.', J.wrist), of('fore.', J.elbow))), along = dot(palm, d);
        near(Math.hypot(...palm.map((v, e) => v - d[e] * along)), 0, 0.015, where + ': the hand ' + S + ' is on the staff');
        near(Math.hypot(...turn.sub(of('fore.', J.wrist), of('hand.', J.wrist))), 0, 1e-6, where + ': the wrist is whole');
        if (a !== 'die') near(degrees(dot(arm, d)), 0, 56, where + ': bend of the wrist ' + S);
      }
      assert.ok(Math.min(heel[1], tip[1]) > -0.005, where + ': it does not go into the ground');
      if (a === 'idle') near(heel[1], 0, 0.01, where + ': it stands on the ground');
      // where the staff passes through the plane of each ring of the body, it is outside of the ring
      for (const part of solid) {
        const n = part.mesh.columns, q = part.pts ? part.pts(bones, p, turn.camera(yaw, 26)) : turn.bend(part.mesh, bones);
        for (let r = 0; r <= part.mesh.rows; r += 3) {
          const ring = []; for (let j = 0; j < n; j += 4) ring.push([...q.slice((r * n + j) * 3, (r * n + j) * 3 + 3)]);
          const o = [0, 1, 2].map((e) => ring.reduce((s, v) => s + v[e], 0) / ring.length), x = turn.sub(ring[0], o), z = turn.sub(ring[Math.floor(ring.length / 4)], o), up = [x[1] * z[2] - x[2] * z[1], x[2] * z[0] - x[0] * z[2], x[0] * z[1] - x[1] * z[0]];
          if (Math.hypot(...up) < 1e-5) continue;
          const u = unit(x), N = unit(up), v = [N[1] * u[2] - N[2] * u[1], N[2] * u[0] - N[0] * u[2], N[0] * u[1] - N[1] * u[0]], A = dot(turn.sub(heel, o), N), B = dot(turn.sub(tip, o), N);
          if (A * B > 0) continue;
          const k = A / (A - B), hit = turn.sub(heel.map((w, e) => w + (tip[e] - w) * k), o), px = dot(hit, u), py = dot(hit, v); let inside = false;
          for (let j = 0; j < ring.length; j++) { const f = turn.sub(ring[j], o), g = turn.sub(ring[(j + 1) % ring.length], o), fy = dot(f, v), gy = dot(g, v); if (fy > py !== gy > py && px < ((dot(g, u) - dot(f, u)) * (py - fy)) / (gy - fy) + dot(f, u)) inside = !inside; }
          assert.ok(!inside, where + ': it goes through the body at ' + o[1].toFixed(2));
        }
      }
    }
  }
});

test('a hand closes its four fingers and the thumb around what it holds, and is a fist when it holds nothing', () => {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v) => v.map((w) => w / Math.hypot(...v)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const items = { sword: { kind: 'weapon', image: objects(), index: 0 }, pole: { kind: 'weapon', image: objects(), index: 0, length: 0.95 } };
  for (const [look, body] of [['painted', {}], ['painted', { robe: 0.07 }], ['painted', { head: 2 }], ['pixel', {}]]) {
    const c = figure.create({ height: 128, look, body: sheet({ height: 480, ...body }), items }); assert.equal(c.notes.items, undefined);
    for (const item of [null, 'sword', 'pole']) {
      const worn = c.dress({ items: item ? [item] : [] }), W = worn.weapon, has = { weapon: !!W, staff: !!W && W.staff && W.below, wide: worn.wide, girth: worn.girth };
      for (const a of ['idle', 'walk', 'attack', 'thrust', 'cast', 'die']) for (const yaw of [0, 90]) for (let i = 0; i < 6; i++) {
        const m = c.motion(a), t = i / (m.loop ? 6 : 5), p = m.at(t, yaw, has), bones = turn.posed(c.rig, p), at = (b, q) => { const e = bones[turn.B[b]]; return turn.add(turn.apply(e.M, q), e.T); };
        for (const S of ['R', 'L']) {
          const where = [look, item, a, yaw, t.toFixed(2), S].join(' '), part = worn.slots.gloves.filter((e) => e.bone === 'hand.' + S && e.when(p)), holds = !!W && (S === 'R' || (W.staff && p.left[0] > 0.95)); // the left hand closes when it is at the staff, and not on its way
          assert.deepEqual(part.map((e) => e.name), part.length === 5 && look === 'pixel' ? ['palm', 'finger0', 'finger1', 'finger2', 'thumb'] : ['palm', 'finger0', 'finger1', 'finger2', 'finger3', 'thumb'], where);
          assert.ok(part.every((e) => e.holds === holds), where + ': ' + (holds ? 'it is closed around the weapon' : 'it is a fist'));
          if (!holds || (S === 'L' && p.left[0] < 1)) continue;
          // around the axis of the weapon: no finger goes into the handle, and together they go around it
          const heel = at('tool', W.heel), d = unit(turn.sub(at('tool', W.tip), heel)), x = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), y = cross(d, x);
          for (const e of part.filter((v) => v.name !== 'palm')) {
            const q = turn.bend(e.mesh, bones), seen = new Set(); let least = 9, most = 0;
            for (let k = 0; k < q.length; k += 3) { const v = turn.sub([q[k], q[k + 1], q[k + 2]], heel), px = dot(v, x), py = dot(v, y), r = Math.hypot(px, py); least = Math.min(least, r); most = Math.max(most, r); seen.add(Math.floor(((Math.atan2(py, px) + Math.PI) / (2 * Math.PI)) * 23.99)); }
            assert.ok(least > W.handle * 0.8, where + ' ' + e.name + ': it goes into the handle, ' + least.toFixed(4)); assert.ok(most < W.handle + 0.06, where + ' ' + e.name + ': it is away from the handle');
            if (e.name !== 'thumb') assert.ok(seen.size >= 15, where + ' ' + e.name + ': it goes around ' + seen.size * 15 + ' degrees');
          }
        }
      }
    }
  }
  // a place where a hand cannot hold is a warning before the pictures are made
  const wrong = figure.create({ height: 48, body: sheet({ height: 480 }), items: { a: { kind: 'weapon', image: objects(), index: 0, grip: 1.1 }, b: { kind: 'weapon', image: objects(), index: 2, length: 1.2, grip: 0.5 } } }).notes.items;
  assert.deepEqual(wrong.map((n) => [n.item, n.level, n.code]), [['a', 'warning', 'grip'], ['b', 'warning', 'grip']]); assert.match(wrong[0].text, /nothing to hold/); assert.match(wrong[1].text, /so thick/);
});

test('a movement of the game is data too, and mistakes in it are explained', () => {
  const c = figure.create({ height: 48, body: sheet({ height: 400 }), motions: { wave: { duration: 600, loop: true, keys: [[0, {}], [0.5, { armL: [150, 20, 20, 0] }]] } } }), r = c.render({ animations: ['wave'], directions: 1, fps: 10 });
  assert.equal(r.manifest.animations.wave.frames, 6);
  const up = (t) => Math.min(...[...ink(c.still({ animation: 'wave', time: t }))].map((q) => Math.floor(q / c.size)));
  assert.ok(up(0.5) < up(0) - 2, 'the hand goes over the head');
  for (const [def, message] of [[{}, /needs pose/], [{ duration: 0, keys: [[0, {}]] }, /duration must be/], [{ duration: 1, keys: [[0.5, {}], [0.2, {}]] }, /must grow/]]) assert.throws(() => motions.motion(def, 'x'), message);
  assert.throws(() => c.still({ animation: 'jump' }), /Unknown animation: jump/);
  assert.throws(() => figure.create({ body: sheet(), items: { a: { kind: 'hat', image: objects() } } }), /Unknown kind of item: hat/);
  assert.throws(() => figure.create({ body: sheet(), height: 9 }), /height must be/);
});

test('prompts have the conditions that the reader checks', () => {
  const P = figure.prompts, character = P.character({ character: 'a tired baker.' });
  for (const t of ['#00FF00', 'front view', 'left profile', 'back view', 'right profile', 'A-pose', 'a tired baker.', 'No cape, no weapon', 'same head height']) assert.ok(character.includes(t), t);
  assert.ok(!character.includes('baker..'));
  assert.match(P.equipment({ equipment: 'red boots' }), /exactly the same places[^]+red boots/);
  assert.match(character, /Trousers or separate legs/);
  for (const t of [P.character({ character: 'a mage', robe: true }), P.equipment({ equipment: 'a long robe', robe: true })]) assert.ok(/hem is at the height of the ankles/.test(t) && !/between them from the thighs/.test(t) && !/no long skirt/.test(t), t);
  assert.match(P.body({ robe: true }), /which the robe covered, are now visible/);
  assert.match(P.diagonal({ equipment: true }), /Image 2 shows the same character/);
  assert.match(P.items({ items: ['a sword', 'a cape'] }), /2 separate object[^]+1\) a sword\.\n2\) a cape\./);
  for (const k of Object.keys(P.STYLES)) assert.ok(P.character({ character: 'x', style: k }).includes('Style: ' + P.STYLES[k]), k);
  assert.match(P.items({ items: ['a sword'], style: 'ink on paper' }), /Style: ink on paper\./);
  for (const k of ['character', 'equipment', 'items']) assert.throws(() => P[k](), /This prompt needs/);
});

test('an animated PNG keeps its frames and opens as a normal PNG', () => {
  const W = 7, H = 5, frame = (x) => { const d = new Uint8ClampedArray(W * H * 4); d.set([255, 0, 0, 255], (2 * W + x) * 4); return { data: d, ms: 40 }; }, buf = forge.encodeAPNG(W, H, [frame(1), frame(3), frame(3)]), list = [];
  for (let o = 8; o < buf.length; o += 12 + buf.readUInt32BE(o)) list.push([buf.toString('latin1', o + 4, o + 8), buf.subarray(o + 8, o + 8 + buf.readUInt32BE(o))]);
  assert.deepEqual(list.map((c) => c[0]), ['IHDR', 'acTL', 'fcTL', 'IDAT', 'fcTL', 'fdAT', 'fcTL', 'fdAT', 'IEND']);
  assert.equal(list[1][1].readUInt32BE(0), 3);
  assert.deepEqual([0, 4, 8, 12, 16].map((i) => list[4][1].readUInt32BE(i)), [1, 3, 1, 1, 2]); // only the pixels between the two places
  const first = forge.decodePNG(buf);
  assert.deepEqual([first.width, first.height, ...first.data.subarray((2 * W + 1) * 4, (2 * W + 1) * 4 + 4)], [W, H, 255, 0, 0, 255]);
  assert.throws(() => forge.encodeAPNG(W, H, []), /no frames/);
});

test('CLI: ask for a sheet, check it and make the character', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'figure-')), cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: 'utf8' }), save = (name, im) => forge.savePNG(im, path.join(dir, name));
  save('body.png', sheet({ height: 400 })); save('steel.png', sheet({ height: 400, colors: STEEL, grow: 0.008 })); save('bad.png', sheet({ height: 400, arm: -6 })); save('items.png', objects());
  fs.writeFileSync(path.join(dir, 'photo.png'), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]));
  const write = (name, o) => fs.writeFileSync(path.join(dir, name), typeof o === 'string' ? o : JSON.stringify(o));
  write('hero.json', { height: 48, body: 'body.png', sets: { steel: { image: 'steel.png' } }, items: { sword: { kind: 'weapon', image: 'items.png', index: 0 } }, render: [{ name: 'hero', outfit: { set: 'steel', items: ['sword'] }, animations: ['walk', 'attack'], directions: 2, fps: 6 }], layers: { animations: ['walk'], directions: 1, fps: 4 } });
  write('refused.json', { body: 'bad.png' }); write('odd.json', { body: 'body.png', armour: {} }); write('broken.json', '{'); write('photo.json', { body: 'photo.png' }); write('missing.json', { body: 'none.png' });

  const asked = cli('prompt', 'items', '--items', 'a sword; a cape');
  assert.equal(asked.status, 0, asked.stderr); assert.match(asked.stdout, /1\) a sword\.\n2\) a cape\./);
  const good = cli('check-sheet', 'body.png', 'steel.png'), mixed = cli('check-sheet', 'body.png', 'bad.png');
  assert.equal(good.status, 0, good.stdout + good.stderr); assert.match(good.stdout, /body\.png: OK[^]+steel\.png: OK/);
  assert.equal(mixed.status, 1); assert.match(mixed.stdout, /bad\.png: cannot be used\n {2}ERROR The arms touch[^\n]+\n {4}-> Ask for/);
  assert.equal(cli('check-sheet', 'items.png', '--kind', 'items', '--count', '3').status, 0);

  const run = cli('figure', 'hero.json', '--out', 'out');
  assert.equal(run.status, 0, run.stderr);
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'hero.json'), 'utf8')), layers = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'layers.json'), 'utf8'));
  const files = Object.values(info.animations).flatMap((a) => [a.file, a.effects && a.effects.file]).concat(Object.values(layers.layers).flatMap((l) => Object.values(l.animations).flatMap((a) => [a.file, a.over && a.over.file, a.effects && a.effects.file]).concat(l.icon)), 'hero_preview.png').filter(Boolean);
  assert.ok(files.length > 10);
  for (const f of files) assert.ok(forge.loadPNG(path.join(dir, 'out', f)).width > 0, f);
  const again = cli('figure', 'hero.json', '--out', 'out3', '--threads', '3'), names = fs.readdirSync(path.join(dir, 'out')); // the movements made at the same time
  assert.equal(again.status, 0, again.stderr); assert.equal(again.stdout.replace(/\n[^\n]+\n$/, ''), run.stdout.replace(/\n[^\n]+\n$/, '')); assert.deepEqual(fs.readdirSync(path.join(dir, 'out3')), names);
  for (const f of names) assert.ok(fs.readFileSync(path.join(dir, 'out', f)).equals(fs.readFileSync(path.join(dir, 'out3', f))), f + ' is another file when it is made by threads');

  for (const [args, status, message] of [
    [['figure', 'refused.json'], 1, /cannot be used:\n- The arms touch[^\n]+Ask for/], [['figure', 'odd.json'], 1, /unknown key armour \(have height, look, sway, body/], [['figure', 'broken.json'], 1, /broken\.json: /], [['figure', 'photo.json'], 1, /is a JPEG picture\. Convert it to PNG/],
    [['figure', 'missing.json'], 1, /Picture not found: .*none\.png/], [['figure', 'nothing.json'], 1, /file not found/], [['figure'], 2, /needs a JSON file/], [['figure', 'refused.json', '--threads', '2'], 1, /cannot be used:\n- The arms touch/], [['figure', 'hero.json', '--threads', 'x'], 2, /--threads must be a positive integer/], [['prompt'], 2, /needs a step: character, body, equipment, diagonal, items/], [['prompt', 'character'], 2, /needs --character/],
    [['prompt', 'body', '--cloth', 'x'], 2, /Unknown option: --cloth/], [['prompt', 'items', '--items', 'a sword', '--robe'], 2, /--robe is for prompt character, body and equipment/], [['check-sheet'], 2, /at least one PNG/], [['check-sheet', 'body.png', '--kind', 'x'], 2, /--kind must be one of/],
  ]) { const r = cli(...args); assert.equal(r.status, status, args.join(' ') + ': ' + r.stderr); assert.match(r.stderr, message); assert.ok(!/\n\s+at .+:\d+:\d+/.test(r.stderr), r.stderr); }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('no wrist turns or bends more than that of a person, in every movement and direction, and the blade still points where the movement says', () => {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], deg = 180 / Math.PI, clip = (v) => Math.max(-1, Math.min(1, v));
  const items = { sword: { kind: 'weapon', image: objects(), index: 0 } }, swing = (armR, blade) => ({ duration: 400, keys: [[0, {}], [0.5, { armR, blade }], [1, {}]] });
  const c = forge.figure.create({ height: 48, body: sheet({ height: 400 }), items, motions: { back: swing([0, 20, 40, 0], [-170, 30, 0]), front: swing([40, 20, 40, 0], [30, 0, 0]) } });
  // the handle and the forearm: how much the hand leans to the little finger, how much the forearm turns from the hinge of the elbow, and how far the hand bends to the palm
  const wrist = (b, S) => {
    const E = b[turn.B['fore.' + S]].R, H = b[turn.B['hand.' + S]].R, col = (M, i) => [M[i], M[i + 3], M[i + 6]], f = col(E, 1).map((v) => -v), tool = col(b[turn.B.tool].M, 2), own = H && dot(f, col(H, 1).map((v) => -v));
    return { lean: Math.asin(clip(dot(tool, f))) * deg, twist: Math.abs(Math.atan2(dot(tool, col(E, 0)), dot(tool, col(E, 2)))) * deg, bend: Math.acos(clip(own)) * deg };
  };
  for (const name of Object.keys(motions.MOTIONS)) for (const has of [{ weapon: true }, { weapon: true, staff: true }]) for (let yaw = 0; yaw < 360; yaw += 45) for (let t = 0; t <= 1.0001; t += 0.05) {
    const p = c.motion(name).at(Math.min(t, 1), yaw, has), b = turn.posed(c.rig, p), where = [name, has.staff ? 'staff' : 'sword', yaw, t.toFixed(2)].join(' ');
    assert.ok(turn.missed(c.rig, p) < 15, where + ': the blade stays far from where it should point, ' + turn.missed(c.rig, p).toFixed(0));
    for (const S of p.hold && p.left[0] > 0.95 ? ['R', 'L'] : ['R']) {
      const w = wrist(b, S);
      assert.ok(w.lean < 60 && w.lean > -32, where + ' ' + S + ': leans ' + w.lean.toFixed(0)); assert.ok(w.twist < 84, where + ' ' + S + ': turns ' + w.twist.toFixed(0)); assert.ok(w.bend < 46, where + ' ' + S + ': the hand leaves the line of the forearm, ' + w.bend.toFixed(0));
    }
  }
  // what a movement of one's own cannot have is said, and the wrist stays whole
  assert.deepEqual((c.notes.motions || []).map((n) => [n.code, n.motion]), [['wrist', 'back']]); assert.match(c.notes.motions[0].text, /^at 0\.\d+ the blade/);
  assert.ok(wrist(turn.posed(c.rig, c.motion('back').at(0.5, 0, { weapon: true })), 'R').twist < 84);
});
