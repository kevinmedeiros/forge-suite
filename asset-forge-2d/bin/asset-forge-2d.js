#!/usr/bin/env node
// Asset Forge 2D CLI
//   asset-forge-2d build <script.js> [--out <dir>] [-- args...]
//   asset-forge-2d sheet <dir> --out <sheet.png> [--columns N] [--cell N] [--title TEXT]
//   asset-forge-2d lab            (prints the paths to the lab pages)
//   asset-forge-2d presets        (lists generators/presets)
'use strict';
const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');
const forge = require('../src/index');

const FRAMEWORK = path.resolve(__dirname, '..');
const FLAGS = ['traceback']; // options without a value

/** Wrong command line: exits with 2 and needs no traceback. */
class UsageError extends Error {}

function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { opts.rest = argv.slice(i + 1); break; }
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = FLAGS.includes(key) ? null : argv[i + 1];
      if (next != null && !next.startsWith('--')) { opts[key] = next; i++; } else opts[key] = true;
    } else opts._.push(a);
  }
  return opts;
}

function valueOf(opts, key) {
  if (opts[key] === true) throw new UsageError('--' + key + ' needs a value');
  return opts[key];
}

function countOf(opts, key) {
  const value = valueOf(opts, key);
  if (value !== undefined && !(Number.isInteger(Number(value)) && Number(value) > 0)) throw new UsageError('--' + key + ' must be a positive integer, got ' + value);
  return value === undefined ? undefined : Number(value);
}

const shortPath = (file) => { const rel = path.relative(process.cwd(), file); return rel.startsWith('..') ? file : rel; };

/** 'file:line' of the asset script (or of a module it loads) where the error happened, or null. */
function errorLocation(e) {
  for (const line of String(e.stack).split('\n')) {
    // "    at fn (/a/b.js:1:2)" or "    at /a/b.js:1:2"; a syntax error starts with "/a/b.js:1"
    let place = line;
    if (/^\s+at /.test(line)) {
      place = line.trim().slice(3).replace(/^async /, '');
      if (place.endsWith(')')) place = place.slice(place.indexOf(' (') + 2, -1);
      place = place.replace(/:\d+$/, '');
    }
    const m = /^(.+):(\d+)$/.exec(place);
    if (!m) continue;
    const file = m[1].startsWith('file:') ? fileURLToPath(m[1]) : m[1];
    const inFramework = ['src', 'bin'].some((dir) => file.startsWith(path.join(FRAMEWORK, dir) + path.sep));
    if (path.isAbsolute(file) && !inFramework && !file.split(path.sep).includes('node_modules')) return shortPath(file) + ':' + m[2];
  }
  return null;
}

function fail(e, opts) {
  if (opts.traceback) { console.error(e); process.exit(1); }
  if (e instanceof UsageError) { console.error('ERROR: ' + e.message); process.exit(2); }
  const isError = e instanceof Error;
  const text = isError ? (e.name === 'Error' ? '' : e.name + ': ') + String(e.message).split('\n')[0] : String(e);
  const location = isError ? errorLocation(e) : null;
  console.error('ERROR: ' + text + (location ? '\n  at ' + location : '') + '\nAdd --traceback to see the full error.');
  process.exit(1);
}

function usage() {
  console.log([
    'Asset Forge 2D ' + forge.version,
    '',
    'Usage:',
    '  node bin/asset-forge-2d.js build <script.js> [--out <dir>]   Run an asset script (exports a function or { build })',
    '  node bin/asset-forge-2d.js sheet <dir> --out <sheet.png>     Pack PNGs in <dir> into a labelled contact sheet',
    '  node bin/asset-forge-2d.js lab                               Show the paths of the lab pages (textures/UI and characters)',
    '  node bin/asset-forge-2d.js presets                           List generators and presets',
    '',
    'Add --traceback to see the full error when a command fails.',
  ].join('\n'));
}

