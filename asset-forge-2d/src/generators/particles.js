// Asset Forge 2D - particle sprite sheets: soft glow, spark, smoke, slash, ring.
// Frames are laid out left-to-right (one row). Output has alpha, ready for additive/alpha blending in the engine.
'use strict';
const core = require('../core');
const { Canvas } = require('../canvas');
const noise = require('../noise');
const { clamp, mix, createRng, hashSeed, parseColor, lerp, shade } = core;

function sheet(size, frames, mode) {
  return new Canvas(size * frames, size, { mode: mode || 'smooth' });
}

function putRGBA(c, x, y, col, a) {
  if (a <= 0) return;
  const i = (y * c.width + x) * 4;
  c.data[i] = clamp(Math.round(col[0]), 0, 255);
  c.data[i + 1] = clamp(Math.round(col[1]), 0, 255);
  c.data[i + 2] = clamp(Math.round(col[2]), 0, 255);
  c.data[i + 3] = clamp(Math.round(a * 255), 0, 255);
}

/** Soft radial glow. opts: { size=64, frames=1, color='#ffd27a', core='#ffffff', falloff=2.2, mode } */
function glow(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64), F = Math.max(1, opts.frames || 1);
  const c = sheet(S, F, opts.mode);
  const col = parseColor(opts.color || '#ffd27a'), coreCol = parseColor(opts.core || '#ffffff');
  const fall = opts.falloff == null ? 2.2 : opts.falloff;
  for (let f = 0; f < F; f++) {
    const pulse = F > 1 ? 0.8 + 0.2 * Math.sin((f / F) * Math.PI * 2) : 1;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2);
      const a = Math.pow(clamp(1 - d, 0, 1), fall) * pulse;
      const t = clamp(1 - d * 1.6, 0, 1);
      putRGBA(c, f * S + x, y, mix(col, coreCol, t), a);
    }
  }
  return { image: c, frames: F, frameSize: S };
}

/** Four-point star spark that spins/shrinks. opts: { size=32, frames=6, color='#fff2b0', mode } */
function spark(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 32), F = Math.max(1, opts.frames || 6);
  const c = sheet(S, F, opts.mode);
  const col = parseColor(opts.color || '#fff2b0');
  for (let f = 0; f < F; f++) {
    const t = F > 1 ? f / (F - 1) : 0;
    const life = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.85 + 0.15; // grow then fade
    const rot = t * Math.PI * 0.5;
    const len = (S / 2 - 1) * life;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2;
      const rx = dx * Math.cos(rot) + dy * Math.sin(rot), ry = -dx * Math.sin(rot) + dy * Math.cos(rot);
      const ax = Math.abs(rx), ay = Math.abs(ry);
      const d = Math.hypot(dx, dy);
      // star: thin spikes along axes
      const spikeH = ax < len ? Math.pow(1 - ax / len, 0.8) * Math.pow(Math.max(0, 1 - ay / (S * 0.045 * life + 0.5)), 0.8) : 0;
      const spikeV = ay < len ? Math.pow(1 - ay / len, 0.8) * Math.pow(Math.max(0, 1 - ax / (S * 0.045 * life + 0.5)), 0.8) : 0;
      const center = Math.pow(clamp(1 - d / (S * 0.11 * life + 0.5), 0, 1), 1.2);
      // shorter diagonal spikes
      const dg = (Math.abs(rx + ry) / Math.SQRT2), dg2 = Math.abs(rx - ry) / Math.SQRT2;
      const dl = len * 0.55;
      const diag = Math.max(dg < dl ? (1 - dg / dl) * Math.max(0, 1 - dg2 / (S * 0.03 * life + 0.4)) : 0, dg2 < dl ? (1 - dg2 / dl) * Math.max(0, 1 - dg / (S * 0.03 * life + 0.4)) : 0) * 0.8;
      const halo = Math.pow(clamp(1 - d / (S * 0.45), 0, 1), 3) * 0.35;
      const fadeOut = 1 - core.smoothstep(0.55, 1, t) * 0.85;
      const a = clamp(Math.max(spikeH, spikeV, diag, center) + halo * 0.6, 0, 1) * fadeOut;
      putRGBA(c, f * S + x, y, mix(col, [255, 255, 255, 255], center), a);
    }
  }
  return { image: c, frames: F, frameSize: S };
}

