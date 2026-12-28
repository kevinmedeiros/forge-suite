// Asset Forge 2D - pixel canvas: drawing primitives, masks, outlines, shadows, 9-slice, dithering.
// Two render modes:
//   'smooth' (default): antialiased edges via signed-distance coverage (crisp high-res UI/icons).
//   'pixel'           : hard edges, integer snapping, no partial coverage (pixel-art crisp mode).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else { root.AF2D = root.AF2D || {}; root.AF2D.canvas = factory(root.AF2D.core); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core) {
  'use strict';
  const { parseColor, clamp, lerp, createRng, nearestIndex, mod } = core;

  class Canvas {
    /**
     * @param {number} width
     * @param {number} height
     * @param {{mode?: 'smooth'|'pixel', seed?: number|string, background?: any}} [opts]
     */
    constructor(width, height, opts) {
      opts = opts || {};
      this.width = Math.max(1, Math.round(width));
      this.height = Math.max(1, Math.round(height));
      this.mode = opts.mode === 'pixel' ? 'pixel' : 'smooth';
      this.seed = opts.seed == null ? 1 : opts.seed;
      this.rng = createRng(this.seed);
      this.data = new Uint8ClampedArray(this.width * this.height * 4);
      this.wrap = !!opts.wrap; // when true, drawing wraps around edges (tileable painting)
      if (opts.background) this.clear(opts.background);
    }

    get pixelMode() { return this.mode === 'pixel'; }

    clone() {
      const c = new Canvas(this.width, this.height, { mode: this.mode, seed: this.seed });
      c.data.set(this.data); c.wrap = this.wrap;
      return c;
    }

    clear(color) {
      const p = color == null ? [0, 0, 0, 0] : parseColor(color);
      for (let i = 0; i < this.data.length; i += 4) { this.data[i] = p[0]; this.data[i + 1] = p[1]; this.data[i + 2] = p[2]; this.data[i + 3] = p[3]; }
      return this;
    }

    inBounds(x, y) { return x >= 0 && y >= 0 && x < this.width && y < this.height; }

    getPixel(x, y) {
      x = Math.floor(x); y = Math.floor(y);
      if (this.wrap) { x = mod(x, this.width); y = mod(y, this.height); }
      if (!this.inBounds(x, y)) return [0, 0, 0, 0];
      const i = (y * this.width + x) * 4;
      return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
    }

    /** Source-over blend of color with coverage (0..1). */
    blendPixel(x, y, color, coverage) {
      x = Math.floor(x); y = Math.floor(y);
      if (this.wrap) { x = mod(x, this.width); y = mod(y, this.height); }
      if (!this.inBounds(x, y)) return this;
      const p = Array.isArray(color) && color.length >= 3 && typeof color !== 'string' ? color : parseColor(color);
      let sa = (p[3] / 255) * (coverage == null ? 1 : coverage);
      if (sa <= 0) return this;
      if (sa > 1) sa = 1;
      const i = (y * this.width + x) * 4;
      const da = this.data[i + 3] / 255;
      const oa = sa + da * (1 - sa);
      if (oa <= 0) { this.data[i] = this.data[i + 1] = this.data[i + 2] = this.data[i + 3] = 0; return this; }
      this.data[i] = Math.round((p[0] * sa + this.data[i] * da * (1 - sa)) / oa);
      this.data[i + 1] = Math.round((p[1] * sa + this.data[i + 1] * da * (1 - sa)) / oa);
      this.data[i + 2] = Math.round((p[2] * sa + this.data[i + 2] * da * (1 - sa)) / oa);
      this.data[i + 3] = Math.round(oa * 255);
      return this;
    }

    setPixel(x, y, color) {
      x = Math.floor(x); y = Math.floor(y);
      if (this.wrap) { x = mod(x, this.width); y = mod(y, this.height); }
      if (!this.inBounds(x, y)) return this;
      const p = parseColor(color);
      const i = (y * this.width + x) * 4;
      this.data[i] = p[0]; this.data[i + 1] = p[1]; this.data[i + 2] = p[2]; this.data[i + 3] = p[3];
      return this;
    }

    /** Visit every pixel with its center coordinates. */
    forEachPixel(fn) {
      for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) fn(x, y, (y * this.width + x) * 4);
      return this;
    }

    _coverage(d) {
      if (this.pixelMode) return d < 0 ? 1 : 0; // d < 0 means center inside (half-open edges -> crisp)
      return clamp(0.5 - d, 0, 1);
    }

    /**
     * Fill (or stroke) a shape defined by a signed distance function sdf(px, py) -> distance (<0 inside).
     * color may be a constant or a function (x, y) -> color.
     */
    fillSDF(sdf, color, opts) {
      opts = opts || {};
      const stroke = opts.strokeWidth;
      const fn = typeof color === 'function' ? color : null;
      const col = fn ? null : parseColor(color, opts.alpha);
      const bb = opts.bounds;
      const pad = (stroke ? stroke / 2 : 0) + 2;
      const x0 = bb ? Math.max(this.wrap ? -this.width : 0, Math.floor(bb[0] - pad)) : (this.wrap ? 0 : 0);
      const y0 = bb ? Math.max(this.wrap ? -this.height : 0, Math.floor(bb[1] - pad)) : 0;
      const x1 = bb ? Math.min(this.wrap ? 2 * this.width : this.width, Math.ceil(bb[2] + pad)) : this.width;
      const y1 = bb ? Math.min(this.wrap ? 2 * this.height : this.height, Math.ceil(bb[3] + pad)) : this.height;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        let d = sdf(x + 0.5, y + 0.5);
        if (stroke) d = Math.abs(d) - stroke / 2;
        const cov = this._coverage(d);
        if (cov > 0) this.blendPixel(x, y, fn ? parseColor(fn(x, y), opts.alpha) : col, cov);
      }
      return this;
    }

    // ---------------- primitives ----------------

    rect(x, y, w, h, color, opts) {
      opts = opts || {};
      if (this.pixelMode && !opts.strokeWidth) {
        // exact integer fill, no coverage math
        const xa = Math.round(x), ya = Math.round(y), xb = Math.round(x + w), yb = Math.round(y + h);
        const col = parseColor(color, opts.alpha);
        for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) this.blendPixel(xx, yy, col, 1);
        return this;
      }
      const cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2;
      const sdf = (px, py) => { const qx = Math.abs(px - cx) - hw, qy = Math.abs(py - cy) - hh; return Math.max(qx, qy); };
      return this.fillSDF(sdf, color, Object.assign({ bounds: [x, y, x + w, y + h] }, opts));
    }

    strokeRect(x, y, w, h, color, width) {
      width = width || 1;
      if (this.pixelMode) {
        const xa = Math.round(x), ya = Math.round(y), xb = Math.round(x + w), yb = Math.round(y + h), t = Math.max(1, Math.round(width));
        this.rect(xa, ya, xb - xa, t, color); this.rect(xa, yb - t, xb - xa, t, color);
        this.rect(xa, ya, t, yb - ya, color); this.rect(xb - t, ya, t, yb - ya, color);
        return this;
      }
      return this.rect(x + width / 2, y + width / 2, w - width, h - width, color, { strokeWidth: width });
    }

    roundedRect(x, y, w, h, r, color, opts) {
      opts = opts || {};
      r = Math.max(0, Math.min(r, w / 2, h / 2));
      if (this.pixelMode && !opts.strokeWidth) return this._pixelRoundedRect(x, y, w, h, r, color, opts);
      const cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2;
      return this.fillSDF(sdRoundRect(cx, cy, hw, hh, r), color, Object.assign({ bounds: [x, y, x + w, y + h] }, opts));
    }

    _pixelRoundedRect(x, y, w, h, r, color, opts) {
      const xa = Math.round(x), ya = Math.round(y), W = Math.round(w), H = Math.round(h);
      r = Math.round(r);
      const col = parseColor(color, opts.alpha);
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
        const dx = xx < r ? r - xx - 0.5 : xx >= W - r ? xx - (W - r) + 0.5 : 0;
        const dy = yy < r ? r - yy - 0.5 : yy >= H - r ? yy - (H - r) + 0.5 : 0;
        if (dx * dx + dy * dy <= r * r + 0.25) this.blendPixel(xa + xx, ya + yy, col, 1);
      }
      return this;
    }

    circle(cx, cy, r, color, opts) {
      opts = opts || {};
      return this.fillSDF((px, py) => Math.hypot(px - cx, py - cy) - r, color, Object.assign({ bounds: [cx - r, cy - r, cx + r, cy + r] }, opts));
    }

    ellipse(cx, cy, rx, ry, color, opts) {
      opts = opts || {};
      const sdf = (px, py) => {
        const k = Math.hypot((px - cx) / rx, (py - cy) / ry);
        return (k - 1) * Math.min(rx, ry);
      };
      return this.fillSDF(sdf, color, Object.assign({ bounds: [cx - rx, cy - ry, cx + rx, cy + ry] }, opts));
    }

    line(x0, y0, x1, y1, color, width, opts) {
      opts = opts || {};
      width = width || 1;
      if (this.pixelMode) return this._pixelLine(x0, y0, x1, y1, color, width, opts);
      const hw = width / 2;
      const sdf = (px, py) => distSegment(px, py, x0, y0, x1, y1) - hw;
      return this.fillSDF(sdf, color, Object.assign({ bounds: [Math.min(x0, x1) - hw, Math.min(y0, y1) - hw, Math.max(x0, x1) + hw, Math.max(y0, y1) + hw] }, opts));
    }

    _pixelLine(x0, y0, x1, y1, color, width, opts) {
      const col = parseColor(color, opts.alpha);
      x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.floor(x1); y1 = Math.floor(y1);
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      const t = Math.max(1, Math.round(width));
      for (;;) {
        for (let oy = 0; oy < t; oy++) for (let ox = 0; ox < t; ox++) this.blendPixel(x0 + ox - ((t - 1) >> 1), y0 + oy - ((t - 1) >> 1), col, 1);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
      return this;
    }

    polygon(points, color, opts) {
      opts = opts || {};
      const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
      const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      return this.fillSDF((px, py) => sdPolygon(px, py, points), color, Object.assign({ bounds }, opts));
    }

    /** Cubic bezier stroke. points: [[x0,y0],[cx1,cy1],[cx2,cy2],[x1,y1]] or a flat list of chained cubics. */
    bezier(p0, p1, p2, p3, color, width, opts) {
      const pts = flattenCubic(p0, p1, p2, p3, this.pixelMode ? 24 : 48);
      return this.polyline(pts, color, width, opts);
    }

    polyline(pts, color, width, opts) {
      opts = opts || {};
      width = width || 1;
      if (this.pixelMode) {
        for (let i = 0; i < pts.length - 1; i++) this._pixelLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], color, width, opts);
        return this;
      }
      const hw = width / 2;
      const sdf = (px, py) => {
        let d = Infinity;
        for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, distSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
        return d - hw;
      };
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      return this.fillSDF(sdf, color, Object.assign({ bounds: [Math.min(...xs) - hw, Math.min(...ys) - hw, Math.max(...xs) + hw, Math.max(...ys) + hw] }, opts));
    }

    /**
     * Gradient fill. opts: { type: 'linear'|'radial', from: [x,y], to: [x,y], radius, colors: [c0, c1, ...] | Ramp,
     *   rect: [x,y,w,h], mask: 'alpha' (only paint where something is already drawn), clipSDF }
     */
    gradient(opts) {
      opts = opts || {};
      const given = opts.colors instanceof core.Ramp ? opts.colors : { colors: opts.colors || ['#000000', '#ffffff'] };
      const ramp = new core.Ramp(given.colors, {
        intensity: opts.intensity == null ? given.intensity : opts.intensity,
        steps: opts.steps == null ? given.steps : opts.steps,
      });
      const rect = opts.rect || [0, 0, this.width, this.height];
      const type = opts.type || 'linear';
      const from = opts.from || (opts.direction === 'horizontal' ? [rect[0], rect[1]] : [rect[0], rect[1]]);
      const to = opts.to || (opts.direction === 'horizontal' ? [rect[0] + rect[2], rect[1]] : [rect[0], rect[1] + rect[3]]);
      const radius = opts.radius || Math.max(rect[2], rect[3]) / 2;
      const dx = to[0] - from[0], dy = to[1] - from[1];
      const len2 = dx * dx + dy * dy || 1;
      const xa = Math.max(0, Math.floor(rect[0])), ya = Math.max(0, Math.floor(rect[1]));
      const xb = Math.min(this.width, Math.ceil(rect[0] + rect[2])), yb = Math.min(this.height, Math.ceil(rect[1] + rect[3]));
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
        const px = x + 0.5, py = y + 0.5;
        let t = type === 'radial' ? Math.hypot(px - from[0], py - from[1]) / radius : ((px - from[0]) * dx + (py - from[1]) * dy) / len2;
        let cov = 1;
        if (opts.clipSDF) { cov = this._coverage(opts.clipSDF(px, py)); if (cov <= 0) continue; }
        const i = (y * this.width + x) * 4;
        if (opts.mask === 'alpha') { if (this.data[i + 3] === 0) continue; }
        const c = ramp.sample(t);
        if (opts.mask === 'alpha') {
          // recolor keeping existing alpha
          const a = this.data[i + 3];
          this.data[i] = Math.round(c[0]); this.data[i + 1] = Math.round(c[1]); this.data[i + 2] = Math.round(c[2]); this.data[i + 3] = a;
        } else this.blendPixel(x, y, c, cov * (opts.alpha == null ? 1 : opts.alpha));
      }
      return this;
    }

    // ---------------- masks & effects ----------------

    /** Alpha mask (Float32Array w*h, 0..1). */
    alphaMask() {
      const m = new Float32Array(this.width * this.height);
      for (let i = 0; i < m.length; i++) m[i] = this.data[i * 4 + 3] / 255;
      return m;
    }

    /**
     * Outline around the opaque silhouette.
     * opts: { width=1, inside=false, diagonal=true (8-neighbour), threshold=0.5, alpha }
     */
    outline(color, opts) {
      if (typeof color === 'object' && !Array.isArray(color) && color !== null && opts == null) { opts = color; color = opts.color; }
      opts = opts || {};
      const w = Math.max(1, Math.round(opts.width || 1));
      const thr = opts.threshold == null ? (this.pixelMode ? 0.5 : 0.35) : opts.threshold;
      const diag = opts.diagonal !== false;
      const col = parseColor(color == null ? '#1a1410' : color, opts.alpha);
      const W = this.width, H = this.height;
      const src = this.alphaMask();
      const solid = new Uint8Array(W * H);
      for (let i = 0; i < solid.length; i++) solid[i] = src[i] >= thr ? 1 : 0;
      const at = (x, y) => { if (this.wrap) { x = mod(x, W); y = mod(y, H); } return x < 0 || y < 0 || x >= W || y >= H ? 0 : solid[y * W + x]; };
      const mark = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const isSolid = solid[i] === 1;
        if (opts.inside ? !isSolid : isSolid) continue;
        let hit = false, bestD = Infinity;
        for (let oy = -w; oy <= w && !hit; oy++) for (let ox = -w; ox <= w; ox++) {
          if (ox === 0 && oy === 0) continue;
          const cheb = Math.max(Math.abs(ox), Math.abs(oy));
          if (!diag && Math.abs(ox) + Math.abs(oy) > w) continue;
          if (diag && cheb > w) continue;
          const s = at(x + ox, y + oy) === 1;
          if (opts.inside ? !s && (this.wrap || this.inBounds(x + ox, y + oy)) : s) {
            // for inside outlines, only count neighbours that are outside the silhouette but within canvas
            if (opts.inside && s) continue;
            hit = true; bestD = Math.min(bestD, Math.hypot(ox, oy)); break;
          }
          if (!opts.inside && s) { hit = true; break; }
        }
        if (hit) mark[i] = 1;
      }
      const out = this.clone();
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!mark[i]) continue;
        if (opts.inside) out.blendPixel(x, y, col, 1);
        else {
          // draw outline behind the shape
          const j = i * 4;
          const under = [out.data[j], out.data[j + 1], out.data[j + 2], out.data[j + 3]];
          out.data[j] = col[0]; out.data[j + 1] = col[1]; out.data[j + 2] = col[2]; out.data[j + 3] = col[3];
          if (under[3] > 0) out.blendPixel(x, y, under, 1);
        }
      }
      this.data.set(out.data);
      return this;
    }

    /**
     * Drop shadow (or glow when dx=dy=0). opts: { dx=2, dy=2, blur=3, color='#000000', opacity=0.45, spread=0 }
     * In pixel mode the shadow is a hard offset silhouette (no blur) unless blur is forced.
     */
    dropShadow(opts) {
      opts = opts || {};
      const dx = Math.round(opts.dx == null ? 2 : opts.dx), dy = Math.round(opts.dy == null ? 2 : opts.dy);
      let blur = opts.blur == null ? 3 : opts.blur;
      if (this.pixelMode && !opts.forceBlur) blur = 0;
      const col = parseColor(opts.color || '#000000');
      const opacity = opts.opacity == null ? 0.45 : opts.opacity;
      const W = this.width, H = this.height;
      let m = this.alphaMask();
      if (opts.spread) m = dilate(m, W, H, opts.spread);
      const shifted = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const sx = x - dx, sy = y - dy;
        shifted[y * W + x] = sx >= 0 && sy >= 0 && sx < W && sy < H ? m[sy * W + sx] : 0;
      }
      const blurred = blur > 0 ? boxBlur(boxBlur(boxBlur(shifted, W, H, blur), W, H, blur), W, H, blur) : shifted;
      const shadow = new Canvas(W, H, { mode: this.mode, seed: this.seed });
      for (let i = 0; i < W * H; i++) {
        shadow.data[i * 4] = col[0]; shadow.data[i * 4 + 1] = col[1]; shadow.data[i * 4 + 2] = col[2];
        shadow.data[i * 4 + 3] = Math.round(clamp(blurred[i] * opacity * (col[3] / 255), 0, 1) * 255);
      }
      shadow.drawImage(this, 0, 0);
      this.data.set(shadow.data);
      return this;
    }

    /** Soft outer glow. */
    glow(color, radius, opacity) {
      return this.dropShadow({ dx: 0, dy: 0, blur: radius == null ? 4 : radius, color: color || '#ffffff', opacity: opacity == null ? 0.8 : opacity, forceBlur: true });
    }

    /** Draw another canvas (or {width,height,data}) at dx,dy. opts: { alpha, scale (integer nearest), tint } */
    drawImage(src, dx, dy, opts) {
      opts = opts || {};
      dx = Math.round(dx || 0); dy = Math.round(dy || 0);
      const scale = opts.scale || 1;
      const alpha = opts.alpha == null ? 1 : opts.alpha;
      const tint = opts.tint ? parseColor(opts.tint) : null;
      for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
        const i = (y * src.width + x) * 4;
        let c = [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]];
        if (c[3] === 0) continue;
        if (tint) c = [tint[0], tint[1], tint[2], Math.round(c[3] * tint[3] / 255)];
        for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) this.blendPixel(dx + x * scale + sx, dy + y * scale + sy, c, alpha);
      }
      return this;
    }

    /** Nearest-neighbour upscale by integer factor (keeps pixel art crisp). */
    scaleNearest(factor) {
      factor = Math.max(1, Math.round(factor));
      const out = new Canvas(this.width * factor, this.height * factor, { mode: this.mode, seed: this.seed });
      out.drawImage(this, 0, 0, { scale: factor });
      return out;
    }

    /** Crop / copy a region. */
    crop(x, y, w, h) {
      const out = new Canvas(w, h, { mode: this.mode, seed: this.seed });
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
        const p = this.getPixel(x + xx, y + yy);
        const i = (yy * w + xx) * 4;
        out.data[i] = p[0]; out.data[i + 1] = p[1]; out.data[i + 2] = p[2]; out.data[i + 3] = p[3];
      }
      return out;
    }

    flipX() {
      const out = this.clone();
      for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) {
        const s = (y * this.width + (this.width - 1 - x)) * 4, d = (y * this.width + x) * 4;
        for (let k = 0; k < 4; k++) out.data[d + k] = this.data[s + k];
      }
      return out;
    }

    /** Mirror the left half onto the right half (symmetry for characters). */
    mirrorLeftToRight() {
      const W = this.width;
      for (let y = 0; y < this.height; y++) for (let x = 0; x < Math.floor(W / 2); x++) {
        const s = (y * W + x) * 4, d = (y * W + (W - 1 - x)) * 4;
        for (let k = 0; k < 4; k++) this.data[d + k] = this.data[s + k];
      }
      return this;
    }

    /**
     * Draw a 9-slice panel from a source image into rect (dx,dy,dw,dh).
     * margins: number or { left, right, top, bottom }. opts: { scale (corner scale), mode: 'stretch'|'tile' }
     */
    nineSlice(src, dx, dy, dw, dh, margins, opts) {
      opts = opts || {};
      const m = typeof margins === 'number' ? { left: margins, right: margins, top: margins, bottom: margins }
        : Object.assign({ left: 4, right: 4, top: 4, bottom: 4 }, margins || {});
      const s = opts.scale || 1;
      dx = Math.round(dx); dy = Math.round(dy); dw = Math.round(dw); dh = Math.round(dh);
      const fit = (margin, size) => {
        const full = Math.round(margin * s), len = Math.min(full, Math.floor(size / 2));
        return { len, cut: len < full }; // cut: the panel is smaller than its margins, so they are cropped
      };
      const { len: dl, cut: cl } = fit(m.left, dw), { len: dr, cut: cr } = fit(m.right, dw);
      const { len: dt, cut: ct } = fit(m.top, dh), { len: db, cut: cb } = fit(m.bottom, dh);
      const cutX = [cl, false, cr], cutY = [ct, false, cb];
      // a cropped right/bottom margin keeps its outer part, where the border is
      const skipX = cr ? m.right - dr / s : 0, skipY = cb ? m.bottom - db / s : 0;
      const sw = src.width, sh = src.height;
      // source regions along x: [start, size]; dest regions: [start, size]
      const sxr = [[0, m.left], [m.left, sw - m.left - m.right], [sw - m.right, m.right]];
      const syr = [[0, m.top], [m.top, sh - m.top - m.bottom], [sh - m.bottom, m.bottom]];
      const dxr = [[dx, dl], [dx + dl, dw - dl - dr], [dx + dw - dr, dr]];
      const dyr = [[dy, dt], [dy + dt, dh - dt - db], [dy + dh - db, db]];
      for (let ry = 0; ry < 3; ry++) for (let rx = 0; rx < 3; rx++) {
        const [ssx, ssw] = sxr[rx], [ssy, ssh] = syr[ry];
        const [ddx, ddw] = dxr[rx], [ddy, ddh] = dyr[ry];
        if (ssw <= 0 || ssh <= 0 || ddw <= 0 || ddh <= 0) continue;
        const tile = opts.mode === 'tile' && (rx === 1 || ry === 1);
        for (let y = 0; y < ddh; y++) for (let x = 0; x < ddw; x++) {
          let px, py;
          if (tile) {
            px = rx === 1 ? ssx + (x % Math.max(1, Math.round(ssw * s))) / s : ssx + (x + 0.5) * (ssw / ddw) - 0.5;
            py = ry === 1 ? ssy + (y % Math.max(1, Math.round(ssh * s))) / s : ssy + (y + 0.5) * (ssh / ddh) - 0.5;
          } else {
            px = rx === 1 ? ssx + ((x + 0.5) * ssw) / ddw - 0.5 : ssx + (x + 0.5) / s - 0.5;
            py = ry === 1 ? ssy + ((y + 0.5) * ssh) / ddh - 0.5 : ssy + (y + 0.5) / s - 0.5;
          }
          if (cutX[rx]) px = ssx + (rx === 2 ? skipX : 0) + (x + 0.5) / s - 0.5;
          if (cutY[ry]) py = ssy + (ry === 2 ? skipY : 0) + (y + 0.5) / s - 0.5;
          px = clamp(px, ssx, ssx + ssw - 1); py = clamp(py, ssy, ssy + ssh - 1);
          const c = sampleBilinearOrNearest(src, px, py, this.pixelMode || s !== 1 || opts.nearest);
          if (c[3] > 0) this.blendPixel(ddx + x, ddy + y, c, opts.alpha == null ? 1 : opts.alpha);
        }
      }
      return this;
    }

    /**
     * Palette quantization with optional ordered (Bayer) dithering.
     * opts: { dither: 0..1 (0 = none), matrix: 2|4|8, alphaThreshold: keep alpha binary in pixel mode }
     */
    quantize(palette, opts) {
      opts = opts || {};
      const pal = palette.map((c) => parseColor(c));
      const dither = opts.dither || 0;
      const bayer = BAYER[opts.matrix || 4];
      const n = bayer.length;
      const spread = opts.spread == null ? 48 : opts.spread;
      for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) {
        const i = (y * this.width + x) * 4;
        if (this.data[i + 3] === 0) continue;
        const t = (bayer[y % n][x % n] / (n * n) - 0.5) * dither * spread;
        const p = [this.data[i] + t, this.data[i + 1] + t, this.data[i + 2] + t];
        const q = pal[nearestIndex(p, pal)];
        this.data[i] = q[0]; this.data[i + 1] = q[1]; this.data[i + 2] = q[2];
        if (opts.binaryAlpha) this.data[i + 3] = this.data[i + 3] >= 128 ? 255 : 0;
      }
      return this;
    }

    /** Multiply alpha of the whole canvas by a mask function (x, y, alpha) -> alpha. */
    applyAlpha(fn) {
      for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) {
        const i = (y * this.width + x) * 4 + 3;
        this.data[i] = clamp(Math.round(fn(x, y, this.data[i])), 0, 255);
      }
      return this;
    }

    /** Count of pixels with alpha > 0. */
    opaqueCount(threshold) {
      threshold = threshold == null ? 0 : threshold;
      let n = 0;
      for (let i = 3; i < this.data.length; i += 4) if (this.data[i] > threshold) n++;
      return n;
    }

    hasPartialAlpha() {
      for (let i = 3; i < this.data.length; i += 4) if (this.data[i] > 0 && this.data[i] < 255) return true;
      return false;
    }
  }

  // ---------------- helpers ----------------

  function sdRoundRect(cx, cy, hw, hh, r) {
    return (px, py) => {
      const qx = Math.abs(px - cx) - hw + r, qy = Math.abs(py - cy) - hh + r;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
      return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
    };
  }

  function distSegment(px, py, x0, y0, x1, y1) {
    const vx = x1 - x0, vy = y1 - y0;
    const wx = px - x0, wy = py - y0;
    const t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy || 1), 0, 1);
    return Math.hypot(wx - vx * t, wy - vy * t);
  }

  function sdPolygon(px, py, pts) {
    let d = Infinity, inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      d = Math.min(d, distSegment(px, py, xi, yi, xj, yj));
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside ? -d : d;
  }

  function flattenCubic(p0, p1, p2, p3, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      out.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ]);
    }
    return out;
  }

  function sampleBilinearOrNearest(src, px, py, nearest) {
    const W = src.width, H = src.height;
    const get = (x, y) => { x = clamp(x, 0, W - 1); y = clamp(y, 0, H - 1); const i = (y * W + x) * 4; return [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]]; };
    if (nearest) return get(Math.round(px), Math.round(py));
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
    const a = get(x0, y0), b = get(x0 + 1, y0), c = get(x0, y0 + 1), d = get(x0 + 1, y0 + 1);
    // premultiplied interpolation to avoid dark fringes
    const w = [((1 - fx) * (1 - fy)), (fx * (1 - fy)), ((1 - fx) * fy), (fx * fy)];
    const cs = [a, b, c, d];
    let A = 0, R = 0, G = 0, B = 0;
    for (let k = 0; k < 4; k++) { const al = cs[k][3] / 255 * w[k]; A += al; R += cs[k][0] * al; G += cs[k][1] * al; B += cs[k][2] * al; }
    if (A <= 0) return [0, 0, 0, 0];
    return [R / A, G / A, B / A, A * 255];
  }

  function boxBlur(m, W, H, r) {
    r = Math.max(1, Math.round(r));
    const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += m[y * W + xx]; n++; } }
      tmp[y * W + x] = s / n;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += tmp[yy * W + x]; n++; } }
      out[y * W + x] = s / n;
    }
    return out;
  }

  function dilate(m, W, H, r) {
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 0;
      for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
        const xx = x + ox, yy = y + oy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H) v = Math.max(v, m[yy * W + xx]);
      }
      out[y * W + x] = v;
    }
    return out;
  }

  const BAYER = {
    2: [[0, 2], [3, 1]],
    4: [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]],
    8: (() => {
      const b4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
      const m = Array.from({ length: 8 }, () => new Array(8));
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const q = [[0, 2], [3, 1]][y >> 2][x >> 2];
        m[y][x] = 4 * b4[y % 4][x % 4] + q;
      }
      return m;
    })(),
  };

  return { Canvas, sdRoundRect, sdPolygon, distSegment, flattenCubic, BAYER, boxBlur };
});
