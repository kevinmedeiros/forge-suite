"""Procedural mesh texturing engine with 3D multi-octave noise, all-direction contact AO,
convex edge wear, directional gradients, UV atlas packing, and optional external PBR binding."""

from __future__ import annotations

import math
import re
import warnings
from dataclasses import dataclass, field
from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
import trimesh

from .builder import AssetModel, Part


RGB = tuple[int, int, int]


def parse_color(color: str | Sequence[int | float]) -> np.ndarray:
    """Parse hex '#RRGGBB' or RGB sequence (0-255 or 0-1) into float32 array in [0, 1]."""
    if isinstance(color, str):
        s = color.strip().lstrip("#")
        if len(s) == 3:
            s = "".join(c * 2 for c in s)
        if not re.fullmatch("[0-9a-fA-F]{6}", s):
            raise ValueError(f"Invalid hex color: {color!r}")
        r, g, b = int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)
        return np.array([r / 255.0, g / 255.0, b / 255.0], dtype=np.float32)
    arr = np.asarray(color, dtype=np.float32)
    if arr.shape != (3,):
        raise ValueError(f"Expected 3-channel RGB color, got {color!r}")
    if np.max(arr) > 1.0:
        arr = arr / 255.0
    return np.clip(arr, 0.0, 1.0)


@dataclass
class PBRTextureBinding:
    """Optional external albedo map tiled cleanly over box/triplanar UVs (never front-projected).

    Roughness and normal maps are not baked yet: setting them only warns. Use MaterialSpec.roughness and
    MaterialSpec.metallic for the surface response.
    """

    albedo_path: str | Path | None = None
    roughness_path: str | Path | None = None
    normal_path: str | Path | None = None
    uv_tile: tuple[float, float] = (1.0, 1.0)

    def __post_init__(self) -> None:
        ignored = [name for name in ("roughness_path", "normal_path") if getattr(self, name) is not None]
        if ignored:
            warnings.warn(
                f"PBRTextureBinding: {' and '.join(ignored)} not supported yet and ignored; "
                "only albedo_path is used",
                stacklevel=3,
            )


PATTERNS = ("solid", "stone", "wood", "metal", "gold", "slime", "dirt", "fabric")


@dataclass
class MaterialSpec:
    material_id: str
    base_color: str | Sequence[int | float] = "#8A8F99"
    secondary_color: str | Sequence[int | float] | None = None
    pattern: str = "stone"  # one of PATTERNS
    noise_scale: float = 4.0
    noise_strength: float = 0.22
    octaves: int = 3
    roughness: float = 0.75
    metallic: float = 0.0
    gradient_axis: str | None = "y"
    gradient_strength: float = 0.16
    gradient_bottom_color: str | Sequence[int | float] | None = None
    gradient_top_color: str | Sequence[int | float] | None = None
    edge_wear_strength: float = 0.18
    edge_wear_color: str | Sequence[int | float] | None = None
    seed: int = 42
    pbr_binding: PBRTextureBinding | None = None


@dataclass
class ContactAOConfig:
    enabled: bool = True
    radius: float = 0.28
    strength: float = 0.58
    sample_count: int = 9000
    k_neighbors: int = 24
    ground_ao_height: float = 0.14
    ground_ao_strength: float = 0.30
    seed: int = 1337


@dataclass
class BakedPart:
    part: Part
    mesh: trimesh.Trimesh  # Unwrapped world-space mesh with split UVs
    uvs: np.ndarray  # (V, 2) in [0, 1] atlas space


@dataclass
class BakedTextureSet:
    model_name: str
    parts: list[BakedPart]
    combined_mesh: trimesh.Trimesh
    combined_uvs: np.ndarray
    albedo_image: Image.Image
    ao_image: Image.Image
    atlas_size: int
    material_groups: dict[str, MaterialSpec] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Fast Vectorized 3D Value Noise / fBm (Pure NumPy, Deterministic by Seed)
# ---------------------------------------------------------------------------


def _hash3(ix: np.ndarray, iy: np.ndarray, iz: np.ndarray, seed: int) -> np.ndarray:
    """Fast deterministic integer 3D hash -> float32 in [0, 1]."""
    h = (
        ix.astype(np.int64) * 374761393
        + iy.astype(np.int64) * 668265263
        + iz.astype(np.int64) * 2147483647
        + int(seed) * 1274126177
    )
    h = (h ^ (h >> 13)) * 1274126177
    h = h ^ (h >> 16)
    return ((h & 0xFFFFFF).astype(np.float32)) / float(0xFFFFFF)