async function build(opts) {
  const script = opts._[1];
  if (!script) { usage(); process.exit(2); }
  const abs = path.resolve(script);
  if (!fs.existsSync(abs)) { console.error('Script not found: ' + abs); process.exit(2); }
  const outDir = path.resolve(valueOf(opts, 'out') || path.join(path.dirname(abs), 'out'));
  fs.mkdirSync(outDir, { recursive: true });
  const written = [];
  const ctx = {
    outDir,
    scriptDir: path.dirname(abs),
    args: opts.rest || [],
    /** Save a canvas as PNG inside outDir (name may include subfolders). Returns the path. */
    save(name, canvas) {
      const file = path.join(outDir, name.endsWith('.png') ? name : name + '.png');
      forge.savePNG(canvas, file);
      written.push(file);
      return file;
    },
    /** Save JSON (e.g. sprite-sheet frame metadata or parameter presets). */
    saveJSON(name, obj) {
      const file = path.join(outDir, name.endsWith('.json') ? name : name + '.json');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
      written.push(file);
      return file;
    },
    log: (...a) => console.log(...a),
  };
  const mod = require(abs);
  const fn = typeof mod === 'function' ? mod : mod && typeof mod.build === 'function' ? mod.build : null;
  if (!fn) { console.error('Asset script must export a function (forge, ctx) => {...} or { build }.'); process.exit(2); }
  const result = await fn(forge, ctx);
  // allow returning { 'name.png': canvas }
  if (result && typeof result === 'object') {
    for (const [name, canvas] of Object.entries(result)) if (canvas && canvas.data) ctx.save(name, canvas);
  }
  for (const f of written) console.log('wrote ' + path.relative(process.cwd(), f));
  console.log(written.length + ' file(s) -> ' + path.relative(process.cwd(), outDir));
}

function sheet(opts) {
  const dir = opts._[1];
  if (!dir) { usage(); process.exit(2); }
  const out = path.resolve(valueOf(opts, 'out') || path.join(dir, 'sheet.png'));
  const layout = { columns: countOf(opts, 'columns'), cell: countOf(opts, 'cell'), title: valueOf(opts, 'title') };
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new UsageError('Folder not found: ' + path.resolve(dir));
  const r = forge.sheet.sheetFromDir(path.resolve(dir), out, layout);
  console.log('wrote ' + path.relative(process.cwd(), out) + ' (' + r.count + ' images, ' + r.sheet.width + 'x' + r.sheet.height + ')');
}

async function main(opts) {
  const cmd = opts._[0];
  if (cmd === 'build') return build(opts);
  if (cmd === 'sheet') return sheet(opts);
  if (cmd === 'lab') { for (const page of ['index.html', 'character.html']) console.log(path.join(FRAMEWORK, 'lab', page)); return; }
  if (cmd === 'presets') {
    console.log(JSON.stringify({
      tileable: Object.keys(forge.tileable.PRESETS),
      uiThemes: Object.keys(forge.ui.THEMES),
      icons: Object.keys(forge.icons.ICONS),
      particles: Object.keys(forge.particles.PARTICLES),
      sprites: Object.keys(forge.sprite.TEMPLATES),
      characterItems: Object.fromEntries(forge.character.SLOTS.map((slot) => [slot, Object.keys(forge.character.ITEMS).filter((k) => forge.character.ITEMS[k].slot === slot)])),
      characterBodies: Object.keys(forge.character.BODIES),
      characterAnimations: Object.keys(forge.character.ANIMATIONS),
      palettes: Object.keys(forge.PALETTES),
    }, null, 2));
    return;
  }
  usage();
  if (cmd && cmd !== 'help' && cmd !== '--help') process.exit(2);
}

Error.stackTraceLimit = 50; // the line of the asset script may be below many calls of the framework
const options = parseArgs(process.argv.slice(2));
main(options).catch((e) => fail(e, options));
