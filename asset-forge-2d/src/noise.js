// Asset Forge 2D - procedural noise and texture generators.
// All noises support a "period" so textures tile seamlessly: noise(x + periodX) == noise(x).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'), require('./canvas'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.noise = factory(root.AF2D.core, root.AF2D.canvas); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core, canvasMod) {
  'use strict';
  const { hash2, clamp, lerp, smoothstep, mod, parseColor, mix, Ramp, createRng, PALETTES, shade } = core;
  const { Canvas } = canvasMod;

  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

  function wrapLattice(i, p) { return p ? mod(i, p) : i; }

  /** Value noise in [0,1]. period: integer lattice period (or [px, py]) for tiling; 0 = no wrap. */
  function valueNoise(x, y, seed, period) {
    const px = Array.isArray(period) ? period[0] : period || 0;
    const py = Array.isArray(period) ? period[1] : period || 0;
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = fade(xf), v = fade(yf);
    const x0 = wrapLattice(xi, px), x1 = wrapLattice(xi + 1, px);
    const y0 = wrapLattice(yi, py), y1 = wrapLattice(yi + 1, py);
    const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  const GRAD = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  /** Perlin gradient noise, returned in [0,1]. */
  function perlin(x, y, seed, period) {
    const px = Array.isArray(period) ? period[0] : period || 0;
    const py = Array.isArray(period) ? period[1] : period || 0;
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = fade(xf), v = fade(yf);
    const g = (ix, iy, dx, dy) => {
      const h = Math.floor(hash2(wrapLattice(ix, px), wrapLattice(iy, py), seed) * 8) & 7;
      return GRAD[h][0] * dx + GRAD[h][1] * dy;
    };
    const n00 = g(xi, yi, xf, yf), n10 = g(xi + 1, yi, xf - 1, yf);
    const n01 = g(xi, yi + 1, xf, yf - 1), n11 = g(xi + 1, yi + 1, xf - 1, yf - 1);
    const n = lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
    return clamp(n * 0.7071 * 0.5 + 0.5, 0, 1);
  }

  /** Worley / cellular noise. Returns { f1, f2, id } with distances in cell units. */
  function worley(x, y, seed, period, jitter) {
    const px = Array.isArray(period) ? period[0] : period || 0;
    const py = Array.isArray(period) ? period[1] : period || 0;
    jitter = jitter == null ? 1 : jitter;
    const xi = Math.floor(x), yi = Math.floor(y);
    let f1 = Infinity, f2 = Infinity, id = 0, cx = 0, cy = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx0 = xi + ox, cy0 = yi + oy;
      const wx = wrapLattice(cx0, px), wy = wrapLattice(cy0, py);
      const fx = cx0 + 0.5 + (hash2(wx, wy, seed) - 0.5) * jitter;
      const fy = cy0 + 0.5 + (hash2(wx, wy, (seed | 0) + 1013) - 0.5) * jitter;
      const d = Math.hypot(fx - x, fy - y);
      if (d < f1) { f2 = f1; f1 = d; id = hash2(wx, wy, (seed | 0) + 77); cx = fx; cy = fy; }
      else if (d < f2) f2 = d;
    }
    return { f1, f2, id, cx, cy };
  }

  /** Fractal Brownian motion. opts: { octaves=4, lacunarity=2, gain=0.5, type='perlin'|'value', period=0 } */
  function fbm(x, y, seed, opts) {
    opts = opts || {};
    const oct = opts.octaves || 4, lac = opts.lacunarity || 2, gain = opts.gain == null ? 0.5 : opts.gain;
    const fn = opts.type === 'value' ? valueNoise : perlin;
    const p = opts.period || 0;
    const px = Array.isArray(p) ? p[0] : p, py = Array.isArray(p) ? p[1] : p;
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let o = 0; o < oct; o++) {
      const per = p ? [Math.max(1, Math.round(px * freq)), Math.max(1, Math.round(py * freq))] : 0;
      sum += amp * fn(x * freq, y * freq, (seed | 0) + o * 131, per);
      norm += amp; amp *= gain; freq *= lac;
    }
    return sum / norm;
  }

  /** Ridged fbm (sharp lines), [0,1]. */
  function ridged(x, y, seed, opts) {
    const n = fbm(x, y, seed, opts);
    return 1 - Math.abs(n * 2 - 1);
  }

  // ------------------------------------------------------------------------------------------
  // Texture generators. Every generator returns a Canvas and is tileable when opts.tileable !== false.
  // Common opts: seed, resolution (output size), noise_density, ramp_intensity, colors/ramp, mode.
  // ------------------------------------------------------------------------------------------

  function resolveRamp(opts, fallback) {
    const colors = opts.colors || opts.ramp || fallback;
    return new Ramp(colors, { intensity: opts.ramp_intensity == null ? 1 : opts.ramp_intensity, steps: opts.ramp_steps || 0 });
  }

  function newCanvas(w, h, opts) {
    const c = new Canvas(w, h, { mode: opts.mode || 'smooth', seed: opts.seed });
    c.wrap = opts.tileable !== false;
    return c;
  }

  function put(c, x, y, col) {
    const i = (y * c.width + x) * 4;
    c.data[i] = clamp(Math.round(col[0]), 0, 255); c.data[i + 1] = clamp(Math.round(col[1]), 0, 255);
    c.data[i + 2] = clamp(Math.round(col[2]), 0, 255); c.data[i + 3] = col.length > 3 ? clamp(Math.round(col[3]), 0, 255) : 255;
  }

  /**
   * Wood planks.
   * opts: { seed=1, resolution=128 | [w,h], plank_count=4, grain=0.6 (grain strength), scratches=0.35,
   *         bevel=0.6, direction='horizontal'|'vertical', segments=2 (boards per plank row), gap=1 (px),
   *         noise_density=1, ramp_intensity=1, colors, mode, knots=0.3, variation=0.12 }
   */
  function woodPlanks(opts) {
    opts = opts || {};
    const seed = core.hashSeed(opts.seed == null ? 1 : opts.seed);
    const [W, H] = sizeOf(opts.resolution, 128);
    const vertical = opts.direction === 'vertical';
    const PW = vertical ? H : W, PH = vertical ? W : H; // work in plank space (planks run along PW)
    const plankCount = Math.max(1, Math.round(opts.plank_count == null ? 4 : opts.plank_count));
    const grain = opts.grain == null ? 0.6 : opts.grain;
    const scratches = opts.scratches == null ? 0.35 : opts.scratches;
    const bevel = opts.bevel == null ? 0.6 : opts.bevel;
    const segments = Math.max(1, Math.round(opts.segments == null ? 2 : opts.segments));
    const gap = opts.gap == null ? Math.max(1, Math.round(Math.min(W, H) / 128)) : opts.gap;
    const density = opts.noise_density == null ? 1 : opts.noise_density;
    const knots = opts.knots == null ? 0.3 : opts.knots;
    const variation = opts.variation == null ? 0.12 : opts.variation;
    const ramp = resolveRamp(opts, PALETTES.wood);
    const c = newCanvas(W, H, opts);
    const plankH = PH / plankCount;
    const segW = PW / segments;
    const detail = Math.min(W, H) / 64; // feature scale relative to resolution

    for (let yy = 0; yy < PH; yy++) for (let xx = 0; xx < PW; xx++) {
      const row = Math.min(plankCount - 1, Math.floor(yy / plankH));
      const ly = yy - row * plankH; // 0..plankH
      const rowShift = Math.floor(hash2(row, 7, seed) * segments * segW); // stagger board joints
      const sx = mod(xx + rowShift, PW);
      const seg = Math.min(segments - 1, Math.floor(sx / segW));
      const lx = sx - seg * segW;
      const boardId = row * 31 + seg;
      const tone = (hash2(boardId, 3, seed) - 0.5) * 2 * variation;

      // grain: stretched along the plank, warped by low-frequency noise; periodic in both axes
      const warp = fbm(xx / PW * 3, yy / PH * 3, seed + 11, { period: [3, 3], octaves: 3 }) - 0.5;
      const g1 = fbm((xx / PW) * 2 * density + warp * 0.6, (yy / plankH) * 2.2 * density + row * 5.3, seed + 23, { period: [Math.max(1, Math.round(2 * density)), Math.max(1, Math.round(2.2 * density * plankCount))], octaves: 3 });
      const rings = Math.sin((ly / plankH) * Math.PI * 2 * (1.5 + hash2(boardId, 9, seed) * 2) + warp * 9 + g1 * 4);
      const fine = valueNoise(xx / PW * 48 * density, yy / PH * 6 * density + row * 3, seed + 41, [Math.round(48 * density), Math.round(6 * density)]);
      let t = 0.55 + tone + (g1 - 0.5) * 0.55 * grain + rings * 0.09 * grain + (fine - 0.5) * 0.12 * grain;

      // knots: occasional dark ellipses with rings around them
      if (knots > 0) {
        const kh = hash2(boardId, 17, seed);
        if (kh < knots) {
          const kx = (0.2 + 0.6 * hash2(boardId, 19, seed)) * segW;
          const ky = (0.3 + 0.4 * hash2(boardId, 21, seed)) * plankH;
          const kr = Math.max(1.5, plankH * 0.16) * detail / Math.max(1, detail) ;
          const d = Math.hypot((lx - kx) * 0.55, ly - ky) / kr;
          if (d < 2.2) t -= (1 - smoothstep(0.2, 2.2, d)) * 0.35 + Math.sin(d * 7) * 0.05 * (1 - d / 2.2);
        }
      }

      // scratches: thin streaks along the grain
      if (scratches > 0) {
        const s = ridged(xx / PW * 6 * density, yy / PH * 30 * density, seed + 59, { period: [Math.round(6 * density), Math.round(30 * density)], octaves: 2 });
        const line = smoothstep(0.9, 0.99, s);
        t += line * 0.22 * scratches * (hash2(Math.floor(yy / 2), 5, seed) > 0.4 ? 1 : -0.6);
      }

      // gaps and bevel between planks (rows) and board joints (segments)
      const distRowEdge = Math.min(ly, plankH - ly);
      const distSegEdge = segments > 1 ? Math.min(lx, segW - lx) : Infinity;
      const bevelW = Math.max(1, plankH * 0.18);
      if (distRowEdge < gap / 2 + 0.0001 || distSegEdge < gap / 2) {
        t = 0.04;
      } else {
        if (bevel > 0) {
          const topLight = ly < plankH / 2 ? 1 : -1; // light from top
          const edge = 1 - smoothstep(gap / 2, gap / 2 + bevelW, distRowEdge);
          t += edge * 0.28 * bevel * topLight;
          const segEdge = 1 - smoothstep(gap / 2, gap / 2 + bevelW * 0.6, distSegEdge);
          t -= segEdge * 0.18 * bevel;
          // subtle inner shading at the bottom of each plank
          t -= smoothstep(plankH * 0.6, plankH, ly) * 0.08 * bevel;
        }
      }
      const col = ramp.sample(t);
      if (vertical) put(c, yy, xx, col); else put(c, xx, yy, col);
    }
    return finish(c, opts);
  }

  /**
   * Stone / brick tiles (tileable).
   * opts: { seed, resolution=128, style='dungeon'|'brick'|'cobble', rows=4, cols=4, noise_density=1,
   *         ramp_intensity=1, colors, mortar=0.08, bevel=0.6, cracks=0.3, mode }
   */
  function stoneTiles(opts) {
    opts = opts || {};
    const seed = core.hashSeed(opts.seed == null ? 1 : opts.seed);
    const [W, H] = sizeOf(opts.resolution, 128);
    const style = opts.style || 'dungeon';
    const rows = Math.max(1, Math.round(opts.rows == null ? (opts.plank_count || 4) : opts.rows));
    const cols = Math.max(1, Math.round(opts.cols == null ? rows : opts.cols));
    const density = opts.noise_density == null ? 1 : opts.noise_density;
    const mortar = opts.mortar == null ? 0.07 : opts.mortar;
    const bevel = opts.bevel == null ? 0.6 : opts.bevel;
    const cracks = opts.cracks == null ? 0.3 : opts.cracks;
    const ramp = resolveRamp(opts, style === 'brick' ? ['#2a1512', '#4a241c', '#6e3528', '#8e4733', '#a85a40', '#c07255', '#d6907a'] : PALETTES.stone);
    const mortarRamp = new Ramp(opts.mortar_colors || (style === 'brick' ? ['#3a322a', '#5a5046', '#7a6e60'] : ['#15161a', '#23252b', '#34373e']), { intensity: opts.ramp_intensity == null ? 1 : opts.ramp_intensity });
    const c = newCanvas(W, H, opts);

    if (style === 'cobble') {
      const cells = Math.max(2, Math.round(opts.cells == null ? rows * 1.5 : opts.cells));
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const w = worley((x / W) * cells, (y / H) * cells, seed, cells, 0.85);
        const edge = w.f2 - w.f1;
        const n = fbm((x / W) * 8 * density, (y / H) * 8 * density, seed + 5, { period: [Math.round(8 * density), Math.round(8 * density)], octaves: 3 });
        let col;
        if (edge < mortar * 1.6) col = mortarRamp.sample(0.3 + n * 0.3);
        else {
          let t = 0.35 + w.id * 0.35 + (n - 0.5) * 0.3;
          const dome = smoothstep(0, 0.35, edge);
          t += (dome - 0.5) * 0.25 * bevel;
          // top-left lighting
          const wl = worley(((x - 1.2) / W) * cells, ((y - 1.2) / H) * cells, seed, cells, 0.85);
          t += (wl.f1 - w.f1) * 0.9 * bevel;
          col = ramp.sample(t);
        }
        put(c, x, y, col);
      }
      return finish(c, opts);
    }

    const rh = H / rows, cw = W / cols;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const row = Math.min(rows - 1, Math.floor(y / rh));
      const ly = y - row * rh;
      const offset = row % 2 === 1 ? cw / 2 : 0;
      // dungeon style: vary stone widths per row by jittering the joint positions slightly
      const sx = mod(x + offset, W);
      let col0 = Math.floor(sx / cw);
      let lx = sx - col0 * cw;
      let cellW = cw;
      if (style === 'dungeon') {
        // split/merge: shift joints a little per stone using hash, keeping periodicity
        const j = (hash2(col0, row, seed + 3) - 0.5) * cw * 0.25;
        const jn = (hash2(mod(col0 + 1, cols), row, seed + 3) - 0.5) * cw * 0.25;
        lx -= j; cellW = cw + jn - j;
        if (lx < 0) { col0 = mod(col0 - 1, cols); const jp = (hash2(col0, row, seed + 3) - 0.5) * cw * 0.25; lx += cw; cellW = cw + j - jp; }
        else if (lx >= cellW) { lx -= cellW; col0 = mod(col0 + 1, cols); }
      }
      const id = hash2(col0, row, seed + 9);
      const mx = mortar * cw, my = mortar * rh * 1.2;
      const ex = Math.min(lx, cellW - lx), ey = Math.min(ly, rh - ly);
      // rough mortar edges
      const rough = (fbm((x / W) * 20 * density, (y / H) * 20 * density, seed + 13, { period: [Math.round(20 * density), Math.round(20 * density)], octaves: 2 }) - 0.5) * Math.min(cw, rh) * 0.12;
      const n = fbm((x / W) * 10 * density, (y / H) * 10 * density, seed + 5, { period: [Math.round(10 * density), Math.round(10 * density)], octaves: 4 });
      const speck = valueNoise((x / W) * 60 * density, (y / H) * 60 * density, seed + 29, [Math.round(60 * density), Math.round(60 * density)]);
      let col;
      if (ex + rough < mx || ey + rough < my) {
        col = mortarRamp.sample(0.25 + n * 0.5);
      } else {
        let t = 0.42 + (id - 0.5) * 0.28 + (n - 0.5) * 0.38 + (speck > 0.82 ? -0.12 : 0);
        if (style === 'brick') t += (speck - 0.5) * 0.12;
        const b = Math.max(1.5, Math.min(cw, rh) * 0.16);
        const top = 1 - smoothstep(my, my + b, ly + rough);
        const left = 1 - smoothstep(mx, mx + b, lx + rough);
        const bottom = 1 - smoothstep(my, my + b, rh - ly - rough);
        const right = 1 - smoothstep(mx, mx + b, cellW - lx - rough);
        t += (top * 0.22 + left * 0.14 - bottom * 0.24 - right * 0.14) * bevel;
        if (cracks > 0) {
          const cr = ridged((x / W) * 7 * density, (y / H) * 7 * density, seed + 71, { period: [Math.round(7 * density), Math.round(7 * density)], octaves: 3 });
          t -= smoothstep(0.93, 0.99, cr) * 0.35 * cracks;
        }
        col = ramp.sample(t);
      }
      put(c, x, y, col);
    }
    return finish(c, opts);
  }

  /**
   * Grass / dirt ground (tileable).
   * opts: { seed, resolution=128, kind='grass'|'dirt', noise_density=1, ramp_intensity=1, blades=0.6, pebbles=0.4, colors, mode }
   */
  function ground(opts) {
    opts = opts || {};
    const seed = core.hashSeed(opts.seed == null ? 1 : opts.seed);
    const [W, H] = sizeOf(opts.resolution, 128);
    const kind = opts.kind || 'grass';
    const density = opts.noise_density == null ? 1 : opts.noise_density;
    const ramp = resolveRamp(opts, kind === 'dirt' ? PALETTES.dirt : PALETTES.grass);
    const c = newCanvas(W, H, opts);
    const P = (f) => [Math.max(1, Math.round(f * density)), Math.max(1, Math.round(f * density))];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H;
      const big = fbm(u * 4 * density, v * 4 * density, seed + 1, { period: P(4), octaves: 4 });
      const mid = fbm(u * 12 * density, v * 12 * density, seed + 2, { period: P(12), octaves: 3 });
      const fine = valueNoise(u * 64 * density, v * 64 * density, seed + 3, P(64));
      let t = 0.3 + big * 0.4 + (mid - 0.5) * 0.25 + (fine - 0.5) * 0.12;
      put(c, x, y, ramp.sample(t));
    }
    const rng = createRng(seed + 99);
    const scale = Math.min(W, H) / 64;
    if (kind === 'grass') {
      const blades = opts.blades == null ? 0.6 : opts.blades;
      const count = Math.round(W * H * 0.035 * blades * density);
      c.wrap = true;
      for (let i = 0; i < count; i++) {
        const bx = rng() * W, by = rng() * H;
        const len = (2 + rng() * 3) * scale;
        const lean = (rng() - 0.5) * 2 * scale;
        const light = rng() > 0.45;
        const col = light ? ramp.sample(0.85 + rng() * 0.15) : ramp.sample(rng() * 0.18);
        for (let s = 0; s < len; s++) {
          const px = Math.round(bx + lean * (s / len)), py = Math.round(by - s);
          c.blendPixel(px, py, col, 1);
          if (s === 0 && scale >= 1.5) c.blendPixel(px + 1, py, col, 0.8);
        }
      }
      // small flowers / clover dots
      const flowers = Math.round(opts.flowers == null ? W * H * 0.0006 : opts.flowers);
      for (let i = 0; i < flowers; i++) {
        const fx = Math.floor(rng() * W), fy = Math.floor(rng() * H);
        const col = rng() > 0.5 ? '#f4e8c8' : '#e8c85a';
        c.blendPixel(fx, fy, col, 1);
      }
    } else {
      const pebbles = opts.pebbles == null ? 0.4 : opts.pebbles;
      const count = Math.round(W * H * 0.004 * pebbles * density);
      c.wrap = true;
      for (let i = 0; i < count; i++) {
        const px = rng() * W, py = rng() * H;
        const r = (1 + rng() * 2.2) * scale;
        const base = ramp.sample(0.55 + rng() * 0.4);
        c.ellipse(px + scale * 0.5, py + scale * 0.6, r, r * 0.75, shade(base, -0.45));
        c.ellipse(px, py, r, r * 0.75, base);
        c.ellipse(px - r * 0.3, py - r * 0.25, r * 0.4, r * 0.3, shade(base, 0.3));
      }
      // cracks
      const cracks = opts.cracks == null ? 0.25 : opts.cracks;
      if (cracks > 0) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const cr = ridged((x / W) * 5, (y / H) * 5, seed + 71, { period: [5, 5], octaves: 3 });
        const k = smoothstep(0.95, 0.995, cr) * cracks;
        if (k > 0) c.blendPixel(x, y, ramp.sample(0.05), k);
      }
    }
    return finish(c, opts);
  }

  /**
   * Paper / parchment with torn cutout edges and fiber noise.
   * opts: { seed, resolution=256 | [w,h], variant='light'|'dark', noise_density=1, ramp_intensity=1,
   *         paper_cut=0.5 (0 = flat rectangle, 1 = heavily torn), cut_style='torn'|'deckle'|'notches'|'mixed',
   *         margin=0.06, stains=0.4, fibers=0.5, colors, mode, shadow=true }
   * Returns a canvas with transparent background outside the paper.
   */
  function paper(opts) {
    opts = opts || {};
    const seed = core.hashSeed(opts.seed == null ? 1 : opts.seed);
    const [W, H] = sizeOf(opts.resolution, 256);
    const density = opts.noise_density == null ? 1 : opts.noise_density;
    const cut = clamp(opts.paper_cut == null ? 0.5 : opts.paper_cut, 0, 1);
    const style = opts.cut_style || 'mixed';
    const margin = opts.margin == null ? 0.06 : opts.margin;
    const stains = opts.stains == null ? 0.4 : opts.stains;
    const fibers = opts.fibers == null ? 0.5 : opts.fibers;
    const dark = opts.variant === 'dark';
    const ramp = resolveRamp(opts, opts.colors || (dark ? ['#1c1712', '#2c251d', '#3c3328', '#4c4133', '#5c4f3e', '#6d5e4a', '#7e6d56'] : PALETTES.parchment));
    const c = new Canvas(W, H, { mode: opts.mode || 'smooth', seed });
    const mx = margin * W, my = margin * H;
    const amp = cut * Math.min(W, H) * 0.06;
    const S = Math.min(W, H);

    // edge displacement per side, as function of position along the edge (periodic not needed)
    const edgeOffset = (t, side) => {
      if (cut <= 0) return 0;
      const s = seed + side * 977;
      let d = 0;
      const torn = (fbm(t * 6 * density + side * 3, side * 1.7, s, { octaves: 4, type: 'value' }) - 0.5) * 2;
      const deckle = (valueNoise(t * 40 * density, side * 5.3, s + 5) - 0.5) * 2 * 0.45 + (valueNoise(t * 90 * density, side * 2.1, s + 6) - 0.5) * 0.3;
      const notchN = valueNoise(t * 9 * density, side * 3.3, s + 9);
      const notches = notchN > 0.72 ? -Math.pow((notchN - 0.72) / 0.28, 0.6) * 1.6 : 0.1;
      if (style === 'torn') d = torn;
      else if (style === 'deckle') d = deckle;
      else if (style === 'notches') d = notches + deckle * 0.3;
      else d = torn * 0.6 + deckle * 0.5 + notches * 0.5; // mixed
      return d * amp;
    };

    const sdfAt = (px, py) => {
      const u = px / W, v = py / H;
      const left = mx + edgeOffset(v, 0);
      const right = W - mx - edgeOffset(v, 1);
      const top = my + edgeOffset(u, 2);
      const bottom = H - my - edgeOffset(u, 3);
      let d = Math.max(left - px, px - right, top - py, py - bottom);
      // corner bites
      if (cut > 0 && style !== 'deckle') {
        const bite = cut * S * 0.05;
        const corners = [[left, top, 0], [right, top, 1], [left, bottom, 2], [right, bottom, 3]];
        for (const [cx, cy, k] of corners) {
          const r = bite * (0.5 + hash2(k, 4, seed));
          const dc = r - Math.hypot(px - cx, py - cy);
          d = Math.max(d, dc * 0.9);
        }
      }
      return d;
    };

    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      const d = sdfAt(px, py);
      const cov = c.pixelMode ? (d < 0 ? 1 : 0) : clamp(0.5 - d, 0, 1);
      if (cov <= 0) continue;
      const u = x / W, v = y / H;
      const base = fbm(u * 5 * density, v * 5 * density, seed + 1, { octaves: 4 });
      const fib = valueNoise(u * 120 * density, v * 30 * density, seed + 2) * 0.5 + valueNoise(u * 30 * density, v * 120 * density, seed + 3) * 0.5;
      let t = 0.62 + (base - 0.5) * 0.35 + (fib - 0.5) * 0.18 * fibers;
      if (stains > 0) {
        const st = fbm(u * 3 * density + 7, v * 3 * density + 3, seed + 4, { octaves: 3 });
        t -= smoothstep(0.55, 0.8, st) * 0.3 * stains;
        // darker, worn edges
      }
      const edgeDist = -d;
      const edgeW = S * 0.08;
      if (edgeDist < edgeW) t -= (1 - edgeDist / edgeW) * (dark ? 0.12 : 0.22) * (0.6 + 0.4 * base);
      let col = ramp.sample(t);
      // subtle inner edge highlight line just inside the cut
      if (!c.pixelMode && edgeDist < 1.5 && edgeDist >= 0) col = mix(col, shade(col, 0.25), 0.35);
      put(c, x, y, [col[0], col[1], col[2], 255 * cov]);
    }
    if (opts.pixelModeQuantize) c.quantize(ramp.toArray(opts.pixelModeQuantize), { dither: opts.dither || 0, binaryAlpha: true });
    if (opts.shadow !== false && !c.pixelMode) c.dropShadow({ dx: Math.round(S * 0.012), dy: Math.round(S * 0.018), blur: Math.max(2, Math.round(S * 0.02)), opacity: 0.45 });
    return c;
  }

  /**
   * Remap the luminance of a canvas through a color ramp (palette/ramp remapping).
   * opts: { intensity, steps, keepAlpha=true, normalize=true }
   */
  function remapRamp(canvas, colors, opts) {
    opts = opts || {};
    const ramp = colors instanceof Ramp ? colors : new Ramp(colors, { intensity: opts.intensity == null ? 1 : opts.intensity, steps: opts.steps || 0 });
    let lo = 1, hi = 0;
    const lum = new Float32Array(canvas.width * canvas.height);
    for (let i = 0; i < lum.length; i++) {
      if (canvas.data[i * 4 + 3] === 0) { lum[i] = -1; continue; }
      const l = (0.2126 * canvas.data[i * 4] + 0.7152 * canvas.data[i * 4 + 1] + 0.0722 * canvas.data[i * 4 + 2]) / 255;
      lum[i] = l; lo = Math.min(lo, l); hi = Math.max(hi, l);
    }
    for (let i = 0; i < lum.length; i++) {
      if (lum[i] < 0) continue;
      let t = lum[i];
      if (opts.normalize !== false && hi > lo) t = (t - lo) / (hi - lo);
      const c = ramp.sample(t);
      canvas.data[i * 4] = Math.round(c[0]); canvas.data[i * 4 + 1] = Math.round(c[1]); canvas.data[i * 4 + 2] = Math.round(c[2]);
    }
    return canvas;
  }

  /** Palette quantization helper (nearest color, optional Bayer dithering). */
  function quantizePalette(canvas, palette, opts) { return canvas.quantize(palette, opts); }

  function sizeOf(res, def) {
    if (Array.isArray(res)) return [Math.max(1, Math.round(res[0])), Math.max(1, Math.round(res[1] == null ? res[0] : res[1]))];
    const r = Math.max(1, Math.round(res || def));
    return [r, r];
  }

  function finish(c, opts) {
    if (opts.palette) c.quantize(opts.palette, { dither: opts.dither || 0 });
    else if (opts.mode === 'pixel' && opts.pixel_palette_steps) {
      // pixel-art look: posterize to a small set of ramp colors
      const ramp = resolveRamp(opts, PALETTES.wood);
      c.quantize(ramp.toArray(opts.pixel_palette_steps), { dither: opts.dither == null ? 0.35 : opts.dither });
    }
    return c;
  }

  return { valueNoise, perlin, worley, fbm, ridged, woodPlanks, stoneTiles, ground, paper, remapRamp, quantizePalette, sizeOf };
});
