// Asset Forge 2D - minimal PNG encoder/decoder (RGBA8, non-interlaced) on top of Node's built-in zlib.
// Zero dependencies, identical output on Windows, macOS and Linux.
'use strict';
const zlib = require('zlib');

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function header(width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return chunk('IHDR', ihdr);
}

/** More than 256 colours: a painting, and not pixel art. */
function painted(rgba) {
  const d = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.byteLength >> 2), seen = new Set(); let last = -1;
  for (let i = 0; i < d.length; i++) if (d[i] !== last) { last = d[i]; if (!seen.has(last)) { seen.add(last); if (seen.size > 256) return true; } }
  return false;
}
/** In a painting, each row is stored as its difference from what is near it, when that makes smaller numbers: the file gets smaller, the pixels do not change. */
function filterRows(raw, stride, rows) {
  const out = Buffer.alloc(raw.length), zero = Buffer.alloc(stride), test = [null, Buffer.alloc(stride), Buffer.alloc(stride), null, Buffer.alloc(stride)];
  for (let y = 0; y < rows; y++) {
    const at = y * (stride + 1) + 1, row = raw.subarray(at, at + stride), up = y ? raw.subarray(at - stride - 1, at - 1) : zero, sum = [0, 0, 0, Infinity, 0], size = (v) => (v < 128 ? v : 256 - v);
    for (let i = 0; i < stride; i++) {
      const v = row[i], b = up[i], a = i > 3 ? row[i - 4] : 0, c = i > 3 ? up[i - 4] : 0; if (!(v | a | b | c)) { test[1][i] = test[2][i] = test[4][i] = 0; continue; }
      sum[0] += size(v); sum[1] += size((test[1][i] = (v - a) & 255)); sum[2] += size((test[2][i] = (v - b) & 255)); sum[4] += size((test[4][i] = (v - paeth(a, b, c)) & 255));
    }
    let best = 0; for (const f of [1, 2, 4]) if (sum[f] < sum[best]) best = f;
    out[at - 1] = best; (best ? test[best] : row).copy(out, at);
  }
  return out;
}

/** Compressed rows of a part of the picture: [x0, y0, x1, y1], or all of it. */
function deflateRows(width, height, rgba, box, level) {
  const [x0, y0, x1, y1] = box || [0, 0, width - 1, height - 1], stride = (x1 - x0 + 1) * 4, rows = y1 - y0 + 1;
  const raw = Buffer.alloc((stride + 1) * rows);
  const src = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  for (let y = 0; y < rows; y++) {
    raw[y * (stride + 1)] = 0; // filter: none, the best one for pixel art
    const from = ((y0 + y) * width + x0) * 4;
    src.copy(raw, y * (stride + 1) + 1, from, from + stride);
  }
  return painted(rgba) ? zlib.deflateSync(filterRows(raw, stride, rows), { level: 6 }) : zlib.deflateSync(raw, { level });
}

