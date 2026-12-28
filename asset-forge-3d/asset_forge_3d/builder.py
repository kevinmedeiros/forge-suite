"""Procedural 3D mesh builder with primitives, hierarchical groups/pivots, skeletons, and clean box UVs."""

from __future__ import annotations

import copy
import math
import re
from dataclasses import dataclass, field
from typing import Iterable, Mapping, Sequence

import numpy as np
import trimesh


Vec3 = tuple[float, float, float]


def _as_vec3(v: Sequence[float] | float) -> np.ndarray:
    if isinstance(v, (int, float)):
        return np.array([float(v), float(v), float(v)], dtype=np.float64)
    arr = np.asarray(v, dtype=np.float64)
    if arr.shape != (3,):
        raise ValueError(f"Expected 3D vector, got shape {arr.shape}")
    return arr


def _rotation_matrix_deg(rx: float, ry: float, rz: float) -> np.ndarray:
    """Euler XYZ rotation matrix (degrees) as 4x4 homogeneous transform."""
    ax, ay, az = math.radians(rx), math.radians(ry), math.radians(rz)
    cx, sx = math.cos(ax), math.sin(ax)
    cy, sy = math.cos(ay), math.sin(ay)
    cz, sz = math.cos(az), math.sin(az)

    Rx = np.array([[1, 0, 0, 0], [0, cx, -sx, 0], [0, sx, cx, 0], [0, 0, 0, 1]], dtype=np.float64)
    Ry = np.array([[cy, 0, sy, 0], [0, 1, 0, 0], [-sy, 0, cy, 0], [0, 0, 0, 1]], dtype=np.float64)
    Rz = np.array([[cz, -sz, 0, 0], [sz, cz, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], dtype=np.float64)
    return Rz @ Ry @ Rx


def _compose_transform(
    position: Sequence[float] = (0.0, 0.0, 0.0),
    rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
    scale: Sequence[float] = (1.0, 1.0, 1.0),
    pivot: Sequence[float] = (0.0, 0.0, 0.0),
) -> np.ndarray:
    """Compose T(pos) * T(pivot) * R * S * T(-pivot)."""
    px, py, pz = _as_vec3(position)
    vx, vy, vz = _as_vec3(pivot)
    sx, sy, sz = _as_vec3(scale)
    rx, ry, rz = _as_vec3(rotation_deg)

    T_pos = np.eye(4, dtype=np.float64)
    T_pos[:3, 3] = [px, py, pz]

    T_piv = np.eye(4, dtype=np.float64)
    T_piv[:3, 3] = [vx, vy, vz]

    T_neg_piv = np.eye(4, dtype=np.float64)
    T_neg_piv[:3, 3] = [-vx, -vy, -vz]

    R = _rotation_matrix_deg(rx, ry, rz)

    S = np.eye(4, dtype=np.float64)
    S[0, 0], S[1, 1], S[2, 2] = sx, sy, sz

    return T_pos @ T_piv @ R @ S @ T_neg_piv


def _ensure_outward_normals(mesh: trimesh.Trimesh) -> trimesh.Trimesh:
    mesh = mesh.copy()
    trimesh.repair.fix_normals(mesh)
    if mesh.is_volume and mesh.volume < 0:
        mesh.invert()
    return mesh


def _translate_mesh(mesh: trimesh.Trimesh, center: Sequence[float]) -> trimesh.Trimesh:
    c = _as_vec3(center)
    if np.any(c != 0):
        mesh.apply_translation(c)
    return mesh


# ---------------------------------------------------------------------------
# Primitives (Y-up coordinate system)
# ---------------------------------------------------------------------------


def make_box(
    size: Sequence[float] = (1.0, 1.0, 1.0),
    center: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.0,
) -> trimesh.Trimesh:
    """Create a box of dimensions (sx, sy, sz), optionally with chamfered bevels."""
    sx, sy, sz = _as_vec3(size)
    if sx <= 0 or sy <= 0 or sz <= 0:
        raise ValueError(f"Box size must be positive, got {size}")
    if bevel <= 0.0:
        mesh = trimesh.creation.box(extents=(sx, sy, sz))
        return _translate_mesh(mesh, center)

    b = min(float(bevel), sx * 0.45, sy * 0.45, sz * 0.45)
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    ix, iy, iz = hx - b, hy - b, hz - b

    pts = []
    for sx_sign in (-1.0, 1.0):
        for sy_sign in (-1.0, 1.0):
            for sz_sign in (-1.0, 1.0):
                pts.append([sx_sign * hx, sy_sign * iy, sz_sign * iz])
                pts.append([sx_sign * ix, sy_sign * hy, sz_sign * iz])
                pts.append([sx_sign * ix, sy_sign * iy, sz_sign * hz])
    mesh = trimesh.convex.convex_hull(np.array(pts, dtype=np.float64))
    mesh = _ensure_outward_normals(mesh)
    return _translate_mesh(mesh, center)


def make_tapered_box(
    bottom_size: Sequence[float] = (1.0, 1.0),
    top_size: Sequence[float] = (0.7, 0.7),
    height: float = 1.0,
    center: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.0,
) -> trimesh.Trimesh:
    """Create a tapered rectangular frustum centered at origin along Y."""
    bx, bz = float(bottom_size[0]) * 0.5, float(bottom_size[1]) * 0.5
    tx, tz = float(top_size[0]) * 0.5, float(top_size[1]) * 0.5
    hy = float(height) * 0.5
    if bx <= 0 or bz <= 0 or tx <= 0 or tz <= 0 or hy <= 0:
        raise ValueError("Tapered box dimensions must be positive")

    if bevel <= 0.0:
        verts = np.array(
            [
                [-bx, -hy, -bz],
                [bx, -hy, -bz],
                [bx, -hy, bz],
                [-bx, -hy, bz],
                [-tx, hy, -tz],
                [tx, hy, -tz],
                [tx, hy, tz],
                [-tx, hy, tz],
            ],
            dtype=np.float64,
        )
        faces = np.array(
            [
                [0, 1, 2], [0, 2, 3],
                [4, 6, 5], [4, 7, 6],
                [0, 5, 1], [0, 4, 5],
                [3, 2, 6], [3, 6, 7],
                [0, 3, 7], [0, 7, 4],
                [1, 5, 6], [1, 6, 2],
            ],
            dtype=np.int64,
        )
        mesh = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
        mesh = _ensure_outward_normals(mesh)
        return _translate_mesh(mesh, center)

    b = min(float(bevel), min(bx, bz, tx, tz, hy) * 0.6)
    pts = []
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            pts.append([sx * (bx - b), -hy, sz * (bz - b)])
            pts.append([sx * bx, -hy + b, sz * (bz - b)])
            pts.append([sx * (bx - b), -hy + b, sz * bz])
            pts.append([sx * (tx - b), hy, sz * (tz - b)])
            pts.append([sx * tx, hy - b, sz * (tz - b)])
            pts.append([sx * (tx - b), hy - b, sz * tz])
    mesh = trimesh.convex.convex_hull(np.array(pts, dtype=np.float64))
    mesh = _ensure_outward_normals(mesh)
    return _translate_mesh(mesh, center)


def make_cylinder(
    radius: float = 0.5,
    height: float = 1.0,
    sections: int = 16,
    top_radius: float | None = None,
    center: Sequence[float] = (0.0, 0.0, 0.0),
) -> trimesh.Trimesh:
    """Create a Y-aligned cylinder (or tapered frustum when top_radius is set)."""
    if radius <= 0 or height <= 0:
        raise ValueError("Cylinder radius and height must be positive")
    if top_radius is None or abs(top_radius - radius) < 1e-9:
        mesh = trimesh.creation.cylinder(radius=float(radius), height=float(height), sections=int(sections))
        mesh.apply_transform(_rotation_matrix_deg(90.0, 0.0, 0.0))
        return _translate_mesh(mesh, center)

    tr = float(top_radius)
    if tr <= 0:
        return make_cone(radius=radius, height=height, sections=sections, center=center)

    angles = np.linspace(0.0, 2.0 * math.pi, int(sections), endpoint=False)
    hy = float(height) * 0.5
    verts = []
    for a in angles:
        verts.append([radius * math.cos(a), -hy, radius * math.sin(a)])
    for a in angles:
        verts.append([tr * math.cos(a), hy, tr * math.sin(a)])
    verts.append([0.0, -hy, 0.0])
    verts.append([0.0, hy, 0.0])

    n = int(sections)
    bc, tc = 2 * n, 2 * n + 1
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, n + j])
        faces.append([i, n + j, n + i])
        faces.append([bc, j, i])
        faces.append([tc, n + i, n + j])

    mesh = trimesh.Trimesh(vertices=np.array(verts, dtype=np.float64), faces=np.array(faces, dtype=np.int64), process=False)
    mesh = _ensure_outward_normals(mesh)
    return _translate_mesh(mesh, center)


