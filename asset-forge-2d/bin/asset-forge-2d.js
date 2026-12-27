#!/usr/bin/env node
// Asset Forge 2D CLI
//   asset-forge-2d build <script.js> [--out <dir>] [-- args...]
//   asset-forge-2d sheet <dir> --out <sheet.png> [--columns N] [--cell N] [--title TEXT]
//   asset-forge-2d lab            (prints the path to lab/index.html)
//   asset-forge-2d presets        (lists generators/presets)
'use strict';
const fs = require('fs');
const path = require('path');
const forge = require('../src/index');

function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { opts.rest = argv.slice(i + 1); break; }
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next != null && !next.startsWith('--')) { opts[key] = next; i++; } else opts[key] = true;
    } else opts._.push(a);
  }
  return opts;
}

function usage() {
  console.log([
    'Asset Forge 2D ' + forge.version,
    '',
    'Usage:',
    '  node bin/asset-forge-2d.js build <script.js> [--out <dir>]   Run an asset script (exports a function or { build })',
    '  node bin/asset-forge-2d.js sheet <dir> --out <sheet.png>     Pack PNGs in <dir> into a labelled contact sheet',
    '  node bin/asset-forge-2d.js lab                               Show the Parameter Lab path',
    '  node bin/asset-forge-2d.js presets                           List generators and presets',
  ].join('\n'));
}

async function build(opts) {
  const script = opts._[1];
  if (!script) { usage(); process.exit(2); }
  const abs = path.resolve(script);
  if (!fs.existsSync(abs)) { console.error('Script not found: ' + abs); process.exit(2); }
  const outDir = path.resolve(opts.out || path.join(path.dirname(abs), 'out'));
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
  const out = path.resolve(opts.out || path.join(dir, 'sheet.png'));
  const r = forge.sheet.sheetFromDir(path.resolve(dir), out, {
    columns: opts.columns ? parseInt(opts.columns, 10) : undefined,
    cell: opts.cell ? parseInt(opts.cell, 10) : undefined,
    title: typeof opts.title === 'string' ? opts.title : undefined,
  });
  console.log('wrote ' + path.relative(process.cwd(), out) + ' (' + r.count + ' images, ' + r.sheet.width + 'x' + r.sheet.height + ')');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cmd = opts._[0];
  if (cmd === 'build') return build(opts);
  if (cmd === 'sheet') return sheet(opts);
  if (cmd === 'lab') { console.log(path.resolve(__dirname, '..', 'lab', 'index.html')); return; }
  if (cmd === 'presets') {
    console.log(JSON.stringify({
      tileable: Object.keys(forge.tileable.PRESETS),
      uiThemes: Object.keys(forge.ui.THEMES),
      icons: Object.keys(forge.icons.ICONS),
      particles: Object.keys(forge.particles.PARTICLES),
      sprites: Object.keys(forge.sprite.TEMPLATES),
      palettes: Object.keys(forge.PALETTES),
    }, null, 2));
    return;
  }
  usage();
  if (cmd && cmd !== 'help' && cmd !== '--help') process.exit(2);
}

main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
