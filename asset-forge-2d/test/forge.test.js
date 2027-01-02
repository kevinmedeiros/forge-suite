'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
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

test('a PNG with many colours is stored in less space and comes back the same', () => {
  const zlib = require('zlib'), W = 120, H = 90, make = (fn) => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set(fn(x, y), (y * W + x) * 4); return d; };
  const painting = make((x, y) => [120 + 90 * Math.sin(x / 17 + y / 31), 90 + y + 30 * Math.cos(x / 9), (x * y) / 60, x < 20 ? 0 : x < 26 ? (x - 20) * 42 : 255]), pixels = make((x, y) => ((x >> 3) + (y >> 3)) % 2 ? [200, 60, 30, 255] : [0, 0, 0, 0]);
  const rows = (buf) => { const at = buf.indexOf('IDAT'), raw = zlib.inflateSync(buf.subarray(at + 4, at + 4 + buf.readUInt32BE(at - 4))); return Array.from({ length: H }, (_, y) => raw[y * (W * 4 + 1)]); };
  const a = forge.encodePNG(W, H, painting), b = forge.encodePNG(W, H, pixels), plain = Buffer.alloc((W * 4 + 1) * H); for (let y = 0; y < H; y++) Buffer.from(painting.buffer).copy(plain, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
  assert.ok(a.length < zlib.deflateSync(plain, { level: 9 }).length * 0.8, a.length + ' bytes'); assert.ok(rows(a).some((f) => f > 0) && rows(b).every((f) => f === 0));
  for (const [buf, data] of [[a, painting], [b, pixels]]) { const im = forge.decodePNG(buf); assert.deepEqual([im.width, im.height], [W, H]); assert.ok(Buffer.from(im.data).equals(Buffer.from(data.buffer))); }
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

test('a PNG from another program: one transparent colour is read, and a broken file is refused', () => {
  const zlib = require('zlib'), SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), e = Buffer.alloc(4); n.writeUInt32BE(data.length); e.writeUInt32BE(crc(b)); return Buffer.concat([n, b, e]); };
  const png = (w, h, color, rows, clear) => { const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = color; return Buffer.concat([SIG, chunk('IHDR', head), clear ? chunk('tRNS', Buffer.from(clear)) : Buffer.alloc(0), chunk('IDAT', zlib.deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]); };
  const read = (b) => [...forge.decodePNG(b).data];
  assert.deepEqual(read(png(2, 1, 2, [0, 255, 0, 255, 1, 2, 3], [0, 255, 0, 0, 0, 255])), [255, 0, 255, 0, 1, 2, 3, 255]);
  assert.deepEqual(read(png(2, 1, 0, [0, 7, 9], [0, 7])), [7, 7, 7, 0, 9, 9, 9, 255]);
  assert.throws(() => read(png(2, 1, 0, [9, 7, 9])), /unknown filter 9/); assert.throws(() => read(png(2, 2, 0, [0, 7, 9])), /not complete/);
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

test('9-slice keeps all four borders when the panel is smaller than its margins', () => {
  // every ring of the source has its own colour, so each pixel tells its distance to the nearest edge
  const S = 32, src = forge.createCanvas(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const ring = Math.min(x, y, S - 1 - x, S - 1 - y);
    src.setPixel(x, y, [ring * 10, 100, 200, 255]);
  }
  for (const mode of ['stretch', 'tile']) for (const [w, h] of [[24, 24], [16, 48], [48, 15], [9, 9]]) {
    const c = forge.createCanvas(w, h);
    c.nineSlice(src, 0, 0, w, h, 13, { mode });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x !== 0 && y !== 0 && x !== w - 1 && y !== h - 1) continue;
      assert.equal(c.getPixel(x, y)[0], 0, mode + ' ' + w + 'x' + h + ' lost its border at ' + x + ',' + y);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      assert.deepEqual(c.getPixel(x, y), c.getPixel(w - 1 - x, h - 1 - y), mode + ' ' + w + 'x' + h + ' is not symmetric');
    }
  }
});

test('gradient accepts a Ramp', () => {
  const colors = ['#102030', '#80c0f0', '#ffffff'];
  const { Ramp } = forge.color;
  const draw = (opts) => { const c = forge.createCanvas(24, 16); c.gradient({ direction: 'horizontal', ...opts }); return Array.from(c.data); };
  assert.deepEqual(draw({ colors: new Ramp(colors) }), draw({ colors }));
  // the ramp keeps its own settings, and explicit options win over them
  assert.deepEqual(draw({ colors: new Ramp(colors, { steps: 4, intensity: 0.5 }) }), draw({ colors, steps: 4, intensity: 0.5 }));
  assert.deepEqual(draw({ colors: new Ramp(colors, { steps: 4, intensity: 0.5 }), steps: 3 }), draw({ colors, steps: 3, intensity: 0.5 }));
  const ramp = new Ramp(colors, { steps: 4 });
  draw({ colors: ramp, steps: 2 });
  assert.equal(ramp.steps, 4);
});

test('parseColor rejects strings that are not hex colors', () => {
  for (const bad of ['red', 'blue', 'gold', '#zzzzzz', '#12345g', '', '#', 'white']) {
    assert.throws(() => forge.color.parseColor(bad), /Invalid color/, bad);
  }
  assert.deepEqual(forge.color.parseColor('#f80'), [255, 136, 0, 255]);
  assert.deepEqual(forge.color.parseColor('FF880080'), [255, 136, 0, 128]);
  assert.deepEqual(forge.color.parseColor('transparent'), [0, 0, 0, 0]);
});

test('hero and heart silhouettes are symmetric', () => {
  for (const [name, last] of [['hero', 15], ['heart', 14]]) for (const outline of [true, false]) {
    const s = forge.sprite.template(name, { outline });
    for (let y = 0; y < s.height; y++) for (let x = 0; x <= last; x++) {
      assert.equal(s.getPixel(x, y)[3], s.getPixel(last - x, y)[3], name + ' stray pixel at ' + x + ',' + y);
    }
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

test('CLI build runs the whole demo through build_all.js, like npm run demo', () => {
  const viaCli = tmpdir(), viaDemo = tmpdir();
  const script = path.join(ROOT, 'projects', 'rpg_demo', 'build_all.js');
  const r = spawnSync(process.execPath, [CLI, 'build', script, '--out', viaCli], { cwd: tmpdir(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const d = spawnSync(process.execPath, [script, viaDemo], { encoding: 'utf8' }); // npm run demo
  assert.equal(d.status, 0, d.stderr);
  for (const f of ['ui/panel_parchment.png', 'icons/potion_health.png', 'tiles/wood_planks.png', 'particles/slash.png', 'sprites/hero.png', 'showcase.png']) {
    assert.ok(fs.readFileSync(path.join(viaCli, f)).equals(fs.readFileSync(path.join(viaDemo, f))), f);
  }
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

/** Run the lab page's own scripts against a minimal fake DOM. Returns { lab, set(controls) }. */
function openLab() {
  const file = path.join(ROOT, 'lab', 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  const els = {};
  const element = (id) => els[id] || (els[id] = {
    value: '', style: {}, checked: true, addEventListener() {}, appendChild() {},
    getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }),
  });
  for (const m of html.matchAll(/<input[^>]*\bid="(\w+)"[^>]*\bvalue="([^"]*)"/g)) element(m[1]).value = m[2];
  for (const m of html.matchAll(/<select id="(\w+)">\s*<option(?: value="([^"]*)")?>([^<]*)/g)) element(m[1]).value = m[2] || m[3];
  const sandbox = { document: { getElementById: element, createElement: () => element('new'), querySelectorAll: () => [] }, addEventListener() {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    vm.runInContext(m[1] ? fs.readFileSync(path.resolve(path.dirname(file), m[1]), 'utf8') : m[2], sandbox, { filename: m[1] || 'lab/index.html' });
  }
  return { lab: sandbox.AF2DLab, set(controls) { for (const k of Object.keys(controls)) element(k).value = String(controls[k]); } };
}

test('JSON exported by the lab renders the same pixels in Node', () => {
  const { lab, set } = openLab();
  const html = fs.readFileSync(path.join(ROOT, 'lab', 'index.html'), 'utf8');
  const presets = [...html.match(/<select id="preset">([\s\S]*?)<\/select>/)[1].matchAll(/value="(\w+)"/g)].map((m) => m[1]);
  assert.equal(presets.length, 11);
  for (const preset of presets) for (const plank_count of [1, 4, 7]) for (const mode of ['smooth', 'pixel']) {
    set({ preset, plank_count, mode, resolution: 64, seed: 5, ramp_intensity: 1.3, noise_density: 1.4, theme: 'stone' });
    const inLab = lab.generate(lab.params());
    const json = JSON.parse(JSON.stringify(lab.params()));
    const inNode = forge.fromPreset(json);
    const where = [preset, plank_count, mode].join(' ');
    assert.deepEqual([inLab.width, inLab.height], [inNode.width, inNode.height], where);
    assert.ok(bytes(inLab).equals(bytes(inNode)), where + ' differs');
    // tile presets keep working with the generator the docs always pointed to
    if (forge.tileable.PRESETS[preset]) assert.ok(bytes(inLab).equals(bytes(forge.tileable.tileable(json))), where + ' differs (tileable)');
  }
});

test('lab row slider changes stone presets', () => {
  const { lab, set } = openLab();
  for (const preset of ['dungeon_stone', 'brick', 'cobble']) {
    set({ preset, plank_count: 4, resolution: 64 });
    const four = forge.fromPreset(lab.params());
    set({ plank_count: 8 });
    assert.ok(!bytes(four).equals(bytes(forge.fromPreset(lab.params()))), preset);
  }
});

test('fromPreset rejects unknown presets', () => {
  assert.throws(() => forge.fromPreset({ preset: 'lava' }), /Unknown preset: lava/);
});

test('bitmap font draws every keyboard character and accented letters', () => {
  const draw = (text) => { const c = new forge.Canvas(140, 20); forge.font.drawText(c, text, 4, 6); return bytes(c); };
  assert.ok(draw('\u4e16').equals(draw('?')), 'characters without a glyph still show "?"');

  const seen = new Map();
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).filter((ch) => !/[a-z]/.test(ch));
  for (const ch of [...ascii, ...'\u00c1\u00c0\u00c2\u00c3\u00c4\u00c9\u00c8\u00ca\u00cb\u00cd\u00cc\u00ce\u00cf\u00d3\u00d2\u00d4\u00d5\u00d6\u00da\u00d9\u00db\u00dc\u00c7\u00d1']) {
    const key = draw(ch).toString('base64');
    assert.ok(!seen.has(key), ch + ' looks the same as ' + seen.get(key));
    seen.set(key, ch);
  }
  for (const [ch, glyph] of Object.entries(forge.font.GLYPHS)) {
    assert.deepEqual(glyph.map((row) => row.length), [5, 5, 5, 5, 5, 5, 5], 'glyph size of ' + ch);
    assert.ok(glyph.every((row) => /^[#.]+$/.test(row)), 'glyph pixels of ' + ch);
  }
  assert.ok(draw('po\u00e7\u00e3o').equals(draw('PO\u00c7\u00c3O')), 'lowercase');
  assert.ok(draw('Poc\u0327a\u0303o').equals(draw('PO\u00c7\u00c3O')), 'decomposed accents');
  assert.ok(draw('\u0160ANSA').equals(draw('SANSA')), 'an unknown accent keeps the letter');
  assert.ok(draw('\u201cOK\u201d').equals(draw('"OK"')), 'curly quotes');
});

test('accents do not move the letters and measureText tells the space they need', () => {
  const { drawText, measureText } = forge.font;
  assert.deepEqual(measureText('POCAO', 2), { w: 58, h: 14, above: 0, below: 0 });
  assert.deepEqual(measureText('Po\u00e7\u00e3o', 2), { w: 58, h: 14, above: 6, below: 4 });
  for (const text of ['', 'Po\u00e7\u00e3o', 'Poc\u0327a\u0303o', 'Stra\u00dfe', '\u{1F5E1} Espada', 'Ni\u0301vel']) {
    const c = new forge.Canvas(120, 30);
    const m = drawText(c, text, 10, 10, { scale: 1 });
    assert.deepEqual(measureText(text, 1), m, text);
    const rows = [], cols = [];
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (c.data[(y * c.width + x) * 4 + 3]) { rows.push(y); cols.push(x); }
    if (!text) { assert.equal(rows.length, 0); continue; }
    assert.deepEqual([Math.min(...rows), Math.max(...rows)], [10 - m.above, 10 + m.h + m.below - 1], text + ' height');
    assert.ok(Math.min(...cols) >= 10 && Math.max(...cols) < 10 + m.w, text + ' width');
  }
  const plain = new forge.Canvas(60, 30), accented = new forge.Canvas(60, 30);
  drawText(plain, 'POCAO', 5, 10); drawText(accented, 'PO\u00c7\u00c3O', 5, 10);
  const box = (c) => Buffer.from(c.data.buffer, c.data.byteOffset + 10 * 60 * 4, 7 * 60 * 4);
  assert.ok(box(plain).equals(box(accented)), 'letters stay in place');
});

test('bar labels keep their accents inside the bar', (t) => {
  const calls = [];
  const original = forge.font.drawText;
  t.after(() => { forge.font.drawText = original; });
  forge.font.drawText = (canvas, text, x, y, opts) => { calls.push({ text, y, scale: opts.scale }); return original(canvas, text, x, y, opts); };
  for (let h = 12; h <= 60; h++) {
    calls.length = 0;
    for (const label of ['POCAO', 'Po\u00e7\u00e3o', 'Sa\u00fade', 'For\u00e7a']) forge.ui.bar(260, h, { label });
    assert.equal(calls.length, 4, 'every label is drawn, height ' + h);
    for (const { text, y, scale } of calls) {
      const m = forge.font.measureText(text, scale);
      assert.ok(y - m.above >= 0 && y + m.h + m.below <= h, `${text} is cut off in a bar of height ${h}`);
    }
  }
});

test('CLI reports script errors in a few lines, with the line of the script', () => {
  const dir = tmpdir();
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: 'utf8' });
  const script = (name, text) => { fs.writeFileSync(path.join(dir, name), text); return name; };
  script('base.js', "module.exports = (forge) =>\n  forge.icons.icon('banana', 32);\n");
  const cases = [
    ['theme.js', "module.exports = (forge) => {\n  forge.ui.button(90, 30, { theme: 'neon' });\n};\n", /^ERROR: Unknown UI theme: neon/, 'theme.js:2'],
    ['typo.js', 'module.exports = (forge) => {\n\n  forge.ui.buton(90, 30);\n};\n', /^ERROR: TypeError: forge\.ui\.buton is not a function/, 'typo.js:3'],
    ['async.js', "module.exports = async () => {\n  await null;\n  throw new Error('late');\n};\n", /^ERROR: late/, 'async.js:3'],
    ['syntax.js', 'module.exports = () => {\n  const = 3;\n};\n', /^ERROR: SyntaxError: /, 'syntax.js:2'],
    ['imports.js', "\nrequire('./nothing');\n", /^ERROR: Cannot find module '\.\/nothing'/, 'imports.js:2'],
    ['variant.js', "module.exports = (forge) => {\n  require('./base')(forge);\n};\n", /^ERROR: Unknown icon: banana/, 'base.js:2'],
    ['text.js', "module.exports = () => { throw 'plain text'; };\n", /^ERROR: plain text/, null],
  ];
  for (const [name, text, message, location] of cases) {
    const r = cli('build', script(name, text), '--out', 'out');
    const lines = r.stderr.trim().split('\n');
    assert.equal(r.status, 1, name);
    assert.match(lines[0], message);
    assert.ok(lines.length <= 3 && /--traceback/.test(lines[lines.length - 1]), r.stderr);
    assert.equal(lines.find((l) => l.startsWith('  at ')), location ? '  at ' + location : undefined, r.stderr);
    if (location) assert.match(cli('build', '--traceback', name, '--out', 'out').stderr, /\n\s+at .+:\d+:\d+/, name + ' with --traceback');
  }
});

test('CLI explains wrong arguments and unreadable images', () => {
  const dir = tmpdir();
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: 'utf8' });
  fs.mkdirSync(path.join(dir, 'empty'));
  fs.mkdirSync(path.join(dir, 'broken'));
  fs.writeFileSync(path.join(dir, 'broken', 'potion.png'), 'not an image');
  fs.writeFileSync(path.join(dir, 'ok.js'), "module.exports = (forge, ctx) => { ctx.save('a', forge.createCanvas(4, 4)); };\n");
  for (const [args, status, message] of [
    [['build', 'ok.js', '--out'], 2, /^ERROR: --out needs a value\n$/],
    [['sheet', 'nowhere'], 2, /^ERROR: Folder not found: .*nowhere\n$/],
    [['sheet', 'ok.js'], 2, /^ERROR: Folder not found: .*ok\.js\n$/],
    [['sheet', 'broken', '--columns', 'abc'], 2, /^ERROR: --columns must be a positive integer, got abc\n$/],
    [['sheet', 'broken', '--cell', '0'], 2, /^ERROR: --cell must be a positive integer, got 0\n$/],
    [['sheet', 'empty'], 1, /^ERROR: No PNG files found in /],
    [['sheet', 'broken'], 1, /^ERROR: Cannot read .*potion\.png: /],
  ]) {
    const r = cli(...args);
    assert.equal(r.status, status, args.join(' ') + '\n' + r.stderr);
    assert.match(r.stderr, message);
    assert.ok(!/\n\s+at /.test(r.stderr), r.stderr);
  }
});