def make_cone(
    radius: float = 0.5,
    height: float = 1.0,
    sections: int = 16,
    center: Sequence[float] = (0.0, 0.0, 0.0),
) -> trimesh.Trimesh:
    """Create a Y-aligned cone centered vertically at origin (base at -h/2, apex at +h/2)."""
    if radius <= 0 or height <= 0:
        raise ValueError("Cone radius and height must be positive")
    mesh = trimesh.creation.cone(radius=float(radius), height=float(height), sections=int(sections))
    mesh.apply_translation([0.0, 0.0, -float(height) * 0.5])
    mesh.apply_transform(_rotation_matrix_deg(-90.0, 0.0, 0.0))
    mesh = _ensure_outward_normals(mesh)
    return _translate_mesh(mesh, center)


def make_sphere(
    radius: float = 0.5,
    subdivisions: int = 2,
    scale: Sequence[float] = (1.0, 1.0, 1.0),
    center: Sequence[float] = (0.0, 0.0, 0.0),
) -> trimesh.Trimesh:
    """Create an icosphere with optional non-uniform scale."""
    if radius <= 0:
        raise ValueError("Sphere radius must be positive")
    mesh = trimesh.creation.icosphere(subdivisions=int(subdivisions), radius=float(radius))
    sx, sy, sz = _as_vec3(scale)
    if (sx, sy, sz) != (1.0, 1.0, 1.0):
        S = np.diag([sx, sy, sz, 1.0])
        mesh.apply_transform(S)
    return _translate_mesh(mesh, center)


