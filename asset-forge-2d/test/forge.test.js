'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const forge = require('../src/index');

const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'asset-forge-2d.js');

function tmpdir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'af2d-')); }
function bytes(c) { return Buffer.from(c.data.buffer, c.data.byteOffset, c.data.byteLength); }

test('seeded PRNG is deterministic and seed-sensitive', () => {
  const a = forge.rng(42), b = forge.rng(42), c = forge.rng(43);
  const sa = Array.from({ length: 20 }, () => a());
  const sb = Array.from({ length: 20 }, () => b());
  const sc = Array.from({ length: 20 }, () => c());
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  for (const v of sa) assert.ok(v >= 0 && v < 1);
});

test('tileable generators are deterministic for the same seed', () => {
  for (const preset of Object.keys(forge.tileable.PRESETS)) {
    const a = forge.tileable.tileable({ preset, seed: 7, resolution: 64 });
    const b = forge.tileable.tileable({ preset, seed: 7, resolution: 64 });
    const c = forge.tileable.tileable({ preset, seed: 8, resolution: 64 });
    assert.ok(bytes(a).equals(bytes(b)), preset + ' same seed differs');
    assert.ok(!bytes(a).equals(bytes(c)), preset + ' different seed identical');
  }
});

test('sprites, UI, icons, particles and paper are deterministic', () => {
  const pairs = [
    () => forge.sprite.template('hero'),
    () => forge.ui.panel(96, 64, { theme: 'parchment', seed: 3 }),
    () => forge.ui.button(80, 28, { label: 'OK', state: 'hover' }),
    () => forge.icons.potion({ size: 48, liquid: '#3a6ad8' }),
    () => forge.particles.smoke({ seed: 5 }).image,
    () => forge.noise.paper({ seed: 2, resolution: 96 }),
  ];
  for (const fn of pairs) assert.ok(bytes(fn()).equals(bytes(fn())));
});

test('tileable textures are seamless (wrap jump comparable to interior neighbour jump)', () => {
  for (const preset of Object.keys(forge.tileable.PRESETS)) {
    for (const resolution of [64, 128]) for (const seed of [1, 3, 12]) {
      const t = forge.tileable.tileable({ preset, seed, resolution });
      const s = forge.tileable.seamScore(t);
      assert.ok(s.horizontal.ratio <= 1.25, preset + ' horizontal seam ratio ' + s.horizontal.ratio.toFixed(2));
      assert.ok(s.vertical.ratio <= 1.25, preset + ' vertical seam ratio ' + s.vertical.ratio.toFixed(2));
    }
  }
});

test('seamScore detects a broken seam', () => {
  const t = forge.tileable.tileable({ preset: 'grass', seed: 3, resolution: 64 });
  // non-periodic brightness ramp: interior steps stay tiny, the wrap jumps hard
  for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) {
    const p = t.getPixel(x, y), k = 1 - 0.6 * (x / t.width) - 0.3 * (y / t.height);
    t.setPixel(x, y, [p[0] * k, p[1] * k, p[2] * k, 255]);
  }
  const s = forge.tileable.seamScore(t);
  assert.ok(s.horizontal.ratio > 1.25, 'h ' + s.horizontal.ratio);
  assert.ok(s.vertical.ratio > 1.25, 'v ' + s.vertical.ratio);
});

test('a non-periodic texture (clamped noise) fails the seamlessness check', () => {
  const c = forge.createCanvas(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const n = forge.noise.fbm(x / 12, y / 12, 4, { octaves: 3 }); // no period -> not tileable
    const v = Math.round(n * 255);
    c.setPixel(x, y, [v, v, v, 255]);
  }
  // shift brightness ramp so edges differ strongly
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const p = c.getPixel(x, y); c.setPixel(x, y, [p[0] * x / 63, p[1], p[2], 255]); }
  const s = forge.tileable.seamScore(c);
  assert.ok(s.horizontal.ratio > 1.25);
});

test('PNG output: dimensions, RGBA color type, alpha channel preserved', () => {
  const dir = tmpdir();
  const p = forge.icons.potion({ size: 40 });
  const file = forge.savePNG(p, path.join(dir, 'potion.png'));
  const buf = fs.readFileSync(file);
  const h = forge.decodePNG(buf);
  assert.equal(h.width, 40);
  assert.equal(h.height, 40);
  const header = require('../src/png').readPNGHeader(buf);
  assert.equal(header.colorType, 6, 'RGBA');
  assert.equal(header.depth, 8);
  let transparent = 0, opaque = 0;
  for (let i = 3; i < h.data.length; i += 4) { if (h.data[i] === 0) transparent++; else if (h.data[i] === 255) opaque++; }
  assert.ok(transparent > 0, 'has transparent background');
  assert.ok(opaque > 0, 'has opaque pixels');
  assert.ok(Buffer.from(h.data.buffer).equals(bytes(p)), 'round-trip pixels identical');

  const tile = forge.tileable.tileable({ preset: 'wood', seed: 1, resolution: 32 });
  const th = forge.decodePNG(forge.encodePNG(tile.width, tile.height, tile.data));
  assert.equal(th.width, 32);
  for (let i = 3; i < th.data.length; i += 4) assert.equal(th.data[i], 255, 'tile fully opaque');
});