/** Smoke puff that expands and dissipates. opts: { size=64, frames=8, color='#b8bcc4', seed=1, mode } */
function smoke(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64), F = Math.max(1, opts.frames || 8);
  const seed = hashSeed(opts.seed == null ? 1 : opts.seed);
  const c = sheet(S, F, opts.mode);
  const col = parseColor(opts.color || '#b8bcc4');
  const rng = createRng(seed + 5);
  const lobes = [];
  for (let i = 0; i < 7; i++) lobes.push({ a: rng() * Math.PI * 2, d: 0.25 + rng() * 0.75, r: 0.45 + rng() * 0.35, ph: rng() * 10 });
  for (let f = 0; f < F; f++) {
    const t = F > 1 ? f / (F - 1) : 0.3;
    const radius = S * (0.15 + 0.27 * t);
    const appear = t < 0.12 ? t / 0.12 : 1;
    const alpha = appear * (1 - core.smoothstep(0.5, 1, t));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x + 0.5 - S / 2) / radius, dy = (y + 0.5 - S / 2 + t * S * 0.1) / radius;
      // union of soft lobes, drifting apart as the puff expands
      let field = 0, lightAcc = 0;
      for (const L of lobes) {
        const spread = 0.35 + 0.45 * t;
        const lx = Math.cos(L.a) * L.d * spread, ly = Math.sin(L.a) * L.d * spread - t * 0.15;
        const dd = Math.hypot(dx - lx, dy - ly) / L.r;
        const v = clamp(1 - dd, 0, 1);
        field = Math.max(field, v);
        lightAcc = Math.max(lightAcc, v * clamp(0.5 - (dy - ly) * 0.8, 0, 1));
      }
      const n = noise.fbm(x / S * 5, y / S * 5 - t * 1.2, seed, { octaves: 4 });
      const n2 = noise.fbm(x / S * 11, y / S * 11 - t * 2, seed + 7, { octaves: 3 });
      let a = core.smoothstep(0.08, 0.55, field + (n - 0.5) * 0.45);
      a *= 0.75 + 0.25 * n2;
      const light = clamp(lightAcc * 0.9 + n2 * 0.2, 0, 1);
      putRGBA(c, f * S + x, y, mix(shade(col, -0.25), mix(col, [255, 255, 255, 255], 0.35), light), a * alpha * 0.92);
    }
  }
  return { image: c, frames: F, frameSize: S };
}

/** Crescent slash arc that sweeps and fades. opts: { size=96, frames=6, color='#dff4ff', core='#ffffff', mode } */
function slash(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 96), F = Math.max(1, opts.frames || 6);
  const c = sheet(S, F, opts.mode);
  const col = parseColor(opts.color || '#dff4ff'), coreCol = parseColor(opts.core || '#ffffff');
  for (let f = 0; f < F; f++) {
    const t = F > 1 ? f / (F - 1) : 0.5;
    const sweep = lerp(-2.4, 0.9, core.smoothstep(0, 0.7, t)); // leading angle
    const tail = 2.2 * (1 - t * 0.3);
    const R = S * 0.36;
    const fade = 1 - core.smoothstep(0.6, 1, t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2;
      const d = Math.hypot(dx, dy);
      let ang = Math.atan2(dy, dx);
      let behind = sweep - ang; // how far behind the leading edge
      behind = core.mod(behind + Math.PI, Math.PI * 2) - Math.PI;
      if (behind < 0 || behind > tail) continue;
      const u = behind / tail; // 0 at head, 1 at tail
      const thick = S * 0.075 * Math.pow(1 - u, 0.7) * (0.4 + 0.6 * Math.sin(Math.min(1, t * 3) * Math.PI / 2));
      const rd = Math.abs(d - R);
      let a = clamp(1 - rd / Math.max(0.5, thick), 0, 1);
      a = Math.pow(a, 1.3) * (1 - u * 0.7) * fade;
      const head = clamp(1 - Math.hypot(behind * R, rd) / (S * 0.08), 0, 1);
      a = clamp(a + head * 0.6 * fade, 0, 1);
      putRGBA(c, f * S + x, y, mix(col, coreCol, clamp(a * 1.2 - 0.2, 0, 1)), a);
    }
  }
  return { image: c, frames: F, frameSize: S };
}

/** Expanding shockwave ring. opts: { size=64, frames=6, color='#ffffff', mode } */
function ring(opts) {
  opts = opts || {};
  const S = Math.round(opts.size || 64), F = Math.max(1, opts.frames || 6);
  const c = sheet(S, F, opts.mode);
  const col = parseColor(opts.color || '#ffffff');
  for (let f = 0; f < F; f++) {
    const t = F > 1 ? f / (F - 1) : 0.5;
    const R = S * (0.08 + 0.38 * t);
    const thick = S * (0.07 - 0.045 * t) + 0.6;
    const fade = 1 - core.smoothstep(0.5, 1, t) * 0.9;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2);
      const rd = Math.abs(d - R);
      let a = clamp(1 - rd / thick, 0, 1);
      a = Math.pow(a, 1.4) * fade;
      const inner = d < R ? Math.pow(clamp(1 - (R - d) / (R + 1), 0, 1), 3) * 0.25 * fade * (1 - t) : 0;
      putRGBA(c, f * S + x, y, col, clamp(a + inner, 0, 1));
    }
  }
  return { image: c, frames: F, frameSize: S };
}

const PARTICLES = { glow, spark, smoke, slash, ring };
function particle(name, opts) {
  if (!PARTICLES[name]) throw new Error('Unknown particle: ' + name + ' (have ' + Object.keys(PARTICLES).join(', ') + ')');
  return PARTICLES[name](opts);
}

module.exports = { glow, spark, smoke, slash, ring, particle, PARTICLES };
