#!/usr/bin/env node
// Asset Forge 2D CLI
//   asset-forge-2d build <script.js> [--out <dir>] [-- args...]
//   asset-forge-2d sheet <dir> --out <sheet.png> [--columns N] [--cell N] [--title TEXT]
//   asset-forge-2d prompt <step> [--character TEXT] [--clothes TEXT] [--equipment TEXT] [--items "a; b"] [--style TEXT] [--robe]
//   asset-forge-2d check-sheet <sheet.png...> [--kind turnaround|diagonal|items] [--count N]
//   asset-forge-2d figure <figure.json> [--out <dir>] [--threads <n>]
//   asset-forge-2d lab            (prints the paths to the lab pages)
//   asset-forge-2d presets        (lists generators/presets)
'use strict';
const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');
const forge = require('../src/index');

const FRAMEWORK = path.resolve(__dirname, '..');
const FLAGS = ['traceback', 'robe', 'smooth']; // options without a value

/** Wrong command line: exits with 2 and needs no traceback. */
class UsageError extends Error {}
/** JSON for people and games: a list of numbers stays in one line. */
const toJSON = (v) => JSON.stringify(v, null, 2).replace(/\[\n\s+(-?[\d.e+-]+(?:,\n\s+-?[\d.e+-]+)*)\n\s+\]/g, (_, list) => '[' + list.replace(/\n\s+/g, ' ') + ']') + '\n';

function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { opts.rest = argv.slice(i + 1); break; }
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (!/^[a-z][a-z-]*$/.test(key)) throw new UsageError('Unknown option: ' + a);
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
  if (e && e.problems) { console.error('ERROR: ' + e.message); process.exit(1); } // a drawing that cannot be used: every line says what to change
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
    '  node bin/asset-forge-2d.js prompt <step> [...]               Text to ask an image generator for a sheet: character, body, equipment, diagonal, items',
    '  node bin/asset-forge-2d.js check-sheet <sheet.png...>        Say whether a sheet can be used, and what to ask for when it cannot',
    '  node bin/asset-forge-2d.js figure <figure.json> [--out <dir>]  Animated sprite sheets of a drawn character and its equipment',
    '  node bin/asset-forge-2d.js effect <name...> [--out <dir>]    Animated effects of skills (sheet, JSON and preview); "all" makes every one',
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
      fs.writeFileSync(file, toJSON(obj));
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

function onlyOptions(opts, keys) {
  const odd = Object.keys(opts).filter((k) => k !== '_' && k !== 'traceback' && !keys.includes(k));
  if (odd.length) throw new UsageError('Unknown option: ' + odd.map((k) => '--' + k).join(', ') + ' (have ' + keys.map((k) => '--' + k).join(', ') + ')');
}

/** The text that asks an image generator for a sheet. Only the character, the equipment and the style change. */
function prompt(opts) {
  const P = forge.figure.prompts, step = opts._[1], steps = Object.keys(P).filter((k) => typeof P[k] === 'function'), needs = { character: 'character', equipment: 'equipment', items: 'items' };
  onlyOptions(opts, ['character', 'clothes', 'equipment', 'items', 'style', 'robe']);
  if (!steps.includes(step)) throw new UsageError('prompt needs a step: ' + steps.join(', '));
  for (const k of ['character', 'clothes', 'items', 'style']) valueOf(opts, k);
  const equipment = step === 'diagonal' ? opts.equipment : valueOf(opts, 'equipment'); // in the diagonal step it only says that the sheet has equipment
  if (needs[step] && !opts[needs[step]]) throw new UsageError('prompt ' + step + ' needs --' + needs[step] + ' "..."');
  if (opts.robe && !['character', 'body', 'equipment'].includes(step)) throw new UsageError('--robe is for prompt character, body and equipment');
  console.log(P[step]({ robe: !!opts.robe, character: opts.character, clothes: opts.clothes, equipment, style: opts.style, items: opts.items && opts.items.split(';').map((t) => t.trim()).filter(Boolean) }));
}

/** Exit with 1 when a sheet cannot be used. The line that starts with -> is the sentence to add to the request. */
function checkSheet(opts) {
  const files = opts._.slice(1), kind = valueOf(opts, 'kind') || 'turnaround', count = countOf(opts, 'count'), kinds = ['turnaround', 'diagonal', 'items'];
  onlyOptions(opts, ['kind', 'count']);
  if (!files.length) throw new UsageError('check-sheet needs at least one PNG');
  if (!kinds.includes(kind)) throw new UsageError('--kind must be one of ' + kinds.join(', ') + ', got ' + kind);
  let bad = 0;
  for (const file of files) {
    const r = forge.figure.check(forge.figureFile.readImage(path.resolve(file)), { kind, count });
    if (!r.ok) bad++;
    console.log(file + ': ' + (r.ok ? 'OK' : 'cannot be used'));
    for (const p of r.problems) console.log('  ' + p.level.toUpperCase() + ' ' + p.text + (p.fix ? '\n    -> ' + p.fix : ''));
  }
  if (bad) process.exitCode = 1;
}