def value_noise_3d(pos: np.ndarray, seed: int = 42) -> np.ndarray:
    """Trilinearly interpolated 3D value noise for (N, 3) positions -> (N,) in [0, 1]."""
    p0 = np.floor(pos).astype(np.int64)
    f = (pos - p0).astype(np.float32)
    # Smoothstep
    u = f * f * (3.0 - 2.0 * f)
    ix, iy, iz = p0[:, 0], p0[:, 1], p0[:, 2]

    c000 = _hash3(ix, iy, iz, seed)
    c100 = _hash3(ix + 1, iy, iz, seed)
    c010 = _hash3(ix, iy + 1, iz, seed)
    c110 = _hash3(ix + 1, iy + 1, iz, seed)
    c001 = _hash3(ix, iy, iz + 1, seed)
    c101 = _hash3(ix + 1, iy, iz + 1, seed)
    c011 = _hash3(ix, iy + 1, iz + 1, seed)
    c111 = _hash3(ix + 1, iy + 1, iz + 1, seed)

    ux, uy, uz = u[:, 0], u[:, 1], u[:, 2]
    c00 = c000 * (1.0 - ux) + c100 * ux
    c10 = c010 * (1.0 - ux) + c110 * ux
    c01 = c001 * (1.0 - ux) + c101 * ux
    c11 = c011 * (1.0 - ux) + c111 * ux

    c0 = c00 * (1.0 - uy) + c10 * uy
    c1 = c01 * (1.0 - uy) + c11 * uy
    return c0 * (1.0 - uz) + c1 * uz


def fbm_3d(pos: np.ndarray, octaves: int = 3, seed: int = 42) -> np.ndarray:
    """Multi-octave 3D fBm noise -> (N,) in [0, 1]."""
    total = np.zeros(len(pos), dtype=np.float32)
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for o in range(max(1, int(octaves))):
        total += amp * value_noise_3d(pos * freq, seed=seed + o * 97)
        norm += amp
        amp *= 0.5
        freq *= 2.03
    return total / max(norm, 1e-6)


# ---------------------------------------------------------------------------
# Convex Edge Detection (per vertex convexity score for edge wear highlights)
# ---------------------------------------------------------------------------


def _compute_vertex_convexity(mesh: trimesh.Trimesh) -> np.ndarray:
    """Return per-vertex convexity score in [0, 1] for sharp convex edges."""
    n_verts = len(mesh.vertices)
    scores = np.zeros(n_verts, dtype=np.float32)
    if len(mesh.faces) < 2:
        return scores

    adj = mesh.face_adjacency
    if len(adj) == 0:
        return scores

    edges = mesh.face_adjacency_edges
    angles = mesh.face_adjacency_angles
    convex = mesh.face_adjacency_convex

    # Sharp convex edges (> ~25 degrees)
    threshold = math.radians(24.0)
    mask = convex & (angles > threshold)
    if not np.any(mask):
        return scores

    sharp_edges = edges[mask]
    sharp_strength = np.clip((angles[mask] - threshold) / (math.pi * 0.45), 0.0, 1.0).astype(np.float32)

    for (v0, v1), s in zip(sharp_edges, sharp_strength):
        if s > scores[v0]:
            scores[v0] = s
        if s > scores[v1]:
            scores[v1] = s
    return scores


# ---------------------------------------------------------------------------
# 6-Direction Box UV Island Splitting & Shelf Atlas Packing
# ---------------------------------------------------------------------------


@dataclass
class _UVIsland:
    part_idx: int
    face_indices: np.ndarray  # indices into part mesh faces
    local_uv: np.ndarray  # (F_island, 3, 2) normalized to [0, w] x [0, h]
    width: float
    height: float
    atlas_x: float = 0.0
    atlas_y: float = 0.0
    atlas_w: float = 0.0
    atlas_h: float = 0.0


def _uv_overlap(a: np.ndarray, b: np.ndarray, eps: float) -> np.ndarray:
    """(A, B) bool matrix: do UV triangles a (A, 3, 2) and b (B, 3, 2) share area? Touching edges do not count."""
    a_min, a_max = a.min(axis=1), a.max(axis=1)
    b_min, b_max = b.min(axis=1), b.max(axis=1)
    out = np.zeros((len(a), len(b)), dtype=bool)
    chunk = 256  # keeps the pairwise bounding-box test small on dense meshes
    for start in range(0, len(a), chunk):
        s = slice(start, start + chunk)
        near = np.all(np.minimum(a_max[s, None], b_max[None]) - np.maximum(a_min[s, None], b_min[None]) > eps, axis=2)
        ia, ib = np.nonzero(near)
        if len(ia) == 0:
            continue
        ta, tb = a[start + ia], b[ib]
        # Separating axis test: the triangles overlap unless some edge normal separates them
        hit = np.ones(len(ia), dtype=bool)
        for tri in (ta, tb):
            for k in range(3):
                edge = tri[:, (k + 1) % 3] - tri[:, k]
                axis = np.stack([-edge[:, 1], edge[:, 0]], axis=1)
                axis /= np.maximum(np.linalg.norm(axis, axis=1, keepdims=True), 1e-12)
                pa = np.einsum("nij,nj->ni", ta, axis)
                pb = np.einsum("nij,nj->ni", tb, axis)
                hit &= np.minimum(pa.max(axis=1), pb.max(axis=1)) - np.maximum(pa.min(axis=1), pb.min(axis=1)) > eps
        out[start + ia[hit], ib[hit]] = True
    return out


