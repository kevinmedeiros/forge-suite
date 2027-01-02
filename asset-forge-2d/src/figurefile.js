// Asset Forge 2D - a character described in a JSON file: which sheets it is made of and which sprite sheets the game needs.
// The command `figure` uses it; in a script, call forge.figure.create and render.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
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
  for (const k of ['render', 'layers']) for (const e of data[k] === undefined || typeof data[k] === 'boolean' ? [] : [].concat(data[k])) if (!e || typeof e !== 'object') throw new Error(path.basename(file) + ': ' + k + ' needs an object, like { "name": "hero" }, or a list of them');
  if (Array.isArray(data.render) && !data.render.length && !data.layers) throw new Error(path.basename(file) + ': render is empty, so there is nothing to make');
  const render = data.render === undefined || data.render === true ? (data.layers ? [] : [{}]) : [].concat(data.render), layers = data.layers ? [].concat(data.layers === true ? {} : data.layers) : [], names = render.map((r) => r.name || 'figure').concat(layers.map((l) => l.name || 'layers')), twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new Error(path.basename(file) + ': two entries of render or layers have the name "' + twice + '"');
  return { spec, render, layers, preview: data.preview !== false };
}

/** The movements of a render() one after the other, with their effects, as an animated PNG (Buffer). At most four directions. */
function preview(made, opts) {
  const o = Object.assign({ background: [104, 113, 101], text: '#e8e4d8', repeat: 2 }, opts), m = made.manifest, want = ['s', 'se', 'e', 'n'].filter((d) => m.directions.includes(d)), dirs = want.length ? want : m.directions.slice(0, 4), anims = Object.entries(m.animations);
  const turns = m.directions.length, box = [0, 0, 0, 0]; // everything that is drawn, from the anchor
  for (const [, a] of anims) for (const e of [a, a.effects]) if (e && e.file) for (const d of dirs) for (let i = 0; i < a.frames; i++) { const r = figure.locate(e, a.frames, m.directions.indexOf(d), turns, i); if (r) { box[0] = Math.min(box[0], r.left); box[1] = Math.min(box[1], r.top); box[2] = Math.max(box[2], r.left + r.w); box[3] = Math.max(box[3], r.top + r.h); } }
  const w = Math.ceil(box[2]) - Math.floor(box[0]), top = 14, W = w * dirs.length, H = Math.ceil(box[3]) - Math.floor(box[1]) + top, frames = [];
  for (const [name, a] of anims) {
    const list = [];
    for (let i = 0; i < a.frames; i++) {
      const c = new Canvas(W, H, { mode: 'pixel' });
      c.clear(o.background);
      font.drawText(c, name, 4, 3, { color: o.text });
      dirs.forEach((dir, j) => {
        for (const e of [a, a.effects]) {
          const r = e && e.file && figure.locate(e, a.frames, m.directions.indexOf(dir), turns, i);
          if (!r) continue;
          const s = made.files[r.file], X = Math.round(j * w - box[0] + r.left), Y = Math.round(top - box[1] + r.top);
          for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const k = ((r.y + y) * s.width + r.x + x) * 4; if (s.data[k + 3] && X + x >= 0 && Y + y >= 0 && X + x < W && Y + y < H) { const q = ((Y + y) * W + X + x) * 4, v = s.data[k + 3] / 255; for (let n = 0; n < 3; n++) c.data[q + n] += (s.data[k + n] - c.data[q + n]) * v; } }
        }
      });
      list.push({ data: c.data, ms: a.ms });
    }
    for (let k = 0; k < (a.loop ? o.repeat : 1); k++) frames.push(...list);
    if (!a.loop) frames.push({ data: list[list.length - 1].data, ms: 500 });
  }
  return png.encodeAPNG(W, H, frames);
}

const encode = (im) => png.encodePNG(im.width, im.height, im.data);

/** Put the movements of one entry of the file together again: { files, manifest, warnings, notes }, as if they had been made in one call. */
function join(parts) {
  const all = Object.assign({}, parts[0], { files: {}, warnings: [...new Set(parts.flatMap((r) => r.warnings))] }), m = all.manifest;
  for (const r of parts) for (const [name, im] of Object.entries(r.files)) { if (all.files[name]) throw new Error('Two movements give a picture with the name ' + name + ': change the name of one of them'); all.files[name] = im; }
  for (const r of parts.slice(1)) { Object.assign(m.animations, r.manifest.animations); for (const [id, l] of Object.entries(m.layers || {})) Object.assign(l.animations, r.manifest.layers[id].animations); }
  return all;
}

/** The entries of a file, in the order in which they are written: { kind: 'render' or 'layers', name, options }. */
const entries = (job) => job.render.map((o) => ({ kind: 'render', name: o.name || 'figure', options: o })).concat(job.layers.map((o) => { const name = o.name || 'layers'; return { kind: 'layers', name, options: Object.assign({}, o, { name }) }; }));