/** Sheets of effects, with their JSON and an animated preview. */
function effect(opts) {
  const E = forge.effects, all = Object.keys(E.EFFECTS), names = opts._.slice(1).flatMap((n) => (n === 'all' ? all : [n])), o = {};
  onlyOptions(opts, ['out', 'size', 'colors', 'angle', 'frames', 'seed', 'smooth']);
  if (opts.smooth) o.smooth = true;
  if (!names.length) throw new UsageError('effect needs a name: ' + all.join(', ') + ' or all');
  for (const n of names) if (!all.includes(n)) throw new UsageError('Unknown effect: ' + n + ' (have ' + all.join(', ') + ')');
  for (const k of ['size', 'frames', 'seed']) if (opts[k] !== undefined) o[k] = countOf(opts, k);
  if (opts.colors !== undefined) o.colors = valueOf(opts, 'colors').includes(',') ? opts.colors.split(',').map((c) => c.trim()) : opts.colors;
  if (opts.angle !== undefined) { o.angle = Number(valueOf(opts, 'angle')); if (!Number.isFinite(o.angle)) throw new UsageError('--angle must be a number of degrees, got ' + opts.angle); const fixed = names.filter((n) => !['impact', 'wave', 'orb'].includes(n)); if (fixed.length) throw new UsageError('--angle is for impact, wave and orb, not for ' + fixed.join(', ')); }
  const outDir = path.resolve(valueOf(opts, 'out') || 'out');
  fs.mkdirSync(outDir, { recursive: true });
  for (const name of new Set(names)) {
    const r = E.sheet(name, o), file = (end) => path.join(outDir, name + end), back = (c) => { const d = new Uint8ClampedArray(c.data.length); for (let i = 0; i < d.length; i += 4) { const on = c.data[i + 3] / 255; [48, 54, 66].forEach((v, e) => { d[i + e] = v + (c.data[i + e] - v) * on; }); d[i + 3] = 255; } return { data: d, ms: r.info.ms }; };
    forge.savePNG(r.image, file('.png'));
    fs.writeFileSync(file('.json'), toJSON(Object.assign({ name, file: name + '.png' }, o.smooth ? { smooth: true } : {}, r.info)));
    fs.writeFileSync(file('_preview.png'), forge.encodeAPNG(r.frames[0].width, r.frames[0].height, r.frames.map(back)));
    console.log(name + ': ' + r.info.frames + ' frames of ' + r.info.cell.join('x') + ', ' + r.info.ms + ' ms each' + (r.info.loop ? ', loop' : ''));
  }
  console.log(new Set(names).size * 3 + ' file(s) -> ' + (path.relative(process.cwd(), outDir) || '.'));
}

/** Sprite sheets of a drawn character, as a JSON file describes them. */
async function figure(opts) {
  const file = opts._[1], threads = opts.threads === undefined ? 0 : countOf(opts, 'threads');
  onlyOptions(opts, ['out', 'threads']);
  if (!file) throw new UsageError('figure needs a JSON file');
  const outDir = path.resolve(valueOf(opts, 'out') || path.join(path.dirname(path.resolve(file)), 'out')), started = Date.now();
  let n = 0;
  await forge.figureFile.buildAll(path.resolve(file), (name, v) => {
    const target = path.join(outDir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (Buffer.isBuffer(v)) fs.writeFileSync(target, v); else if (v.data && v.width) forge.savePNG(v, target); else fs.writeFileSync(target, toJSON(v));
    n++;
  }, (text) => console.log(text), threads);
  console.log(n + ' file(s) -> ' + path.relative(process.cwd(), outDir) + ' (' + ((Date.now() - started) / 1000).toFixed(1) + ' s)');
}

async function main(opts) {
  const cmd = opts._[0];
  if (cmd === 'build') return build(opts);
  if (cmd === 'sheet') return sheet(opts);
  if (cmd === 'prompt') return prompt(opts);
  if (cmd === 'check-sheet') return checkSheet(opts);
  if (cmd === 'figure') return figure(opts);
  if (cmd === 'effect') return effect(opts);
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
      figureAnimations: Object.keys(forge.figure.MOTIONS),
      figureItems: forge.figure.ITEM_KINDS,
      effects: Object.keys(forge.effects.EFFECTS),
      effectColors: Object.keys(forge.figure.RAMPS),
      palettes: Object.keys(forge.PALETTES),
    }, null, 2));
    return;
  }
  usage();
  if (cmd && cmd !== 'help' && cmd !== '--help') process.exit(2);
}

Error.stackTraceLimit = 50; // the line of the asset script may be below many calls of the framework
let options = {};
(async () => { options = parseArgs(process.argv.slice(2)); await main(options); })().catch((e) => fail(e, options));