def _separate_stacked_faces(mesh: trimesh.Trimesh, f_idx: np.ndarray, uv: np.ndarray) -> list[np.ndarray]:
    """Group the faces of one projection direction so that no group covers the same UV area twice.

    Returns arrays of positions into f_idx. Faces that do not overlap stay together in a single group; stacked
    surfaces (table top and base, both walls of a U profile) are kept whole and moved to separate groups.
    """
    eps = 1e-6 * max(float(np.ptp(uv.reshape(-1, 2), axis=0).max()), 1e-6)
    overlap = _uv_overlap(uv, uv, eps)
    np.fill_diagonal(overlap, False)
    if not overlap.any():
        return [np.arange(len(f_idx))]

    local = np.full(len(mesh.faces), -1, dtype=np.int64)
    local[f_idx] = np.arange(len(f_idx))
    adj = local[np.asarray(mesh.face_adjacency, dtype=np.int64).reshape(-1, 2)]
    adj = adj[np.all(adj >= 0, axis=1)]
    surfaces = trimesh.graph.connected_components(adj, nodes=np.arange(len(f_idx)), min_len=1)
    pieces: list[np.ndarray] = []
    for surface in sorted((np.sort(c) for c in surfaces), key=lambda c: int(c[0])):
        if overlap[np.ix_(surface, surface)].any():  # a surface that passes over itself, e.g. a spiral ramp
            pieces.extend(surface[:, None])
        else:
            pieces.append(surface)

    groups: list[np.ndarray] = []
    for piece in pieces:
        for g, members in enumerate(groups):
            if not overlap[np.ix_(piece, members)].any():
                groups[g] = np.concatenate([members, piece])
                break
        else:
            groups.append(piece)
    return [np.sort(g) for g in groups]


def _split_part_into_islands(part_idx: int, mesh: trimesh.Trimesh) -> list[_UVIsland]:
    """Split a part's faces into directional box-projection islands (+X,-X,+Y,-Y,+Z,-Z).

    A direction gets more than one island only when some of its surfaces would overlap in the projection.
    """
    verts = np.asarray(mesh.vertices, dtype=np.float64)
    faces = np.asarray(mesh.faces, dtype=np.int64)
    normals = np.asarray(mesh.face_normals, dtype=np.float64)

    abs_n = np.abs(normals)
    dom = np.argmax(abs_n, axis=1)  # 0, 1, 2
    sign = np.where(normals[np.arange(len(faces)), dom] >= 0, 0, 1)
    bucket = dom * 2 + sign  # 0..5

    islands: list[_UVIsland] = []
    for b in range(6):
        f_idx = np.where(bucket == b)[0]
        if len(f_idx) == 0:
            continue
        tri_v = verts[faces[f_idx]]  # (K, 3, 3)
        axis = b // 2
        uv = np.zeros((len(f_idx), 3, 2), dtype=np.float64)
        if axis == 0:  # X -> (Z, Y)
            uv[:, :, 0] = tri_v[:, :, 2]
            uv[:, :, 1] = tri_v[:, :, 1]
        elif axis == 1:  # Y -> (X, Z)
            uv[:, :, 0] = tri_v[:, :, 0]
            uv[:, :, 1] = tri_v[:, :, 2]
        else:  # Z -> (X, Y)
            uv[:, :, 0] = tri_v[:, :, 0]
            uv[:, :, 1] = tri_v[:, :, 1]

        for sel in _separate_stacked_faces(mesh, f_idx, uv):
            isl_uv = uv[sel]
            uv_min = isl_uv.reshape(-1, 2).min(axis=0)
            uv_max = isl_uv.reshape(-1, 2).max(axis=0)
            isl_uv = isl_uv - uv_min
            w = max(float(uv_max[0] - uv_min[0]), 1e-4)
            h = max(float(uv_max[1] - uv_min[1]), 1e-4)
            islands.append(_UVIsland(part_idx=part_idx, face_indices=f_idx[sel], local_uv=isl_uv, width=w, height=h))
    return islands


def _pack_islands_into_atlas(islands: list[_UVIsland], atlas_size: int, pad_px: int = 4) -> None:
    """Pack UV islands into [0, 1] x [0, 1] preserving uniform world-space texel density."""
    if not islands:
        return

    # Sort tallest first for compact shelf packing
    order = sorted(range(len(islands)), key=lambda i: max(islands[i].height, islands[i].width), reverse=True)
    pad = pad_px / float(atlas_size)

    def try_pack(scale: float) -> tuple[bool, list[tuple[float, float, float, float]]]:
        placements: list[tuple[float, float, float, float]] = [(0.0, 0.0, 0.0, 0.0)] * len(islands)
        cur_x = pad
        cur_y = pad
        row_h = 0.0
        for idx in order:
            isl = islands[idx]
            w = max(isl.width * scale, 4.0 / atlas_size)
            h = max(isl.height * scale, 4.0 / atlas_size)
            if w + 2 * pad > 1.0 or h + 2 * pad > 1.0:
                return False, placements
            if cur_x + w + pad > 1.0:
                cur_x = pad
                cur_y += row_h + pad
                row_h = 0.0
            if cur_y + h + pad > 1.0:
                return False, placements
            placements[idx] = (cur_x, cur_y, w, h)
            cur_x += w + pad
            row_h = max(row_h, h)
        return True, placements

    # Binary search for the largest uniform scale that fits in [0, 1]^2
    total_area = sum(isl.width * isl.height for isl in islands)
    hi = 1.0 / max(math.sqrt(total_area), 1e-4) * 1.4
    lo = 1e-4
    best_placements: list[tuple[float, float, float, float]] | None = None

    for _ in range(28):
        mid = 0.5 * (lo + hi)
        ok, pl = try_pack(mid)
        if ok:
            best_placements = pl
            lo = mid
        else:
            hi = mid

    if best_placements is None:
        # Fallback grid packing
        cols = max(1, math.ceil(math.sqrt(len(islands))))
        rows = max(1, math.ceil(len(islands) / cols))
        cell_w = (1.0 - pad * (cols + 1)) / cols
        cell_h = (1.0 - pad * (rows + 1)) / rows
        for k, idx in enumerate(order):
            r, c = divmod(k, cols)
            isl = islands[idx]
            s = min(cell_w / max(isl.width, 1e-4), cell_h / max(isl.height, 1e-4))
            isl.atlas_x = pad + c * (cell_w + pad)
            isl.atlas_y = pad + r * (cell_h + pad)
            isl.atlas_w = isl.width * s
            isl.atlas_h = isl.height * s
        return

    for idx, (ax, ay, aw, ah) in enumerate(best_placements):
        isl = islands[idx]
        isl.atlas_x = ax
        isl.atlas_y = ay
        isl.atlas_w = aw
        isl.atlas_h = ah


