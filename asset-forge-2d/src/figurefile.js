// Asset Forge 2D - a character described in a JSON file: which sheets it is made of and which sprite sheets the game needs.
// The command `figure` uses it; in a script, call forge.figure.create and render.
'use strict';
const fs = require('fs');
const path = require('path');
const png = require('./png');
const { Canvas } = require('./canvas');
const font = require('./font');
const figure = require('./generators/figure');

const KEYS = { file: ['height', 'look', 'sway', 'body', 'sets', 'diagonal', 'items', 'motions', 'views', 'render', 'layers', 'preview'], sheet: ['image', 'diagonal', 'cuts', 'views'] };

function known(o, keys, where) {
  const odd = Object.keys(o).filter((k) => !keys.includes(k));
  if (odd.length) throw new Error(where + ': unknown key ' + odd.join(', ') + ' (have ' + keys.join(', ') + ')');
}

/** Load a picture, and say what it is when it is not a PNG: image generators often give another format. */
function readImage(file) {
  if (!fs.existsSync(file)) throw new Error('Picture not found: ' + file);
  const buf = fs.readFileSync(file), kind = buf[0] === 0xff && buf[1] === 0xd8 ? 'JPEG' : buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' ? 'WebP' : null;
  if (kind) throw new Error(file + ' is a ' + kind + ' picture. Convert it to PNG first.');
  try { return png.decodePNG(buf); } catch (e) { throw new Error(file + ': ' + String(e.message).replace(/^decodePNG: /, '')); }
}

/** Read the file and its pictures: { spec for figure.create, render: [jobs], layers: [jobs], preview }. Paths are relative to the file. */
function load(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(file + ': ' + (e.code === 'ENOENT' ? 'file not found' : e.message)); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(file + ': the file must have an object, like { "body": "body.png" }');
  const dir = path.dirname(path.resolve(file)), pictures = new Map(), image = (name, where) => {
    if (typeof name !== 'string') throw new Error(where + ' needs the path of a PNG');
    const p = path.resolve(dir, name);
    if (!pictures.has(p)) pictures.set(p, readImage(p));
    return pictures.get(p);
  };
  known(data, KEYS.file, path.basename(file));
  const sheet = (v, where) => {
    const e = typeof v === 'string' ? { image: v } : v || {};
    known(e, KEYS.sheet, where);
    return Object.assign({}, e, { image: image(e.image, where) }, e.diagonal ? { diagonal: image(e.diagonal, where + '.diagonal') } : {});
  };
  const all = (o, fn) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, fn(v, k)])), spec = { body: sheet(data.body, 'body'), sets: all(data.sets, (v, k) => sheet(v, 'sets.' + k)), items: all(data.items, (v, k) => Object.assign({}, v, { image: image(v && v.image, 'items.' + k) })) };
  if (data.diagonal) spec.diagonal = image(data.diagonal, 'diagonal');
  for (const k of ['height', 'look', 'sway', 'motions', 'views']) if (data[k] !== undefined) spec[k] = data[k];
  const render = data.render === undefined ? (data.layers ? [] : [{}]) : [].concat(data.render), layers = data.layers ? [].concat(data.layers === true ? {} : data.layers) : [], names = render.map((r) => r.name || 'figure').concat(layers.map((l) => l.name || 'layers')), twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new Error(path.basename(file) + ': two entries of render or layers have the name "' + twice + '"');
  return { spec, render, layers, preview: data.preview !== false };
}

/** The movements of a render() one after the other, with their effects, as an animated PNG (Buffer). At most four directions. */
function preview(made, opts) {
  const o = Object.assign({ background: [104, 113, 101], text: '#e8e4d8', repeat: 2 }, opts), m = made.manifest, want = ['s', 'se', 'e', 'n'].filter((d) => m.directions.includes(d)), dirs = want.length ? want : m.directions.slice(0, 4), anims = Object.entries(m.animations);
  const far = (fn) => Math.ceil(Math.max(...anims.map(([, a]) => fn(a)))), L = far((a) => a.anchor[0]), R = far((a) => a.cell[0] - a.anchor[0]), U = far((a) => a.anchor[1]), D = far((a) => a.cell[1] - a.anchor[1]), w = L + R, top = 14, W = w * dirs.length, H = U + D + top, frames = [];
  for (const [name, a] of anims) {
    const list = [];
    for (let i = 0; i < a.frames; i++) {
      const c = new Canvas(W, H, { mode: 'pixel' });
      c.clear(o.background);
      font.drawText(c, name, 4, 3, { color: o.text });
      dirs.forEach((dir, j) => {
        const col = i % a.columns, row = m.directions.indexOf(dir) * a.lines + Math.floor(i / a.columns), X = Math.round(j * w + L - a.anchor[0]), Y = Math.round(top + U - a.anchor[1]);
        for (const file of [a.file, a.effects]) {
          const s = file && made.files[file];
          if (!s) continue;
          for (let y = 0; y < a.cell[1]; y++) for (let x = 0; x < a.cell[0]; x++) { const k = ((row * a.cell[1] + y) * s.width + col * a.cell[0] + x) * 4; if (s.data[k + 3] && X + x >= 0 && Y + y >= 0 && X + x < W && Y + y < H) { const q = ((Y + y) * W + X + x) * 4; c.data[q] = s.data[k]; c.data[q + 1] = s.data[k + 1]; c.data[q + 2] = s.data[k + 2]; } }
        }
      });
      list.push({ data: c.data, ms: a.ms });
    }
    for (let k = 0; k < (a.loop ? o.repeat : 1); k++) frames.push(...list);
    if (!a.loop) frames.push({ data: list[list.length - 1].data, ms: 500 });
  }
  return png.encodeAPNG(W, H, frames);
}

/** Make everything the file asks for. write(name, Buffer or Canvas or object) saves one result; log(text) tells how it goes. */
function build(file, write, log) {
  const job = load(file), char = figure.create(job.spec), say = log || (() => {}), size = (r) => r.manifest.directions.length + ' direction(s), ' + Object.values(r.manifest.animations).reduce((n, a) => n + a.frames, 0) + ' frames in each';
  for (const [name, list] of Object.entries(char.notes)) for (const p of list) say((p.level === 'warning' ? 'WARNING: ' : '') + 'sheet "' + name + '": ' + p.text + (p.fix ? ' ' + p.fix : ''));
  const save = (r, info) => { for (const [name, canvas] of Object.entries(r.files)) write(name, canvas); write(info, r.manifest); for (const w of r.warnings) say('WARNING: ' + w); for (const n of r.notes || []) say(info.replace(/\.json$/, '') + ': ' + n); };
  for (const o of job.render) {
    const name = o.name || 'figure', r = char.render(o);
    save(r, name + '.json');
    if (job.preview) write(name + '_preview.png', preview(r));
    say(name + ': ' + size(r));
  }
  for (const o of job.layers) { const name = o.name || 'layers', r = char.layers(Object.assign({}, o, { name })); save(r, name + '.json'); say(name + ': ' + Object.keys(r.manifest.layers).length + ' pieces, ' + size(r)); }
}

module.exports = { load, build, preview, readImage };
