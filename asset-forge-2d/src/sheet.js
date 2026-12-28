// Asset Forge 2D - contact sheet / showcase composer with labels.
'use strict';
const fs = require('fs');
const path = require('path');
const { Canvas } = require('./canvas');
const png = require('./png');
const font = require('./font');

function loadDirPNGs(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of fs.readdirSync(d).sort()) {
      const p = path.join(d, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) walk(p);
      else if (/\.png$/i.test(name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

/**
 * Build a contact sheet from a list of { name, image }.
 * opts: { columns, cell=160, padding=12, background='#2a2622', labelColor='#f0e6d0', title, scale='auto' }
 * Small images are upscaled by integer nearest-neighbour so pixel art stays crisp.
 */
function contactSheet(items, opts) {
  opts = opts || {};
  const pad = opts.padding == null ? 12 : opts.padding;
  const cell = opts.cell || 160;
  const labelH = 14;
  const cols = opts.columns || Math.max(1, Math.min(items.length, Math.ceil(Math.sqrt(items.length * 1.6))));
  const rows = Math.ceil(items.length / cols);
  const titleH = opts.title ? 30 : 0;
  const W = cols * (cell + pad) + pad;
  const H = titleH + rows * (cell + labelH + pad) + pad;
  const sheet = new Canvas(W, H, { mode: 'smooth' });
  sheet.clear(opts.background || '#2a2622');
  if (opts.title) font.drawText(sheet, opts.title, pad, 10, { scale: 2, color: opts.labelColor || '#f0e6d0' });
  items.forEach((it, i) => {
    const cx = i % cols, cy = Math.floor(i / cols);
    const x0 = pad + cx * (cell + pad);
    const y0 = titleH + pad + cy * (cell + labelH + pad);
    // checker backdrop for transparency
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const k = ((x >> 3) + (y >> 3)) & 1;
      sheet.setPixel(x0 + x, y0 + y, k ? '#3a3530' : '#34302b');
    }
    const img = it.image;
    let s = Math.min(cell / img.width, cell / img.height);
    if (s >= 1) s = Math.floor(s);
    const dw = Math.max(1, Math.round(img.width * s)), dh = Math.max(1, Math.round(img.height * s));
    const ox = x0 + Math.floor((cell - dw) / 2), oy = y0 + Math.floor((cell - dh) / 2);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      const sx = Math.min(img.width - 1, Math.floor((x + 0.5) / s)), sy = Math.min(img.height - 1, Math.floor((y + 0.5) / s));
      const j = (sy * img.width + sx) * 4;
      if (img.data[j + 3] === 0) continue;
      sheet.blendPixel(ox + x, oy + y, [img.data[j], img.data[j + 1], img.data[j + 2], img.data[j + 3]], 1);
    }
    const label = String(it.name || '').slice(0, Math.floor(cell / 6));
    font.drawText(sheet, label, x0 + cell / 2, y0 + cell + 4, { scale: 1, align: 'center', color: opts.labelColor || '#f0e6d0' });
  });
  return sheet;
}

function sheetFromDir(dir, outFile, opts) {
  opts = opts || {};
  const files = loadDirPNGs(dir).filter((f) => path.resolve(f) !== path.resolve(outFile || ''));
  const items = files.map((f) => {
    let img;
    try { img = png.decodePNG(fs.readFileSync(f)); } catch (e) { throw new Error('Cannot read ' + f + ': ' + e.message, { cause: e }); }
    return { name: path.relative(dir, f).replace(/\.png$/i, '').replace(/\\/g, '/'), image: img };
  });
  if (!items.length) throw new Error('No PNG files found in ' + dir);
  const s = contactSheet(items, Object.assign({ title: opts.title }, opts));
  if (outFile) {
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, png.encodePNG(s.width, s.height, s.data));
  }
  return { sheet: s, count: items.length };
}

module.exports = { contactSheet, sheetFromDir, loadDirPNGs };