# ---------------------------------------------------------------------------
# Procedural Material Shading per Texel
# ---------------------------------------------------------------------------


def _evaluate_material(
    spec: MaterialSpec,
    pos: np.ndarray,
    normal: np.ndarray,
    convexity: np.ndarray,
    model_bounds: np.ndarray,
) -> np.ndarray:
    """Evaluate procedural RGB albedo in [0, 1] for (N, 3) world positions."""
    n = len(pos)
    base = parse_color(spec.base_color)
    if spec.secondary_color is not None:
        sec = parse_color(spec.secondary_color)
    else:
        sec = np.clip(base * 0.72, 0.0, 1.0)

    col = np.broadcast_to(base, (n, 3)).copy()
    p = pos.astype(np.float32) * float(spec.noise_scale)
    pat = spec.pattern.lower()

    if pat == "solid":
        noise = fbm_3d(p, octaves=max(1, spec.octaves - 1), seed=spec.seed)
        delta = (noise - 0.5) * float(spec.noise_strength) * 0.5
        col = np.clip(col + delta[:, None], 0.0, 1.0)

    elif pat == "stone":
        macro = fbm_3d(p * 0.8, octaves=spec.octaves, seed=spec.seed)
        speckle = value_noise_3d(p * 4.5, seed=spec.seed + 313)
        # Subtle stone cracks / mortar streaks
        vein = np.abs(fbm_3d(p * 1.6, octaves=2, seed=spec.seed + 701) - 0.5)
        crack = np.clip(1.0 - vein * 14.0, 0.0, 1.0)
        mix_t = np.clip(macro * 0.7 + speckle * 0.3, 0.0, 1.0) * float(spec.noise_strength) * 2.2
        mix_t = np.clip(mix_t, 0.0, 0.85)
        col = col * (1.0 - mix_t[:, None]) + sec * mix_t[:, None]
        col *= (1.0 - crack[:, None] * float(spec.noise_strength) * 0.9)

    elif pat == "wood":
        # Stretched directional wood grain along X/Z with ring ripples
        wp = p.copy()
        wp[:, 0] *= 0.28
        wp[:, 1] *= 2.4
        wp[:, 2] *= 0.45
        warp = fbm_3d(p * 0.7, octaves=2, seed=spec.seed + 55) * 1.6
        rings = np.sin((wp[:, 1] + warp) * 5.2) * 0.5 + 0.5
        fine = value_noise_3d(wp * 3.0, seed=spec.seed + 211)
        grain = np.clip(rings * 0.75 + fine * 0.25, 0.0, 1.0)
        mix_t = grain * float(spec.noise_strength) * 2.4
        mix_t = np.clip(mix_t, 0.0, 0.9)
        col = col * (1.0 - mix_t[:, None]) + sec * mix_t[:, None]

    elif pat in ("metal", "gold"):
        # Anisotropic brushed scratches + subtle hammered patina
        bp = p.copy()
        bp[:, 0] *= 0.35
        bp[:, 1] *= 4.0
        bp[:, 2] *= 0.35
        brush = fbm_3d(bp, octaves=spec.octaves, seed=spec.seed)
        patina = fbm_3d(p * 0.9, octaves=2, seed=spec.seed + 419)
        mix_t = np.clip((brush * 0.65 + patina * 0.35) * float(spec.noise_strength) * 2.0, 0.0, 0.8)
        col = col * (1.0 - mix_t[:, None]) + sec * mix_t[:, None]
        # Subtle upward metallic sheen
        up = np.clip(normal[:, 1] * 0.5 + 0.5, 0.0, 1.0)
        sheen = 0.92 + 0.16 * up
        col = np.clip(col * sheen[:, None], 0.0, 1.0)

    elif pat == "slime":
        blobs = fbm_3d(p * 0.9, octaves=spec.octaves, seed=spec.seed)
        bubbles = value_noise_3d(p * 3.2, seed=spec.seed + 919)
        bubble_hi = np.clip((bubbles - 0.74) * 4.0, 0.0, 1.0)
        mix_t = np.clip(blobs * float(spec.noise_strength) * 2.2, 0.0, 0.8)
        col = col * (1.0 - mix_t[:, None]) + sec * mix_t[:, None]
        col = np.clip(col + bubble_hi[:, None] * 0.22, 0.0, 1.0)

    elif pat == "fabric":
        weave = (np.sin(p[:, 0] * 14.0) * np.sin(p[:, 1] * 14.0) + np.sin(p[:, 2] * 14.0) * np.sin(p[:, 1] * 14.0)) * 0.25 + 0.5
        wear = fbm_3d(p * 0.9, octaves=spec.octaves, seed=spec.seed)
        mix_t = np.clip((weave * 0.4 + wear * 0.6) * float(spec.noise_strength) * 2.0, 0.0, 0.8)
        col = col * (1.0 - mix_t[:, None]) + sec * mix_t[:, None]

    else:  # dirt / generic organic grime
        mottle = fbm_3d(p, octaves=spec.octaves, seed=spec.seed)
        grit = value_noise_3d(p * 5.0, seed=spec.seed + 109)
        mix_t = np.clip((mottle * 0.75 + grit * 0.25) * float(spec.noise_strength) * 2.3, 0.0, 0.85)
        col = col * (1.0 - mix_t[:, None]) + sec * mix_t[:, None]

    # Directional / vertical gradient
    if spec.gradient_axis in ("x", "y", "z") and spec.gradient_strength > 0:
        ax = {"x": 0, "y": 1, "z": 2}[spec.gradient_axis]
        bmin, bmax = float(model_bounds[0, ax]), float(model_bounds[1, ax])
        span = max(bmax - bmin, 1e-4)
        t = np.clip((pos[:, ax] - bmin) / span, 0.0, 1.0).astype(np.float32)
        if spec.gradient_bottom_color is not None and spec.gradient_top_color is not None:
            c0 = parse_color(spec.gradient_bottom_color)
            c1 = parse_color(spec.gradient_top_color)
            grad_col = c0 * (1.0 - t[:, None]) + c1 * t[:, None]
            s = float(np.clip(spec.gradient_strength, 0.0, 1.0))
            col = col * (1.0 - s) + grad_col * s
        else:
            # Classic stylized shading: subtly darker at bottom, brighter at top
            s = float(spec.gradient_strength)
            factor = (1.0 - s * 0.65) + t * (s * 1.25)
            col = np.clip(col * factor[:, None], 0.0, 1.0)

    # Convex edge wear / highlight
    if spec.edge_wear_strength > 0 and np.any(convexity > 0.01):
        wear_col = (
            parse_color(spec.edge_wear_color)
            if spec.edge_wear_color is not None
            else np.clip(base * 1.38 + 0.14, 0.0, 1.0)
        )
        w = np.clip(convexity * float(spec.edge_wear_strength), 0.0, 0.75)
        col = col * (1.0 - w[:, None]) + wear_col * w[:, None]

    return np.clip(col, 0.0, 1.0)