test('PNG encoding is deterministic', () => {
  const a = forge.particles.spark({ size: 32, frames: 4 }).image;
  assert.ok(forge.encodePNG(a.width, a.height, a.data).equals(forge.encodePNG(a.width, a.height, a.data)));
});

test('pixel mode has hard alpha; smooth mode has antialiased alpha', () => {
  const px = forge.createCanvas(32, 32, { mode: 'pixel' });
  px.circle(16, 16, 10, '#ff0000');
  assert.equal(px.hasPartialAlpha(), false);
  const sm = forge.createCanvas(32, 32, { mode: 'smooth' });
  sm.circle(16, 16, 10, '#ff0000');
  assert.equal(sm.hasPartialAlpha(), true);
});

test('outline surrounds the silhouette and symmetry mirrors', () => {
  const c = forge.createCanvas(16, 16, { mode: 'pixel' });
  c.rect(6, 6, 4, 4, '#ffffff');
  const before = c.opaqueCount();
  c.outline('#000000');
  assert.equal(c.opaqueCount(), before + 4 * 4 + 4);
  assert.deepEqual(c.getPixel(5, 5), [0, 0, 0, 255]);
  assert.deepEqual(c.getPixel(7, 7), [255, 255, 255, 255]);

  const s = forge.createCanvas(8, 4, { mode: 'pixel' });
  s.setPixel(1, 2, '#ff0000');
  s.mirrorLeftToRight();
  assert.deepEqual(s.getPixel(6, 2), [255, 0, 0, 255]);
});

test('9-slice keeps corners unscaled when the panel grows', () => {
  const src = forge.ui.panelSource({ theme: 'parchment', size: 48, border: 8 });
  const a = forge.ui.panel(120, 80, { source: src });
  const b = forge.ui.panel(240, 160, { source: src });
  const m = src.margins.left;
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
    assert.deepEqual(a.getPixel(x, y), b.getPixel(x, y), 'corner pixel ' + x + ',' + y);
    assert.deepEqual(a.getPixel(x, y), src.image.getPixel(x, y));
  }
});

test('sprite sheet packing returns frames metadata', () => {
  const sheet = forge.sprite.packSheet([{ name: 'a', image: forge.sprite.template('coin') }, { name: 'b', image: forge.sprite.template('heart') }], { columns: 2, padding: 1 });
  assert.equal(sheet.image.width, 2 * 16 + 3);
  assert.deepEqual(Object.keys(sheet.frames), ['a', 'b']);
});

test('CLI build runs demo scripts and sheet packs a contact sheet', () => {
  const dir = tmpdir();
  for (const s of ['generate_ui_kit.js', 'generate_potion_icons.js', 'generate_wood_tile.js', 'generate_particles.js', 'generate_sprites.js']) {
    const r = spawnSync(process.execPath, [CLI, 'build', path.join(ROOT, 'projects', 'rpg_demo', s), '--out', dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, s + ' failed: ' + r.stderr);
  }
  for (const f of ['ui/panel_parchment.png', 'icons/potion_health.png', 'tiles/wood_planks.png', 'particles/slash.png', 'sprites/hero.png']) {
    assert.ok(fs.existsSync(path.join(dir, f)), 'missing ' + f);
  }
  const sheet = path.join(dir, 'contact.png');
  const r = spawnSync(process.execPath, [CLI, 'sheet', dir, '--out', sheet, '--columns', '6'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const h = require('../src/png').readPNGHeader(fs.readFileSync(sheet));
  assert.ok(h.width > 100 && h.height > 100);
  assert.equal(h.colorType, 6);
});

test('CLI build is reproducible byte-for-byte', () => {
  const d1 = tmpdir(), d2 = tmpdir();
  const script = path.join(ROOT, 'projects', 'rpg_demo', 'generate_wood_tile.js');
  spawnSync(process.execPath, [CLI, 'build', script, '--out', d1]);
  spawnSync(process.execPath, [CLI, 'build', script, '--out', d2]);
  const a = fs.readFileSync(path.join(d1, 'tiles', 'wood_planks.png'));
  const b = fs.readFileSync(path.join(d2, 'tiles', 'wood_planks.png'));
  assert.ok(a.equals(b));
});

test('lab shares the library sources and exposes parameter export', () => {
  const html = fs.readFileSync(path.join(ROOT, 'lab', 'index.html'), 'utf8');
  for (const s of ['../src/core.js', '../src/canvas.js', '../src/noise.js', 'exportPng', 'exportJson']) assert.ok(html.includes(s), 'lab missing ' + s);
  assert.ok(!html.includes('<\\/script>'));
});
