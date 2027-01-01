// Asset Forge 2D - simple solids (ellipsoid, limb, cone, box) seen by an orthographic camera.
// forge.character uses them to draw a figure from any direction. Each solid is convex and is solved exactly, per sample.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.AF2D = root.AF2D || {}; root.AF2D.solids = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';

const RAD = Math.PI / 180;

// ---------- 3x3 matrices (row-major) and points ----------
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function mul(a, b) {
  const m = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return m;
}
const apply = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
function rotX(deg) { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [1, 0, 0, 0, c, -s, 0, s, c]; }
function rotY(deg) { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
function rotZ(deg) { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
/** Rotation by [x, y, z] degrees: around z first, then x, then y. */
const euler = (r) => mul(rotY(r[1] || 0), mul(rotX(r[0] || 0), rotZ(r[2] || 0)));

/**
 * Camera matrix. Model space: +x is the left side of the figure, +y is up, +z is where the figure looks.
 * Camera space: +x is the right of the picture, +y is up, +z comes to the viewer.
 * yaw 0 faces the viewer and 90 faces the right of the picture; pitch > 0 looks from above.
 */
const camera = (yaw, pitch) => mul(rotX(pitch || 0), rotY(yaw || 0));

/**
 * Solids, centred in their own space:
 *   { type: 'ellipsoid', size: [x, y, z] }                         radii
 *   { type: 'box', size: [x, y, z] }                               half sizes
 *   { type: 'cone', size: [x, y, z], top }                         radii and half height; top = radius of the +y end / radius of the -y end
 *   { type: 'limb', length, r0, r1 }                               round ends, from [0, 0, 0] (r0) to [0, -length, 0] (r1)
 * cut: [{ n: [x, y, z], d }] keeps only the points with dot(n, p) <= d.
 */
/** A solid with every field, always in the same order: the drawing loop is much faster when all of them look the same. */
function solid(s, cut) {
  return { type: s.type, size: s.size || [0, 0, 0], top: s.top == null ? 1 : s.top, length: s.length || 0, r0: s.r0 || 0, r1: s.r1 || 0, cut: cut && cut.length ? cut : null };
}

/** Half width of a solid along a direction (x, y, z in its own space), measured from its centre. Limbs: see reach. */
function halfWidth(s, x, y, z) {
  if (s.type === 'ellipsoid') return Math.hypot(x * s.size[0], y * s.size[1], z * s.size[2]);
  if (s.type === 'box') return Math.abs(x) * s.size[0] + Math.abs(y) * s.size[1] + Math.abs(z) * s.size[2];
  if (s.type === 'cone') return Math.hypot(x * s.size[0], z * s.size[2]) * Math.max(1, s.top) + Math.abs(y) * s.size[1];
  throw new Error('Unknown solid: ' + s.type);
}

/** [lowest, highest] point of a solid along a direction. */
function reach(s, x, y, z) {
  if (s.type === 'limb') return [Math.min(-s.r0, -y * s.length - s.r1), Math.max(s.r0, -y * s.length + s.r1)];
  const w = halfWidth(s, x, y, z);
  return [-w, w];
}

// Result of the last hit: distance along the ray and normal, in the space of the solid.
const hit = { t: 0, nx: 0, ny: 0, nz: 0 };

/** First point of the ray o + t*d inside the solid (d has length 1). Returns false when the ray misses. */
function intersect(s, ox, oy, oz, dx, dy, dz) {
  let enter = Infinity, exit = -Infinity, nx = 0, ny = 0, nz = 0;
  if (s.type === 'ellipsoid') {
    const ax = 1 / (s.size[0] * s.size[0]), ay = 1 / (s.size[1] * s.size[1]), az = 1 / (s.size[2] * s.size[2]);
    const a = dx * dx * ax + dy * dy * ay + dz * dz * az, b = ox * dx * ax + oy * dy * ay + oz * dz * az;
    const h = b * b - a * (ox * ox * ax + oy * oy * ay + oz * oz * az - 1);
    if (h <= 0) return false;
    const q = Math.sqrt(h);
    enter = (-b - q) / a; exit = (-b + q) / a;
    nx = (ox + enter * dx) * ax; ny = (oy + enter * dy) * ay; nz = (oz + enter * dz) * az;
  } else if (s.type === 'box') {
    enter = -Infinity; exit = Infinity;
    const o = [ox, oy, oz], d = [dx, dy, dz];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (Math.abs(o[i]) > s.size[i]) return false; continue; }
      const t0 = (-Math.sign(d[i]) * s.size[i] - o[i]) / d[i], t1 = (Math.sign(d[i]) * s.size[i] - o[i]) / d[i];
      if (t0 > enter) { enter = t0; nx = i === 0 ? -Math.sign(dx) : 0; ny = i === 1 ? -Math.sign(dy) : 0; nz = i === 2 ? -Math.sign(dz) : 0; }
      if (t1 < exit) exit = t1;
    }
    if (enter >= exit) return false;
  } else if (s.type === 'cone') {
    const ax = 1 / s.size[0], az = 1 / s.size[2], H = s.size[1];
    const k = (s.top - 1) / (2 * H), m = (s.top + 1) / 2; // scale of the section at height y: m + k*y
    const ux = ox * ax, uz = oz * az, vx = dx * ax, vz = dz * az, w0 = m + k * oy, w1 = k * dy;
    const a = vx * vx + vz * vz - w1 * w1, b = ux * vx + uz * vz - w0 * w1, c = ux * ux + uz * uz - w0 * w0;
    const side = (t) => {
      const y = oy + t * dy, w = w0 + t * w1;
      if (!(Math.abs(y) <= H) || w < 0) return;
      if (t < enter) { enter = t; nx = (ux + t * vx) * ax; nz = (uz + t * vz) * az; ny = -w * k; }
      if (t > exit) exit = t;
    };
    if (Math.abs(a) < 1e-12) { if (Math.abs(b) > 1e-12) side(-c / (2 * b)); } else {
      const h = b * b - a * c;
      if (h >= 0) { const q = Math.sqrt(h); side((-b - q) / a); side((-b + q) / a); }
    }
    if (Math.abs(dy) > 1e-9) for (const e of [-1, 1]) {
      const t = (e * H - oy) / dy, w = m + k * e * H, px = ux + t * vx, pz = uz + t * vz;
      if (px * px + pz * pz > w * w) continue;
      if (t < enter) { enter = t; nx = 0; ny = e; nz = 0; }
      if (t > exit) exit = t;
    }
  } else if (s.type === 'limb') {
    const L = s.length, r0 = s.r0, r1 = s.r1, rr = r0 - r1;
    // the axis goes down: u = -y runs from 0 (r0) to L (r1)
    const ou = -oy, du = -dy, g = L * L - rr * rr;
    if (g > 0) {
      // side: the cone that touches both spheres, distance to the axis = (r0 - u*sn) / cos
      const sn = rr / L, cs2 = 1 - sn * sn;
      const a = 1 - du * du - (sn * sn * du * du) / cs2;
      const b = ox * dx + oz * dz + ((r0 - ou * sn) * sn * du) / cs2;
      const c = ox * ox + oz * oz - ((r0 - ou * sn) * (r0 - ou * sn)) / cs2;
      const side = (t) => {
        const u = ou + t * du, x = ox + t * dx, z = oz + t * dz;
        const f = (u - sn * r0) / cs2; // where the normal meets the axis
        if (!(f >= 0 && f <= L)) return;
        if (t < enter) { enter = t; nx = x; nz = z; ny = -(u - f); }
        if (t > exit) exit = t;
      };
      if (Math.abs(a) < 1e-12) { if (Math.abs(b) > 1e-12) side(-c / (2 * b)); } else {
        const h = b * b - a * c;
        if (h >= 0) { const q = Math.sqrt(h); side((-b - q) / a); side((-b + q) / a); }
      }
    }
    for (let e = 0; e < 2; e++) {
      const cy = e ? -L : 0, r = e ? r1 : r0, py = oy - cy;
      const b = ox * dx + py * dy + oz * dz, h = b * b - (ox * ox + py * py + oz * oz - r * r);
      if (h < 0) continue;
      const q = Math.sqrt(h);
      if (-b - q < enter) { enter = -b - q; nx = ox + enter * dx; ny = py + enter * dy; nz = oz + enter * dz; }
      if (-b + q > exit) exit = -b + q;
    }
    if (enter > exit) return false;
  } else throw new Error('Unknown solid: ' + s.type);
  if (enter === Infinity) return false;
  if (s.cut) for (const c of s.cut) {
    const no = c.n[0] * ox + c.n[1] * oy + c.n[2] * oz, nd = c.n[0] * dx + c.n[1] * dy + c.n[2] * dz;
    if (Math.abs(nd) < 1e-9) { if (no > c.d) return false; continue; }
    const t = (c.d - no) / nd;
    if (nd < 0) { if (t > enter) { enter = t; nx = c.n[0]; ny = c.n[1]; nz = c.n[2]; } } else if (t < exit) exit = t;
    if (enter >= exit) return false;
  }
  hit.t = enter; hit.nx = nx; hit.ny = ny; hit.nz = nz;
  return true;
}