# ---------------------------------------------------------------------------
# All-Direction Contact Shadow / Ambient Occlusion Solver
# ---------------------------------------------------------------------------


def _compute_all_direction_contact_ao(
    texel_pos: np.ndarray,
    texel_norm: np.ndarray,
    texel_part_idx: np.ndarray,
    flat_parts: list[tuple[Part, trimesh.Trimesh]],
    ao_cfg: ContactAOConfig,
) -> np.ndarray:
    """Compute proximity/contact AO in ALL 3D directions using surface-sample cKDTree.

    Returns array of shape (N,) in [1 - strength, 1.0] where 1.0 = unoccluded and lower = darker shadow.
    """
    n = len(texel_pos)
    if not ao_cfg.enabled or n == 0:
        return np.ones(n, dtype=np.float32)

    rng = np.random.default_rng(ao_cfg.seed)
    areas = np.array([max(float(m.area), 1e-6) for _, m in flat_parts], dtype=np.float64)
    total_area = float(np.sum(areas))
    if total_area <= 1e-9:
        return np.ones(n, dtype=np.float32)

    sample_pts_list = []
    sample_part_list = []
    for p_idx, (_, mesh) in enumerate(flat_parts):
        k_pts = max(64, int(round(ao_cfg.sample_count * (areas[p_idx] / total_area))))
        # Deterministic sampling via area-weighted face choice
        tri_areas = np.asarray(mesh.area_faces, dtype=np.float64)
        a_sum = float(np.sum(tri_areas))
        if a_sum <= 1e-12:
            continue
        probs = tri_areas / a_sum
        face_ids = rng.choice(len(mesh.faces), size=k_pts, p=probs)
        r1 = np.sqrt(rng.random(k_pts))
        r2 = rng.random(k_pts)
        v = mesh.vertices[mesh.faces[face_ids]]
        pts = (1.0 - r1)[:, None] * v[:, 0] + (r1 * (1.0 - r2))[:, None] * v[:, 1] + (r1 * r2)[:, None] * v[:, 2]
        sample_pts_list.append(pts.astype(np.float32))
        sample_part_list.append(np.full(k_pts, p_idx, dtype=np.int32))

    if not sample_pts_list:
        return np.ones(n, dtype=np.float32)

    sample_pts = np.vstack(sample_pts_list)
    sample_parts = np.concatenate(sample_part_list)
    tree = cKDTree(sample_pts)

    k = min(int(ao_cfg.k_neighbors), len(sample_pts))
    radius = float(ao_cfg.radius)

    # Query in chunks to keep peak memory compact
    occ = np.zeros(n, dtype=np.float32)
    chunk = 32768
    for start in range(0, n, chunk):
        end = min(n, start + chunk)
        P = texel_pos[start:end]  # (C, 3)
        N = texel_norm[start:end]  # (C, 3)
        PID = texel_part_idx[start:end]  # (C,)

        dists, idxs = tree.query(P, k=k, distance_upper_bound=radius)
        if k == 1:
            dists = dists[:, None]
            idxs = idxs[:, None]

        valid = np.isfinite(dists) & (dists > 1e-5) & (idxs < len(sample_pts))
        safe_idxs = np.where(valid, idxs, 0)
        Q = sample_pts[safe_idxs]  # (C, K, 3)
        Q_part = sample_parts[safe_idxs]  # (C, K)

        d = Q - P[:, None, :]
        inv_r = 1.0 / np.maximum(dists, 1e-5)
        d_hat = d * inv_r[:, :, None]

        # Cosine with surface normal (works in ALL 3D directions: +X, -X, +Y, -Y, +Z, -Z, diagonal)
        cos_theta = np.sum(d_hat * N[:, None, :], axis=2)

        # Same-part occlusion requires sample to be genuinely in front of the plane (avoids coplanar self-shadowing)
        # Cross-part contact occlusion triggers even near-tangent when two parts touch/intersect!
        is_other_part = Q_part != PID[:, None]
        falloff = np.clip(1.0 - dists / radius, 0.0, 1.0) ** 2

        hemi_weight = np.clip((cos_theta - 0.10) / 0.90, 0.0, 1.0)
        cross_contact = np.where(is_other_part & (cos_theta > -0.15), np.clip(1.0 - dists / (radius * 0.55), 0.0, 1.0) * 0.85, 0.0)
        w = np.where(valid, falloff * np.maximum(hemi_weight, cross_contact), 0.0)

        # Average contribution normalized by k
        raw = np.sum(w, axis=1) / max(float(k) * 0.22, 1.0)
        occ[start:end] = raw

    # Smooth saturation curve
    ao = 1.0 - float(ao_cfg.strength) * (1.0 - np.exp(-occ * 2.2))

    # Optional subtle ground contact shadow near y=0
    if ao_cfg.ground_ao_height > 0 and ao_cfg.ground_ao_strength > 0:
        gh = float(ao_cfg.ground_ao_height)
        g_factor = np.clip(1.0 - texel_pos[:, 1] / gh, 0.0, 1.0) ** 2
        # Stronger on side/downward-facing surfaces near the floor, gentle on upward-facing tops
        dir_weight = np.clip(1.0 - np.maximum(texel_norm[:, 1], 0.0) * 0.65, 0.25, 1.0)
        ao *= 1.0 - float(ao_cfg.ground_ao_strength) * g_factor * dir_weight

    return np.clip(ao, max(0.15, 1.0 - float(ao_cfg.strength) - 0.15), 1.0).astype(np.float32)