function writer(job, save, say) {
  const files = new Set(), write = (name, what) => { if (files.has(name)) throw new Error('Two entries of render or layers give a file with the name ' + name + ': change the "name" of one of them'); files.add(name); save(name, what); };
  const size = (r) => r.manifest.directions.length + ' direction(s), ' + Object.values(r.manifest.animations).reduce((n, a) => n + a.frames, 0) + ' frames in each', once = new Set();
  return (e, r) => {
    let pixels = 0;
    for (const [name, im] of Object.entries(r.files)) { write(name, im.png ? Buffer.from(im.png) : im); if (!/_icon\.png$/.test(name)) pixels += im.width * im.height; }
    write(e.name + '.json', r.manifest);
    for (const w of r.warnings) if (!once.has(w)) { once.add(w); say('WARNING: ' + w); }
    for (const n of r.notes || []) say(e.name + ': ' + n);
    if (e.kind === 'render' && job.preview) write(e.name + '_preview.png', preview(r));
    say(e.name + ': ' + (e.kind === 'layers' ? Object.keys(r.manifest.layers).length + ' pieces, ' : '') + size(r) + ', ' + Math.max(1, Math.round((pixels * 4) / 1048576)) + ' MB in the memory of the game when everything is loaded');
  };
}
const tell = (char, say) => { for (const [name, list] of Object.entries(char.notes)) for (const p of list) say((p.level === 'warning' ? 'WARNING: ' : '') + (p.item ? 'item "' + p.item : p.motion ? 'animation "' + p.motion : 'sheet "' + name) + '": ' + p.text + (p.fix ? ' ' + p.fix : '')); };

/** Make everything the file asks for. write(name, Buffer or Canvas or object) saves one result; log(text) tells how it goes. */
function build(file, write, log) {
  const job = load(file), char = figure.create(job.spec), say = log || (() => {}), save = writer(job, write, say);
  tell(char, say);
  for (const e of entries(job)) save(e, char[e.kind](e.options));
}

/** The same, with the movements shared among threads: the result has the same bytes. threads: how many; without it, as many as the machine has room for. */
async function buildAll(file, write, log, threads) {
  const job = load(file), say = log || (() => {}), list = entries(job), H = job.spec.height || (job.spec.look === 'pixel' ? 128 : 256);
  const about = list.reduce((n, { options: o, kind }) => n + (o.animations || { length: 14 }).length * (Array.isArray(o.directions) ? o.directions.length : o.directions || 8) * ((o.fps || 20) / 20) * (H / 128) ** 2 * (kind === 'layers' ? 3 : 1), 0);
  const cores = os.availableParallelism ? os.availableParallelism() : os.cpus().length, room = Math.max(1, Math.floor(os.freemem() / 7e8)), many = threads || (about < 24 ? 1 : Math.min(cores, room, 8));
  const most = list.reduce((n, { options: o }) => n + (Array.isArray(o.animations) ? o.animations.length : Object.keys(figure.MOTIONS).length), 0), hands = Math.min(many, most); // no thread without work
  if (hands < 2) return build(file, write, log);
  const { Worker } = require('worker_threads'), crew = Array.from({ length: hands }, () => new Worker(path.join(__dirname, 'figurework.js'), { workerData: { file: path.resolve(file) } }));
  try {
    const char = figure.create(job.spec), save = writer(job, write, say); // the threads read the file at the same time
    tell(char, say);
    const tasks = list.flatMap((e, n) => char.movements(e.options, e.kind === 'layers').map((name, i) => ({ n, i, kind: e.kind, options: Object.assign({}, e.options, { animations: [name] }, e.kind === 'layers' && i ? { icons: 0 } : {}) }))), done = list.map(() => []), left = list.map((_, n) => tasks.filter((t) => t.n === n).length);
    let next = 0, saved = 0;
    await new Promise((resolve, reject) => {
      const give = (w) => { if (next < tasks.length) { const id = next++; w.postMessage({ id, kind: tasks[id].kind, options: tasks[id].options }); } };
      for (const w of crew) {
        w.on('error', reject); w.on('exit', (code) => reject(new Error('A thread stopped with the code ' + code + ': try --threads 1')));
        w.on('message', ({ id, result, error }) => {
          if (error) return reject(new Error(error));
          const t = tasks[id]; done[t.n][t.i] = Object.assign(result, { files: Object.fromEntries(result.files.map((f) => [f.name, f])) }); left[t.n]--;
          try { while (saved < list.length && !left[saved]) { save(list[saved], join(done[saved])); done[saved++] = null; } } catch (e) { return reject(e); }
          if (saved === list.length) resolve(); else give(w);
        });
        give(w);
      }
    });
  } finally { for (const w of crew) { w.removeAllListeners(); w.on('error', () => {}); w.terminate(); } }
}

module.exports = { load, build, buildAll, preview, readImage, encode };