/** Sample buffers of a picture of w x h pixels with ss x ss samples per pixel. Reuse one with clear(). */
function createBuffer(w, h, ss) {
  const n = w * ss * h * ss;
  return { w, h, ss, W: w * ss, H: h * ss, depth: new Float32Array(n).fill(-Infinity), id: new Int16Array(n).fill(-1), nx: new Float32Array(n), ny: new Float32Array(n), nz: new Float32Array(n) };
}

/** Empty the pixels x0..x1, y0..y1 of the buffer. */
function clear(buf, box) {
  for (let y = box.y0 * buf.ss; y < (box.y1 + 1) * buf.ss; y++) {
    const a = y * buf.W + box.x0 * buf.ss, b = y * buf.W + (box.x1 + 1) * buf.ss;
    buf.depth.fill(-Infinity, a, b); buf.id.fill(-1, a, b);
  }
}

/**
 * Draw solids into the buffer. Each one is { solid, pos, rot } in model space.
 * view: { matrix: camera(), scale: pixels per unit, x, y: pixel where the model origin is drawn }
 * buffer.id gets the index of the solid in the list.
 * Returns the pixels that were drawn, { x0, y0, x1, y1 } (x1 < x0 when nothing is visible).
 */
function draw(buf, list, view) {
  const { matrix: M, scale } = view, ss = buf.ss, step = 1 / (scale * ss);
  const bounds = { x0: buf.W, y0: buf.H, x1: -1, y1: -1 };
  for (let i = 0; i < list.length; i++) {
    const it = list[i], R = mul(M, it.rot), C = apply(M, it.pos);
    const ex = reach(it.solid, R[0], R[1], R[2]), ey = reach(it.solid, R[3], R[4], R[5]);
    const sx0 = Math.max(0, Math.floor((view.x + (C[0] + ex[0]) * scale) * ss) - 1), sx1 = Math.min(buf.W - 1, Math.ceil((view.x + (C[0] + ex[1]) * scale) * ss));
    const sy0 = Math.max(0, Math.floor((view.y - (C[1] + ey[1]) * scale) * ss) - 1), sy1 = Math.min(buf.H - 1, Math.ceil((view.y - (C[1] + ey[0]) * scale) * ss));
    // rays go along -z of the camera; rows of the inverse rotation are the columns of R
    const dx = -R[6], dy = -R[7], dz = -R[8];
    for (let sy = sy0; sy <= sy1; sy++) {
      const cy = (view.y - (sy + 0.5) / ss) * (1 / scale) - C[1];
      for (let sx = sx0; sx <= sx1; sx++) {
        const cx = (sx + 0.5) * step - view.x / scale - C[0];
        if (!intersect(it.solid, R[0] * cx + R[3] * cy, R[1] * cx + R[4] * cy, R[2] * cx + R[5] * cy, dx, dy, dz)) continue;
        if (sx < bounds.x0) bounds.x0 = sx;
        if (sx > bounds.x1) bounds.x1 = sx;
        if (sy < bounds.y0) bounds.y0 = sy;
        if (sy > bounds.y1) bounds.y1 = sy;
        const depth = C[2] - hit.t, k = sy * buf.W + sx;
        if (depth <= buf.depth[k]) continue;
        const nx = R[0] * hit.nx + R[1] * hit.ny + R[2] * hit.nz, ny = R[3] * hit.nx + R[4] * hit.ny + R[5] * hit.nz, nz = R[6] * hit.nx + R[7] * hit.ny + R[8] * hit.nz;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        buf.depth[k] = depth; buf.id[k] = i;
        buf.nx[k] = nx / len; buf.ny[k] = ny / len; buf.nz[k] = nz / len;
      }
    }
  }
  for (const k of Object.keys(bounds)) bounds[k] = Math.floor(bounds[k] / ss);
  return bounds;
}

return { IDENTITY, mul, apply, add, rotX, rotY, rotZ, euler, camera, solid, intersect, hit, reach, createBuffer, clear, draw };
});