/** Encode RGBA pixels (Uint8Array/Uint8ClampedArray length w*h*4) to a PNG Buffer. Deterministic. */
function encodePNG(width, height, rgba) {
  if (rgba.length !== width * height * 4) throw new Error('encodePNG: pixel buffer size mismatch');
  return Buffer.concat([SIG, header(width, height), chunk('IDAT', deflateRows(width, height, rgba, null, 9)), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * Encode an animated PNG, which browsers play and other programs show as its first frame.
 * frames: [{ data: RGBA pixels, ms }], all of the same size. Only what changed from one frame to the next is stored.
 */
function encodeAPNG(width, height, frames) {
  if (!frames.length) throw new Error('encodeAPNG: no frames');
  const control = Buffer.alloc(8), parts = [SIG, header(width, height)];
  control.writeUInt32BE(frames.length, 0);
  parts.push(chunk('acTL', control));
  let n = 0, last = null;
  for (const f of frames) {
    if (f.data.length !== width * height * 4) throw new Error('encodeAPNG: pixel buffer size mismatch');
    let box = [0, 0, width - 1, height - 1];
    if (last) {
      const a = new Uint32Array(last.buffer, last.byteOffset, width * height), b = new Uint32Array(f.data.buffer, f.data.byteOffset, width * height);
      box = [width, height, -1, -1];
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (a[y * width + x] !== b[y * width + x]) { if (x < box[0]) box[0] = x; if (x > box[2]) box[2] = x; if (y < box[1]) box[1] = y; if (y > box[3]) box[3] = y; }
      if (box[2] < 0) box = [0, 0, 0, 0];
    }
    const info = Buffer.alloc(26);
    [n++, box[2] - box[0] + 1, box[3] - box[1] + 1, box[0], box[1]].forEach((v, i) => info.writeUInt32BE(v, i * 4));
    info.writeUInt16BE(Math.round(f.ms), 20); info.writeUInt16BE(1000, 22); // the last two bytes: keep the picture, replace the pixels
    parts.push(chunk('fcTL', info));
    const data = deflateRows(width, height, f.data, box, 6);
    if (last) { const seq = Buffer.alloc(4); seq.writeUInt32BE(n++, 0); parts.push(chunk('fdAT', Buffer.concat([seq, data]))); } else parts.push(chunk('IDAT', data));
    last = f.data;
  }
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** Decode a PNG (8/16-bit, gray/RGB/palette/RGBA, non-interlaced) into { width, height, data: Uint8ClampedArray RGBA, colorType }. */
function decodePNG(buf) {
  buf = Buffer.from(buf);
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('decodePNG: not a PNG');
  let off = 8, width = 0, height = 0, depth = 8, colorType = 6, interlace = 0;
  const idat = [];
  let palette = null, trns = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      depth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'PLTE') palette = Buffer.from(data);
    else if (type === 'tRNS') trns = Buffer.from(data);
    else if (type === 'IDAT') idat.push(Buffer.from(data));
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (interlace) throw new Error('decodePNG: interlaced PNG not supported');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels || (colorType === 3 && !palette)) throw new Error('decodePNG: ' + (channels ? 'the palette is missing' : 'unknown colour type ' + colorType));
  const bpp = Math.max(1, (channels * depth) >> 3);
  const stride = Math.ceil((width * channels * depth) / 8);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  if (raw.length < (stride + 1) * height) throw new Error('decodePNG: the picture is not complete');
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error('decodePNG: unknown filter ' + filter + ' in the row ' + y);
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[(y - 1) * stride + x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v += a; else if (filter === 2) v += b; else if (filter === 3) v += (a + b) >> 1; else if (filter === 4) v += paeth(a, b, c);
      out[y * stride + x] = v & 0xff;
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  // without an alpha channel, one colour of the picture can be the transparent one
  const full = (1 << Math.min(depth, 8)) - 1, clear = trns && (colorType === 0 || colorType === 2) && trns.length >= channels * 2 ? Array.from({ length: channels }, (_, i) => trns.readUInt16BE(i * 2)) : null;
  const same = (y, x) => clear.every((v, ch) => { const k = y * stride + (x * channels + ch) * 2; return depth === 16 ? ((out[k] << 8) | out[k + 1]) === v : sample(y, x, ch) === Math.round(((v & full) * 255) / full); });
  const sample = (y, x, ch) => {
    if (depth === 8) return out[y * stride + x * channels + ch];
    if (depth === 16) return out[y * stride + (x * channels + ch) * 2];
    const bitPos = x * channels * depth + ch * depth;
    const byte = out[y * stride + (bitPos >> 3)];
    const shift = 8 - depth - (bitPos & 7);
    const v = (byte >> shift) & ((1 << depth) - 1);
    return colorType === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1));
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (colorType === 6) { data[i] = sample(y, x, 0); data[i + 1] = sample(y, x, 1); data[i + 2] = sample(y, x, 2); data[i + 3] = sample(y, x, 3); }
    else if (colorType === 2) { data[i] = sample(y, x, 0); data[i + 1] = sample(y, x, 1); data[i + 2] = sample(y, x, 2); data[i + 3] = clear && same(y, x) ? 0 : 255; }
    else if (colorType === 0) { const g = sample(y, x, 0); data[i] = data[i + 1] = data[i + 2] = g; data[i + 3] = clear && same(y, x) ? 0 : 255; }
    else if (colorType === 4) { const g = sample(y, x, 0); data[i] = data[i + 1] = data[i + 2] = g; data[i + 3] = sample(y, x, 1); }
    else if (colorType === 3) { const p = sample(y, x, 0); data[i] = palette[p * 3]; data[i + 1] = palette[p * 3 + 1]; data[i + 2] = palette[p * 3 + 2]; data[i + 3] = trns && p < trns.length ? trns[p] : 255; }
  }
  return { width, height, data, colorType, depth };
}

/** Read only the IHDR header (fast metadata check). */
function readPNGHeader(buf) {
  buf = Buffer.from(buf);
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), depth: buf[24], colorType: buf[25] };
}

module.exports = { encodePNG, encodeAPNG, decodePNG, readPNGHeader };