# ---------------------------------------------------------------------------
# UV Atlas Triangle Rasterization & Texel Dilation
# ---------------------------------------------------------------------------


def _dilate_atlas(img: np.ndarray, mask: np.ndarray, iterations: int = 3) -> np.ndarray:
    """Bleed valid island texels outward into padding pixels to prevent UV seam bleeding."""
    out = img.copy()
    filled = mask.copy()
    h, w = filled.shape
    for _ in range(iterations):
        # 4-connected neighbor average for empty pixels adjacent to filled pixels
        acc = np.zeros_like(out)
        cnt = np.zeros((h, w), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            y0_s, y1_s = max(0, -dy), min(h, h - dy)
            x0_s, x1_s = max(0, -dx), min(w, w - dx)
            y0_d, y1_d = max(0, dy), min(h, h + dy)
            x0_d, x1_d = max(0, dx), min(w, w + dx)
            m = filled[y0_s:y1_s, x0_s:x1_s]
            acc[y0_d:y1_d, x0_d:x1_d] += out[y0_s:y1_s, x0_s:x1_s] * m[..., None]
            cnt[y0_d:y1_d, x0_d:x1_d] += m.astype(np.float32)
        update = (~filled) & (cnt > 0)
        if not np.any(update):
            break
        out[update] = acc[update] / cnt[update, None]
        filled[update] = True
    return out


def _sample_external_pbr_albedo(binding: PBRTextureBinding, uv: np.ndarray) -> np.ndarray:
    """Sample an external PBR albedo image cleanly using tiled box/triplanar UVs."""
    img = Image.open(binding.albedo_path).convert("RGB")
    arr = np.asarray(img, dtype=np.float32) / 255.0
    th, tw = arr.shape[:2]
    u = np.mod(uv[:, 0] * float(binding.uv_tile[0]), 1.0)
    v = np.mod(uv[:, 1] * float(binding.uv_tile[1]), 1.0)
    px = np.clip((u * (tw - 1)).astype(np.int32), 0, tw - 1)
    py = np.clip(((1.0 - v) * (th - 1)).astype(np.int32), 0, th - 1)
    return arr[py, px]


# ---------------------------------------------------------------------------
# Main Baking Entry Point
# ---------------------------------------------------------------------------


def bake_model_textures(
    model: AssetModel,
    atlas_size: int = 512,
    ao_config: ContactAOConfig | None = None,
) -> BakedTextureSet:
    """Unwrap all model parts into a clean non-overlapping UV atlas and bake procedural textures + contact AO."""
    ao_cfg = ao_config if ao_config is not None else ContactAOConfig()
    flat_parts = model.flatten_parts()
    if not flat_parts:
        raise ValueError("Cannot bake textures for an empty AssetModel")

    model_bounds = model.bounds()

    # 1. Split every part into 6-direction non-overlapping UV islands
    all_islands: list[_UVIsland] = []
    part_islands: list[list[_UVIsland]] = [[] for _ in flat_parts]
    part_convexity: list[np.ndarray] = []

    for p_idx, (part, mesh) in enumerate(flat_parts):
        part_convexity.append(_compute_vertex_convexity(mesh))
        isls = _split_part_into_islands(p_idx, mesh)
        part_islands[p_idx] = isls
        all_islands.extend(isls)

    # 2. Pack islands into [0, 1]^2 atlas with padding
    _pack_islands_into_atlas(all_islands, atlas_size=atlas_size, pad_px=max(3, atlas_size // 128))

    # 3. Build unwrapped split-vertex meshes + per-texel G-buffer (world pos, normal, convexity, part_idx, local_uv)
    H = W = int(atlas_size)
    pos_buf = np.zeros((H, W, 3), dtype=np.float32)
    norm_buf = np.zeros((H, W, 3), dtype=np.float32)
    conv_buf = np.zeros((H, W), dtype=np.float32)
    part_buf = np.full((H, W), -1, dtype=np.int32)
    local_uv_buf = np.zeros((H, W, 2), dtype=np.float32)
    filled_mask = np.zeros((H, W), dtype=bool)

    baked_parts: list[BakedPart] = []

    for p_idx, (part, mesh) in enumerate(flat_parts):
        verts = np.asarray(mesh.vertices, dtype=np.float64)
        faces = np.asarray(mesh.faces, dtype=np.int64)
        f_normals = np.asarray(mesh.face_normals, dtype=np.float64)
        v_conv = part_convexity[p_idx]

        out_verts_list = []
        out_uvs_list = []
        tri_count = 0

        for isl in part_islands[p_idx]:
            f_ids = isl.face_indices
            tri_v = verts[faces[f_ids]]  # (K, 3, 3)
            tri_c = v_conv[faces[f_ids]]  # (K, 3)
            tri_n = f_normals[f_ids]  # (K, 3)

            # Map local UV [0, width] x [0, height] into atlas [atlas_x, atlas_x + atlas_w]
            u_norm = isl.local_uv[:, :, 0] / max(isl.width, 1e-6)
            v_norm = isl.local_uv[:, :, 1] / max(isl.height, 1e-6)
            atlas_u = isl.atlas_x + u_norm * isl.atlas_w
            atlas_v = isl.atlas_y + v_norm * isl.atlas_h
            tri_uv = np.stack([atlas_u, atlas_v], axis=2)  # (K, 3, 2)

            out_verts_list.append(tri_v.reshape(-1, 3))
            out_uvs_list.append(tri_uv.reshape(-1, 2))
            tri_count += len(f_ids)

            # Rasterize each triangle into the atlas G-buffer (Note: image row 0 = v=1, row H-1 = v=0)
            px_u = tri_uv[:, :, 0] * (W - 1)
            px_v = (1.0 - tri_uv[:, :, 1]) * (H - 1)

            for k in range(len(f_ids)):
                x0, y0 = px_u[k, 0], px_v[k, 0]
                x1, y1 = px_u[k, 1], px_v[k, 1]
                x2, y2 = px_u[k, 2], px_v[k, 2]

                min_x = max(0, int(math.floor(min(x0, x1, x2))))
                max_x = min(W - 1, int(math.ceil(max(x0, x1, x2))))
                min_y = max(0, int(math.floor(min(y0, y1, y2))))
                max_y = min(H - 1, int(math.ceil(max(y0, y1, y2))))
                if min_x > max_x or min_y > max_y:
                    continue

                denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
                if abs(denom) < 1e-9:
                    continue
                inv_d = 1.0 / denom

                xs = np.arange(min_x, max_x + 1, dtype=np.float32) + 0.5
                ys = np.arange(min_y, max_y + 1, dtype=np.float32) + 0.5
                gx, gy = np.meshgrid(xs, ys)

                w0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) * inv_d
                w1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) * inv_d
                w2 = 1.0 - w0 - w1

                inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
                if not np.any(inside):
                    continue

                # Clamp weights slightly for clean edge interpolation
                bw0 = np.clip(w0[inside], 0.0, 1.0)
                bw1 = np.clip(w1[inside], 0.0, 1.0)
                bw2 = np.clip(w2[inside], 0.0, 1.0)
                bsum = np.maximum(bw0 + bw1 + bw2, 1e-6)
                bw0, bw1, bw2 = bw0 / bsum, bw1 / bsum, bw2 / bsum

                vy_idx, vx_idx = np.where(inside)
                ay = min_y + vy_idx
                ax = min_x + vx_idx

                p3 = (
                    bw0[:, None] * tri_v[k, 0]
                    + bw1[:, None] * tri_v[k, 1]
                    + bw2[:, None] * tri_v[k, 2]
                )
                c_val = bw0 * tri_c[k, 0] + bw1 * tri_c[k, 1] + bw2 * tri_c[k, 2]
                luv = (
                    bw0[:, None] * isl.local_uv[k, 0]
                    + bw1[:, None] * isl.local_uv[k, 1]
                    + bw2[:, None] * isl.local_uv[k, 2]
                )

                pos_buf[ay, ax] = p3.astype(np.float32)
                norm_buf[ay, ax] = tri_n[k].astype(np.float32)
                conv_buf[ay, ax] = c_val.astype(np.float32)
                part_buf[ay, ax] = p_idx
                local_uv_buf[ay, ax] = luv.astype(np.float32)
                filled_mask[ay, ax] = True

        out_verts = np.vstack(out_verts_list)
        out_uvs = np.vstack(out_uvs_list)
        out_faces = np.arange(tri_count * 3, dtype=np.int64).reshape(tri_count, 3)
        unwrapped = trimesh.Trimesh(vertices=out_verts, faces=out_faces, process=False)
        baked_parts.append(BakedPart(part=part, mesh=unwrapped, uvs=out_uvs))

    # 4. Evaluate procedural materials & external PBR bindings for all filled texels
    albedo_buf = np.zeros((H, W, 3), dtype=np.float32)
    ao_buf = np.ones((H, W), dtype=np.float32)

    valid_ys, valid_xs = np.where(filled_mask)
    if len(valid_ys) > 0:
        t_pos = pos_buf[valid_ys, valid_xs]
        t_norm = norm_buf[valid_ys, valid_xs]
        t_conv = conv_buf[valid_ys, valid_xs]
        t_part = part_buf[valid_ys, valid_xs]
        t_luv = local_uv_buf[valid_ys, valid_xs]

        # Compute all-direction contact AO across entire assembled model
        ao_vals = _compute_all_direction_contact_ao(
            texel_pos=t_pos,
            texel_norm=t_norm,
            texel_part_idx=t_part,
            flat_parts=flat_parts,
            ao_cfg=ao_cfg,
        )
        ao_buf[valid_ys, valid_xs] = ao_vals

        # Shade by part material
        colors = np.zeros((len(valid_ys), 3), dtype=np.float32)
        for p_idx, (part, _) in enumerate(flat_parts):
            m = t_part == p_idx
            if not np.any(m):
                continue
            spec = model.materials.get(part.material_id, MaterialSpec(material_id=part.material_id))
            if spec.pbr_binding is not None and spec.pbr_binding.albedo_path is not None:
                c = _sample_external_pbr_albedo(spec.pbr_binding, t_luv[m])
            else:
                c = _evaluate_material(
                    spec=spec,
                    pos=t_pos[m],
                    normal=t_norm[m],
                    convexity=t_conv[m],
                    model_bounds=model_bounds,
                )
            colors[m] = c

        # Multiply albedo by baked all-direction contact AO
        colors = np.clip(colors * ao_vals[:, None], 0.0, 1.0)
        albedo_buf[valid_ys, valid_xs] = colors

    # 5. Dilate island edges to eliminate seam bleeding under mipmapping
    albedo_buf = _dilate_atlas(albedo_buf, filled_mask, iterations=4)
    ao_rgb = np.repeat(ao_buf[:, :, None], 3, axis=2)
    ao_rgb = _dilate_atlas(ao_rgb, filled_mask, iterations=4)

    albedo_img = Image.fromarray((np.clip(albedo_buf, 0.0, 1.0) * 255.0).astype(np.uint8), mode="RGB")
    ao_img = Image.fromarray((np.clip(ao_rgb[:, :, 0], 0.0, 1.0) * 255.0).astype(np.uint8), mode="L")

    # 6. Combine unwrapped parts into one indexed mesh for preview & single-atlas GLB export
    comb_verts = np.vstack([bp.mesh.vertices for bp in baked_parts])
    comb_uvs = np.vstack([bp.uvs for bp in baked_parts])
    comb_faces = np.arange(len(comb_verts), dtype=np.int64).reshape(-1, 3)
    combined_mesh = trimesh.Trimesh(vertices=comb_verts, faces=comb_faces, process=False)

    return BakedTextureSet(
        model_name=model.name,
        parts=baked_parts,
        combined_mesh=combined_mesh,
        combined_uvs=comb_uvs,
        albedo_image=albedo_img,
        ao_image=ao_img,
        atlas_size=atlas_size,
        material_groups=dict(model.materials),
    )
