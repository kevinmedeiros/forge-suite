'use strict';
// Animated effects of skills (forge.effects) and the command that saves them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const forge = require('../src/index');
const { parseColor } = require('../src/core');

const E = forge.effects, NAMES = Object.keys(E.EFFECTS);
const count = (c) => { let n = 0; for (let i = 3; i < c.data.length; i += 4) if (c.data[i]) n++; return n; };
/** Part of the pixels that change between two frames. */
const change = (a, b) => { let n = 0, all = 0; for (let i = 0; i < a.data.length; i += 4) { const x = a.data[i + 3], y = b.data[i + 3]; if (!x && !y) continue; all++; if (x !== y || a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1]) n++; } return n / (all || 1); };

test('every effect has clean pixels of its own colours, inside its picture', () => {
  for (const name of NAMES) for (const size of [48, 96]) {
    const colors = ['#102030', '#305070', '#60a0c0', '#b0e0f0', '#ffffff'], r = E.effect(name, { size, colors }), known = new Set(colors.map((c) => parseColor(c).slice(0, 3).join()));
    let most = 0;
    for (const f of r.frames) {
      let cut = 0; for (let k = 0; k < size; k++) for (const [x, y] of [[k, size - 1], [0, k], [size - 1, k]].concat(name === 'lightning' ? [] : [[k, 0]])) if (f.data[(y * size + x) * 4 + 3]) cut++; // lightning comes from above; some sparks may leave
      assert.ok(cut <= size * 0.08, name + ' ' + size + ' is cut at the edge: ' + cut + ' pixels');
      assert.deepEqual([f.width, f.height], [size, size]);
      for (let i = 0; i < f.data.length; i += 4) if (f.data[i + 3]) { assert.equal(f.data[i + 3], 255, name); assert.ok(known.has([...f.data.subarray(i, i + 3)].join()), name + ' has another colour: ' + f.data.subarray(i, i + 3)); }
      most = Math.max(most, count(f));
    }
    assert.ok(most > size * size * 0.03 && most < size * size * 0.75, name + ' ' + size + ': ' + most + ' pixels');
  }
});

test('a smooth effect has soft light in the same place', () => {
  for (const name of Object.keys(forge.effects.EFFECTS)) {
    const o = { size: 64, seed: 3 }, hard = forge.effects.effect(name, o).frames, soft = forge.effects.effect(name, Object.assign({ smooth: true }, o)).frames, sum = (list, fn) => list.reduce((n, c) => { for (let i = 3; i < c.data.length; i += 4) n += fn(c.data[i]); return n; }, 0);
    assert.equal(soft.length, hard.length, name); assert.deepEqual([soft[0].width, soft[0].height], [hard[0].width, hard[0].height], name);
    assert.equal(sum(hard, (v) => (v > 0 && v < 255 ? 1 : 0)), 0, name); assert.ok(sum(soft, (v) => (v > 0 && v < 255 ? 1 : 0)) > 40, name + ' has hard edges');
    const light = sum(soft, (v) => v / 255) / sum(hard, (v) => v / 255); assert.ok(light > 0.45 && light < 1.5, name + ': ' + light.toFixed(2) + ' of the light');
  }
});

test('a loop goes on without a jump, and another effect ends empty', () => {
  for (const name of NAMES) {
    const { frames, info } = E.sheet(name, { size: 96 }), n = frames.length, steps = frames.slice(1).map((f, i) => change(frames[i], f));
    if (info.loop) assert.ok(change(frames[n - 1], frames[0]) <= Math.max(...steps) * 1.15 + 0.02, name + ' jumps at the end of the loop');
    else assert.ok(count(frames[n - 1]) < Math.max(...frames.map(count)) * 0.2, name + ' does not go away');
  }
});

test('the same seed gives the same effect, and another seed another one', () => {
  for (const name of ['explosion', 'ice', 'lightning', 'impact']) {
    const one = (seed) => Buffer.from(E.effect(name, { size: 64, seed }).image.data);
    assert.ok(one(3).equals(one(3)), name); assert.ok(!one(3).equals(one(4)), name);
  }
});