def make_capsule(
    radius: float = 0.25,
    height: float = 0.5,
    sections: int = 16,
    center: Sequence[float] = (0.0, 0.0, 0.0),
) -> trimesh.Trimesh:
    """Create a Y-aligned capsule (cylinder section of height + two hemispherical caps of radius)."""
    if radius <= 0 or height < 0:
        raise ValueError("Capsule radius must be positive and height non-negative")
    mesh = trimesh.creation.capsule(height=float(height), radius=float(radius), count=[max(6, sections // 2), int(sections)])
    bounds = mesh.bounds
    mid = (bounds[0] + bounds[1]) * 0.5
    mesh.apply_translation(-mid)
    mesh.apply_transform(_rotation_matrix_deg(90.0, 0.0, 0.0))
    mesh = _ensure_outward_normals(mesh)
    return _translate_mesh(mesh, center)


def make_prism(
    sides: int = 6,
    radius: float = 0.5,
    height: float = 1.0,
    center: Sequence[float] = (0.0, 0.0, 0.0),
) -> trimesh.Trimesh:
    """Create a regular N-sided Y-aligned prism."""
    if sides < 3:
        raise ValueError("Prism must have at least 3 sides")
    return make_cylinder(radius=radius, height=height, sections=int(sides), center=center)


def _polygon_signed_area(pts: list[tuple[float, float]]) -> float:
    area = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        area += x1 * y2 - x2 * y1
    return 0.5 * area


def _point_in_triangle_2d(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> bool:
    def cross(o, u, v):
        return (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0])
    d1 = cross(a, b, p)
    d2 = cross(b, c, p)
    d3 = cross(c, a, p)
    return (d1 >= -1e-9 and d2 >= -1e-9 and d3 >= -1e-9) or (d1 <= 1e-9 and d2 <= 1e-9 and d3 <= 1e-9)


def _ear_clip_triangulate(pts: list[tuple[float, float]]) -> list[tuple[int, int, int]]:
    """Simple, dependency-free ear-clipping triangulator for simple 2D polygons (CCW)."""
    n = len(pts)
    if n < 3:
        raise ValueError("Polygon needs at least 3 vertices")
    indices = list(range(n))
    tris: list[tuple[int, int, int]] = []
    guard = 0
    while len(indices) > 3 and guard < n * n:
        guard += 1
        ear_found = False
        m = len(indices)
        for i in range(m):
            i_prev = indices[(i - 1) % m]
            i_curr = indices[i]
            i_next = indices[(i + 1) % m]
            a, b, c = pts[i_prev], pts[i_curr], pts[i_next]
            cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if cross <= 1e-10:
                continue
            inside_any = False
            for j in indices:
                if j in (i_prev, i_curr, i_next):
                    continue
                if _point_in_triangle_2d(pts[j], a, b, c):
                    inside_any = True
                    break
            if not inside_any:
                tris.append((i_prev, i_curr, i_next))
                indices.pop(i)
                ear_found = True
                break
        if not ear_found:
            break
    if len(indices) == 3:
        tris.append((indices[0], indices[1], indices[2]))
    return tris


def make_extrude_polygon(
    points_2d: Sequence[Sequence[float]],
    depth: float = 0.2,
    axis: str = "z",
    center: Sequence[float] = (0.0, 0.0, 0.0),
) -> trimesh.Trimesh:
    """Extrude a simple 2D polygon along axis ('x', 'y', or 'z'), centered at 0 along that axis.

    The polygon closes by itself. Consecutive repeated points, such as a last point equal to the first, are ignored.
    """
    if depth <= 0:
        raise ValueError("Extrude depth must be positive")
    raw = [(float(p[0]), float(p[1])) for p in points_2d]
    # a repeated point would add zero-area faces and leave the mesh open
    pts = [p for i, p in enumerate(raw) if math.dist(p, raw[i - 1]) > 1e-9]
    if len(pts) < 3:
        raise ValueError("Polygon needs at least 3 different points")
    if _polygon_signed_area(pts) < 0:
        pts = list(reversed(pts))

    cap_tris = _ear_clip_triangulate(pts)
    n = len(pts)
    hd = float(depth) * 0.5

    def to_3d(u: float, v: float, w: float) -> list[float]:
        if axis == "z":
            return [u, v, w]
        if axis == "y":
            return [u, w, v]
        if axis == "x":
            return [w, v, u]
        raise ValueError(f"axis must be 'x', 'y', or 'z', got {axis!r}")

    verts = [to_3d(x, y, -hd) for x, y in pts] + [to_3d(x, y, hd) for x, y in pts]
    faces: list[list[int]] = []
    for a, b, c in cap_tris:
        faces.append([a, c, b])
    for a, b, c in cap_tris:
        faces.append([n + a, n + b, n + c])
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, n + j])
        faces.append([i, n + j, n + i])

    mesh = trimesh.Trimesh(vertices=np.array(verts, dtype=np.float64), faces=np.array(faces, dtype=np.int64), process=False)
    mesh = _ensure_outward_normals(mesh)
    return _translate_mesh(mesh, center)


def make_lathe(
    profile_2d: Sequence[Sequence[float]],
    sections: int = 20,
    center: Sequence[float] = (0.0, 0.0, 0.0),
) -> trimesh.Trimesh:
    """Revolve a 2D profile [(radius, y), ...] around the Y axis (closed with bottom/top caps if radius > 0)."""
    prof = [(max(0.0, float(r)), float(y)) for r, y in profile_2d]
    if len(prof) < 2:
        raise ValueError("Lathe profile needs at least 2 (radius, y) points")
    n = int(sections)
    angles = np.linspace(0.0, 2.0 * math.pi, n, endpoint=False)

    verts: list[list[float]] = []
    ring_indices: list[list[int]] = []
    for r, y in prof:
        if r < 1e-6:
            idx = len(verts)
            verts.append([0.0, y, 0.0])
            ring_indices.append([idx] * n)
        else:
            ring = []
            for a in angles:
                ring.append(len(verts))
                verts.append([r * math.cos(a), y, r * math.sin(a)])
            ring_indices.append(ring)

    faces: list[list[int]] = []
    for k in range(len(prof) - 1):
        r0 = ring_indices[k]
        r1 = ring_indices[k + 1]
        for i in range(n):
            j = (i + 1) % n
            a, b, c, d = r0[i], r0[j], r1[j], r1[i]
            if a != b and c != d:
                faces.append([a, c, b])
                faces.append([a, d, c])
            elif a == b and c != d:
                faces.append([a, d, c])
            elif a != b and c == d:
                faces.append([a, c, b])

    if prof[0][0] >= 1e-6:
        bc = len(verts)
        verts.append([0.0, prof[0][1], 0.0])
        r0 = ring_indices[0]
        for i in range(n):
            j = (i + 1) % n
            faces.append([bc, r0[i], r0[j]])

    if prof[-1][0] >= 1e-6:
        tc = len(verts)
        verts.append([0.0, prof[-1][1], 0.0])
        rl = ring_indices[-1]
        for i in range(n):
            j = (i + 1) % n
            faces.append([tc, rl[j], rl[i]])

    mesh = trimesh.Trimesh(vertices=np.array(verts, dtype=np.float64), faces=np.array(faces, dtype=np.int64), process=False)
    mesh = _ensure_outward_normals(mesh)
    return _translate_mesh(mesh, center)


# ---------------------------------------------------------------------------
# Automatic Clean Box / Triplanar UV Unwrapping
# ---------------------------------------------------------------------------


def auto_box_uv(
    mesh: trimesh.Trimesh,
    texel_scale: float = 1.0,
) -> tuple[trimesh.Trimesh, np.ndarray]:
    """Unwrap mesh using box/triplanar projection per face with split seams.

    Returns (unwrapped_mesh, uvs) where uvs preserve world-space aspect ratio so
    textures never stretch weirdly on non-uniformly scaled geometry.
    """
    verts = np.asarray(mesh.vertices, dtype=np.float64)
    faces = np.asarray(mesh.faces, dtype=np.int64)
    face_normals = np.asarray(mesh.face_normals, dtype=np.float64)

    n_faces = len(faces)
    new_verts = verts[faces].reshape(-1, 3)
    new_faces = np.arange(n_faces * 3, dtype=np.int64).reshape(n_faces, 3)

    abs_n = np.abs(face_normals)
    dom_axis = np.argmax(abs_n, axis=1)  # 0=X, 1=Y, 2=Z

    uvs = np.zeros((n_faces, 3, 2), dtype=np.float64)
    tri_verts = verts[faces]  # (F, 3, 3)

    mask_x = dom_axis == 0
    mask_y = dom_axis == 1
    mask_z = dom_axis == 2

    if np.any(mask_x):
        uvs[mask_x, :, 0] = tri_verts[mask_x, :, 2] * texel_scale
        uvs[mask_x, :, 1] = tri_verts[mask_x, :, 1] * texel_scale
    if np.any(mask_y):
        uvs[mask_y, :, 0] = tri_verts[mask_y, :, 0] * texel_scale
        uvs[mask_y, :, 1] = tri_verts[mask_y, :, 2] * texel_scale
    if np.any(mask_z):
        uvs[mask_z, :, 0] = tri_verts[mask_z, :, 0] * texel_scale
        uvs[mask_z, :, 1] = tri_verts[mask_z, :, 1] * texel_scale

    out_uvs = uvs.reshape(-1, 2)
    unwrapped = trimesh.Trimesh(vertices=new_verts, faces=new_faces, process=False)
    return unwrapped, out_uvs


# ---------------------------------------------------------------------------
# Skeleton / Rig Metadata
# ---------------------------------------------------------------------------


@dataclass
class Bone:
    name: str
    parent: str | None = None
    head: Vec3 = (0.0, 0.0, 0.0)
    tail: Vec3 = (0.0, 0.5, 0.0)
    roll_deg: float = 0.0

    def to_dict(self) -> dict:
        return {
            "name": self.name,
            "parent": self.parent,
            "head": [round(float(x), 5) for x in self.head],
            "tail": [round(float(x), 5) for x in self.tail],
            "roll_deg": round(float(self.roll_deg), 3),
        }


@dataclass
class Skeleton:
    bones: list[Bone] = field(default_factory=list)

    def add_bone(
        self,
        name: str,
        parent: str | None = None,
        head: Sequence[float] = (0.0, 0.0, 0.0),
        tail: Sequence[float] = (0.0, 0.5, 0.0),
        roll_deg: float = 0.0,
    ) -> Bone:
        b = Bone(
            name=name,
            parent=parent,
            head=(float(head[0]), float(head[1]), float(head[2])),
            tail=(float(tail[0]), float(tail[1]), float(tail[2])),
            roll_deg=float(roll_deg),
        )
        self.bones.append(b)
        return b

    def translate(self, dx: float, dy: float, dz: float) -> None:
        for b in self.bones:
            b.head = (b.head[0] + dx, b.head[1] + dy, b.head[2] + dz)
            b.tail = (b.tail[0] + dx, b.tail[1] + dy, b.tail[2] + dz)

    def to_dict(self) -> dict:
        return {"bones": [b.to_dict() for b in self.bones]}


# ---------------------------------------------------------------------------
# Hierarchical Scene Graph: Part, Group, AssetModel
# ---------------------------------------------------------------------------


# "arm_left", "Hand.L", "r_foot" (the side is a whole word) or "LeftArm", "mixamorig:RightHand" (CamelCase)
_BONE_SIDE = re.compile(
    r"(?<![A-Za-z])(?:left|right|Left|Right|LEFT|RIGHT|l|r|L|R)(?![A-Za-z])|(?:Left|Right)(?![a-z])"
)
_OPPOSITE_SIDE = {"left": "right", "Left": "Right", "LEFT": "RIGHT", "l": "r", "L": "R"}
_OPPOSITE_SIDE.update({v: k for k, v in _OPPOSITE_SIDE.items()})


def mirrored_bone_name(bone: str) -> str:
    """Name of the bone on the other side of the body; names without a side are returned unchanged."""
    return _BONE_SIDE.sub(lambda m: _OPPOSITE_SIDE[m.group()], bone)


@dataclass
class Part:
    name: str
    mesh: trimesh.Trimesh
    material_id: str = "default"
    bone: str | None = None
    tags: set[str] = field(default_factory=set)

    def clone(self, new_name: str | None = None) -> "Part":
        return Part(
            name=new_name or self.name,
            mesh=self.mesh.copy(),
            material_id=self.material_id,
            bone=self.bone,
            tags=set(self.tags),
        )


@dataclass
class Group:
    name: str
    position: Vec3 = (0.0, 0.0, 0.0)
    rotation_deg: Vec3 = (0.0, 0.0, 0.0)
    scale: Vec3 = (1.0, 1.0, 1.0)
    pivot: Vec3 = (0.0, 0.0, 0.0)
    parts: list[Part] = field(default_factory=list)
    children: list["Group"] = field(default_factory=list)

    def local_matrix(self) -> np.ndarray:
        return _compose_transform(self.position, self.rotation_deg, self.scale, self.pivot)

    def translate(self, x: float = 0.0, y: float = 0.0, z: float = 0.0) -> "Group":
        self.position = (self.position[0] + x, self.position[1] + y, self.position[2] + z)
        return self

    def rotate_deg(self, rx: float = 0.0, ry: float = 0.0, rz: float = 0.0) -> "Group":
        self.rotation_deg = (self.rotation_deg[0] + rx, self.rotation_deg[1] + ry, self.rotation_deg[2] + rz)
        return self

    def scale_by(self, sx: float, sy: float | None = None, sz: float | None = None) -> "Group":
        if sy is None:
            sy = sx
        if sz is None:
            sz = sx
        self.scale = (self.scale[0] * sx, self.scale[1] * sy, self.scale[2] * sz)
        return self

    def add_group(
        self,
        name: str,
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        pivot: Sequence[float] = (0.0, 0.0, 0.0),
    ) -> "Group":
        g = Group(
            name=name,
            position=(float(position[0]), float(position[1]), float(position[2])),
            rotation_deg=(float(rotation_deg[0]), float(rotation_deg[1]), float(rotation_deg[2])),
            scale=(float(scale[0]), float(scale[1]), float(scale[2])),
            pivot=(float(pivot[0]), float(pivot[1]), float(pivot[2])),
        )
        self.children.append(g)
        return g

    def add_part(
        self,
        name: str,
        mesh: trimesh.Trimesh,
        material_id: str = "default",
        bone: str | None = None,
        tags: Iterable[str] = (),
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
    ) -> Part:
        m = mesh.copy()
        T = _compose_transform(position=position, rotation_deg=rotation_deg, scale=scale)
        if not np.allclose(T, np.eye(4)):
            m.apply_transform(T)
        part = Part(name=name, mesh=m, material_id=material_id, bone=bone, tags=set(tags))
        self.parts.append(part)
        return part

    def add_box(
        self,
        name: str,
        size: Sequence[float] = (1.0, 1.0, 1.0),
        material_id: str = "default",
        bevel: float = 0.0,
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_box(size=size, bevel=bevel),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def add_tapered_box(
        self,
        name: str,
        bottom_size: Sequence[float] = (1.0, 1.0),
        top_size: Sequence[float] = (0.7, 0.7),
        height: float = 1.0,
        material_id: str = "default",
        bevel: float = 0.0,
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_tapered_box(bottom_size=bottom_size, top_size=top_size, height=height, bevel=bevel),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def add_cylinder(
        self,
        name: str,
        radius: float = 0.5,
        height: float = 1.0,
        sections: int = 16,
        top_radius: float | None = None,
        material_id: str = "default",
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_cylinder(radius=radius, height=height, sections=sections, top_radius=top_radius),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def add_cone(
        self,
        name: str,
        radius: float = 0.5,
        height: float = 1.0,
        sections: int = 16,
        material_id: str = "default",
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_cone(radius=radius, height=height, sections=sections),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def add_sphere(
        self,
        name: str,
        radius: float = 0.5,
        subdivisions: int = 2,
        material_id: str = "default",
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_sphere(radius=radius, subdivisions=subdivisions),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def add_capsule(
        self,
        name: str,
        radius: float = 0.25,
        height: float = 0.5,
        sections: int = 16,
        material_id: str = "default",
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_capsule(radius=radius, height=height, sections=sections),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def add_prism(
        self,
        name: str,
        sides: int = 6,
        radius: float = 0.5,
        height: float = 1.0,
        material_id: str = "default",
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_prism(sides=sides, radius=radius, height=height),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def add_extrude_polygon(
        self,
        name: str,
        points_2d: Sequence[Sequence[float]],
        depth: float = 0.2,
        axis: str = "z",
        material_id: str = "default",
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_extrude_polygon(points_2d=points_2d, depth=depth, axis=axis),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def add_lathe(
        self,
        name: str,
        profile_2d: Sequence[Sequence[float]],
        sections: int = 20,
        material_id: str = "default",
        position: Sequence[float] = (0.0, 0.0, 0.0),
        rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
        scale: Sequence[float] = (1.0, 1.0, 1.0),
        bone: str | None = None,
        tags: Iterable[str] = (),
    ) -> Part:
        return self.add_part(
            name=name,
            mesh=make_lathe(profile_2d=profile_2d, sections=sections),
            material_id=material_id,
            bone=bone,
            tags=tags,
            position=position,
            rotation_deg=rotation_deg,
            scale=scale,
        )

    def mirror_x(self, new_name: str | None = None, bone_map: Mapping[str, str] | None = None) -> "Group":
        """Return a deep copy of this group mirrored across X=0 with corrected triangle winding.

        Bones swap sides by name ("arm_left" -> "arm_right"). Use bone_map={source: target} for bones
        that are named differently, or {name: name} to keep a part on the original bone.
        """
        mirrored = copy.deepcopy(self)
        mirrored.name = new_name or f"{self.name}_mirrored"

        def _mirror_group(g: Group) -> None:
            g.position = (-g.position[0], g.position[1], g.position[2])
            g.pivot = (-g.pivot[0], g.pivot[1], g.pivot[2])
            g.rotation_deg = (g.rotation_deg[0], -g.rotation_deg[1], -g.rotation_deg[2])
            for p in g.parts:
                p.name = f"{p.name}_mirror"
                if p.bone is not None:
                    p.bone = (bone_map or {}).get(p.bone, mirrored_bone_name(p.bone))
                verts = np.asarray(p.mesh.vertices, dtype=np.float64).copy()
                verts[:, 0] *= -1.0
                faces = np.asarray(p.mesh.faces, dtype=np.int64)[:, ::-1].copy()
                p.mesh = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
                trimesh.repair.fix_normals(p.mesh)
            for child in g.children:
                _mirror_group(child)

        _mirror_group(mirrored)
        return mirrored

    def flatten(self, parent_matrix: np.ndarray | None = None) -> list[tuple[Part, trimesh.Trimesh]]:
        M = self.local_matrix() if parent_matrix is None else (parent_matrix @ self.local_matrix())
        out: list[tuple[Part, trimesh.Trimesh]] = []
        for p in self.parts:
            m = p.mesh.copy()
            m.apply_transform(M)  # trimesh already flips the winding when M mirrors the mesh
            out.append((p, m))
        for child in self.children:
            out.extend(child.flatten(M))
        return out


@dataclass
class AssetModel:
    name: str
    root: Group = field(default_factory=lambda: Group("root"))
    skeleton: Skeleton = field(default_factory=Skeleton)
    materials: dict[str, "MaterialSpec"] = field(default_factory=dict)  # type: ignore[name-defined]
    metadata: dict = field(default_factory=dict)

    def add_material(self, spec: "MaterialSpec") -> None:  # type: ignore[name-defined]
        self.materials[spec.material_id] = spec

    def flatten_parts(self) -> list[tuple[Part, trimesh.Trimesh]]:
        return self.root.flatten()

    def bounds(self) -> np.ndarray:
        flat = self.flatten_parts()
        if not flat:
            return np.zeros((2, 3), dtype=np.float64)
        mins = np.min([m.bounds[0] for _, m in flat], axis=0)
        maxs = np.max([m.bounds[1] for _, m in flat], axis=0)
        return np.vstack([mins, maxs])

    def align_to_ground(self) -> float:
        """Translate root along Y so the model's lowest vertex sits exactly at y=0."""
        b = self.bounds()
        dy = -float(b[0, 1])
        if abs(dy) > 1e-9:
            self.root.translate(0.0, dy, 0.0)
            self.skeleton.translate(0.0, dy, 0.0)
        return dy

    def center_xz(self) -> tuple[float, float]:
        """Center the model horizontally on X=0 and Z=0."""
        b = self.bounds()
        cx = -0.5 * float(b[0, 0] + b[1, 0])
        cz = -0.5 * float(b[0, 2] + b[1, 2])
        if abs(cx) > 1e-9 or abs(cz) > 1e-9:
            self.root.translate(cx, 0.0, cz)
            self.skeleton.translate(cx, 0.0, cz)
        return cx, cz

    def triangle_count(self) -> int:
        return sum(len(m.faces) for _, m in self.flatten_parts())