test('the sheet has the cells that its JSON says', () => {
  const { image, frames, info } = E.sheet('ice', { size: 64, frames: 10 }, 256);
  assert.deepEqual([info.columns, info.lines, info.frames, image.width, image.height], [4, 3, 10, 256, 192]);
  assert.deepEqual(info.anchor, [32, 52]); // the ground
  const i = 6, cut = image.crop((i % 4) * 64, Math.floor(i / 4) * 64, 64, 64);
  assert.ok(Buffer.from(cut.data).equals(Buffer.from(frames[i].data)));
});

test('a spin is drawn in two halves, and a circle can open', () => {
  const all = E.spin({ size: 64 }), back = E.spin({ size: 64, part: 'back' }), front = E.spin({ size: 64, part: 'front' }), f = 5;
  assert.ok(count(back.frames[f]) > 0 && count(front.frames[f]) > 0);
  assert.ok(Math.abs(count(back.frames[f]) + count(front.frames[f]) - count(all.frames[f])) <= 66); // they can share the row of the middle
  const open = [0.25, 0.5, 1].map((v) => count(E.circle({ size: 96, open: v, frames: 1 }).frames[0]));
  assert.ok(open[0] < open[1] && open[1] < open[2], String(open));
});

test('an effect works with one frame, one colour, a camera from above and a large smooth picture', () => {
  const inside = (c) => { let all = 0, rim = 0; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (c.data[(y * c.width + x) * 4 + 3]) { all++; if (!x || !y || x === c.width - 1 || y === c.height - 1) rim++; } return [all, rim]; };
  for (const name of NAMES) { const e = E.effect(name, { size: 48, frames: 1 }); assert.equal(e.frames.length, 1); assert.ok(inside(e.frames[0])[0] > 20, name + ' alone is empty'); assert.ok(count(E.effect(name, { size: 48, frames: 3, colors: ['#88aaff'] }).frames[1]), name + ' with one colour'); }
  for (const c of E.spin({ size: 96, pitch: 90 }).frames) assert.equal(inside(c)[1], 0, 'a spin seen from above is cut');
  const orb = E.effect('orb', { size: 384, frames: 1, smooth: true }); assert.equal(orb.frames[0].width, 384);
});

test('mistakes are explained', () => {
  assert.throws(() => E.effect('nova'), /Unknown effect: nova \(have impact, /);
  assert.throws(() => E.ice({ spike: 3 }), /Unknown option: spike \(have size, seed, ms, frames, colors, spikes\)/);
  assert.throws(() => E.dust({ puff: 3 }), /Unknown option: puff/);
  assert.throws(() => E.orb({ colors: 'pink' }), /Unknown effect colours: pink/);
  assert.throws(() => E.wave({ size: 4 }), /size from 16/);
  assert.throws(() => E.spin({ part: 'left' }), /part must be/);
});

test('CLI: effect saves the sheet, its JSON and a preview', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'effect-')), cli = (...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'asset-forge-2d.js'), 'effect', ...args], { cwd: dir, encoding: 'utf8' });
  const r = cli('orb', 'heal', '--size', '48', '--colors', '#200, #f00, #fff', '--out', 'fx');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'fx')).sort(), ['heal.json', 'heal.png', 'heal_preview.png', 'orb.json', 'orb.png', 'orb_preview.png']);
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'fx', 'orb.json'), 'utf8')), im = forge.loadPNG(path.join(dir, 'fx', info.file));
  assert.deepEqual([im.width, im.height, info.loop], [info.columns * 48, info.lines * 48, true]);
  for (const [args, message] of [[[], /needs a name: impact, /], [['nova'], /Unknown effect: nova/], [['ice', '--angle', '90'], /--angle is for impact, wave and orb/], [['orb', '--angle', 'up'], /--angle must be a number/], [['orb', '--colour', 'x'], /Unknown option: --colour/], [['orb', '--size', 'big'], /--size must be a positive integer/]]) { const e = cli(...args); assert.equal(e.status, 2, e.stderr); assert.match(e.stderr, message); }
  fs.rmSync(dir, { recursive: true, force: true });
});
