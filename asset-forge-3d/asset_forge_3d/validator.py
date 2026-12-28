"""Geometry, UV, scale, and ground-alignment validator for Asset Forge 3D models and GLB files."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import trimesh

from .builder import AssetModel, Part
from .textures import PATTERNS, BakedTextureSet


@dataclass
class ValidationConfig:
    max_triangles: int = 5000
    require_watertight: bool = False
    ground_tolerance: float = 1e-3
    degenerate_area_eps: float = 1e-10
    uv_tolerance: float = 1e-3
    max_dimension: float | None = None


@dataclass
class ValidationReport:
    passed: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    stats: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "passed": self.passed,
            "errors": list(self.errors),
            "warnings": list(self.warnings),
            "stats": dict(self.stats),
        }

    def to_text(self) -> str:
        status = "PASS" if self.passed else "FAIL"
        lines = [f"Validation: {status}"]
        s = self.stats
        if s:
            dims = s.get("dimensions", [0, 0, 0])
            lines.append(
                f"  Triangles: {s.get('triangles', 0)} | Parts: {s.get('parts', 0)} | "
                f"Size (X,Y,Z): {dims[0]:.3f} x {dims[1]:.3f} x {dims[2]:.3f} | "
                f"min_y: {s.get('min_y', 0.0):.4f}"
            )
            if "watertight_parts" in s:
                lines.append(f"  Watertight parts: {s['watertight_parts']}/{s.get('parts', 0)}")
            if "has_uvs" in s:
                lines.append(f"  UVs: {'OK' if s['has_uvs'] else 'MISSING'}")
        for err in self.errors:
            lines.append(f"  [ERROR] {err}")
        for warn in self.warnings:
            lines.append(f"  [WARN]  {warn}")
        return "\n".join(lines)

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), indent=2)


def _validate_meshes(
    meshes: list[tuple[str, trimesh.Trimesh, np.ndarray | None]],
    config: ValidationConfig,
) -> ValidationReport:
    errors: list[str] = []
    warnings: list[str] = []

    if not meshes:
        return ValidationReport(passed=False, errors=["Model contains no geometry"], stats={"triangles": 0, "parts": 0})

    total_tris = 0
    total_verts = 0
    degenerate_total = 0
    watertight_count = 0
    all_mins = []
    all_maxs = []
    has_uvs = True
    uv_min_all = [1e9, 1e9]
    uv_max_all = [-1e9, -1e9]

    for name, mesh, uvs in meshes:
        verts = np.asarray(mesh.vertices, dtype=np.float64)
        faces = np.asarray(mesh.faces, dtype=np.int64)
        if len(verts) == 0 or len(faces) == 0:
            errors.append(f"Part '{name}' has empty vertices or faces")
            continue

        if not np.all(np.isfinite(verts)):
            errors.append(f"Part '{name}' contains NaN or Inf vertices")
            continue

        total_verts += len(verts)
        total_tris += len(faces)

        areas = np.asarray(mesh.area_faces, dtype=np.float64)
        degen = int(np.sum(~np.isfinite(areas) | (areas <= config.degenerate_area_eps)))
        degenerate_total += degen
        if degen > 0:
            warnings.append(f"Part '{name}' has {degen} degenerate triangle(s)")

        is_wt = mesh.is_watertight
        if not is_wt and len(verts) == len(faces) * 3:
            # UV-split meshes duplicate vertices along seams; check watertightness on a welded copy
            welded = trimesh.Trimesh(vertices=verts, faces=faces, process=True)
            is_wt = welded.is_watertight
        if is_wt:
            watertight_count += 1
        elif config.require_watertight:
            errors.append(f"Part '{name}' is not watertight")
        else:
            warnings.append(f"Part '{name}' is not watertight")

        b = mesh.bounds
        all_mins.append(b[0])
        all_maxs.append(b[1])

        if uvs is None:
            has_uvs = False
        else:
            uv_arr = np.asarray(uvs, dtype=np.float64)
            if not np.all(np.isfinite(uv_arr)):
                errors.append(f"Part '{name}' contains NaN or Inf UVs")
            else:
                umin = uv_arr.min(axis=0)
                umax = uv_arr.max(axis=0)
                uv_min_all[0] = min(uv_min_all[0], float(umin[0]))
                uv_min_all[1] = min(uv_min_all[1], float(umin[1]))
                uv_max_all[0] = max(uv_max_all[0], float(umax[0]))
                uv_max_all[1] = max(uv_max_all[1], float(umax[1]))
                tol = config.uv_tolerance
                if umin[0] < -tol or umin[1] < -tol or umax[0] > 1.0 + tol or umax[1] > 1.0 + tol:
                    errors.append(
                        f"Part '{name}' UVs out of [0, 1] bounds: min=({umin[0]:.4f},{umin[1]:.4f}), max=({umax[0]:.4f},{umax[1]:.4f})"
                    )

    if total_tris > config.max_triangles:
        errors.append(f"Triangle count {total_tris} exceeds budget {config.max_triangles}")

    if all_mins:
        bmin = np.min(all_mins, axis=0)
        bmax = np.max(all_maxs, axis=0)
        dims = bmax - bmin
        min_y = float(bmin[1])
        if abs(min_y) > config.ground_tolerance:
            errors.append(f"Model not aligned to ground: min_y={min_y:.5f} (tolerance {config.ground_tolerance})")
        if config.max_dimension is not None and float(np.max(dims)) > config.max_dimension:
            errors.append(f"Max dimension {float(np.max(dims)):.3f} exceeds limit {config.max_dimension}")
    else:
        bmin = np.zeros(3)
        bmax = np.zeros(3)
        dims = np.zeros(3)
        min_y = 0.0

    stats = {
        "parts": len(meshes),
        "vertices": total_verts,
        "triangles": total_tris,
        "degenerate_faces": degenerate_total,
        "watertight_parts": watertight_count,
        "bounds_min": [round(float(x), 5) for x in bmin],
        "bounds_max": [round(float(x), 5) for x in bmax],
        "dimensions": [round(float(x), 5) for x in dims],
        "min_y": round(min_y, 6),
        "has_uvs": has_uvs,
    }
    if has_uvs and uv_min_all[0] <= uv_max_all[0]:
        stats["uv_bounds"] = {
            "min": [round(uv_min_all[0], 5), round(uv_min_all[1], 5)],
            "max": [round(uv_max_all[0], 5), round(uv_max_all[1], 5)],
        }

    return ValidationReport(passed=len(errors) == 0, errors=errors, warnings=warnings, stats=stats)


def _material_errors(model: AssetModel, parts: list[Part]) -> list[str]:
    """Names that do not exist: baking would silently use the default material or the "dirt" pattern instead."""
    users: dict[str, list[str]] = {}
    for part in parts:
        users.setdefault(part.material_id, []).append(part.name)

    errors: list[str] = []
    for mat_id, names in users.items():
        spec = model.materials.get(mat_id)
        if spec is None:
            if mat_id != Part.material_id:  # parts created without a material_id use the default material on purpose
                where = f"part '{names[0]}'" if len(names) == 1 else f"{len(names)} parts ('{names[0]}', ...)"
                known = ", ".join(sorted(model.materials)) or "none"
                errors.append(f"Material '{mat_id}' of {where} was never added to the model (materials: {known})")
            continue
        has_texture = spec.pbr_binding is not None and spec.pbr_binding.albedo_path is not None
        if not has_texture and spec.pattern.lower() not in PATTERNS:
            errors.append(f"Material '{mat_id}' has an unknown pattern '{spec.pattern}' (patterns: {', '.join(PATTERNS)})")
    return errors


def validate_model(
    model: AssetModel,
    baked: BakedTextureSet | None = None,
    config: ValidationConfig | None = None,
) -> ValidationReport:
    """Validate an in-memory AssetModel: geometry, material names and (optional) BakedTextureSet UVs."""
    cfg = config or ValidationConfig()
    flat = model.flatten_parts()
    uv_by_idx: dict[int, np.ndarray] = {}
    if baked is not None:
        for idx, bp in enumerate(baked.parts):
            uv_by_idx[idx] = bp.uvs
    items = [(part.name, mesh, uv_by_idx.get(idx)) for idx, (part, mesh) in enumerate(flat)]
    report = _validate_meshes(items, cfg)
    report.errors.extend(_material_errors(model, [part for part, _ in flat]))
    report.passed = not report.errors
    return report


def validate_glb(
    glb_path: str | Path,
    config: ValidationConfig | None = None,
) -> ValidationReport:
    """Load a .glb file from disk and run full geometry, UV, bounds, and ground checks."""
    cfg = config or ValidationConfig()
    path = Path(glb_path)
    if not path.exists():
        return ValidationReport(passed=False, errors=[f"File not found: {path}"])

    try:
        loaded = trimesh.load(str(path), force="scene")
    except Exception as ex:  # trimesh raises many different types for corrupt files
        return ValidationReport(passed=False, errors=[f"Cannot read {path}: {ex}"])
    items: list[tuple[str, trimesh.Trimesh, np.ndarray | None]] = []

    if isinstance(loaded, trimesh.Scene):
        for node_name in loaded.graph.nodes_geometry:
            T, geom_name = loaded.graph[node_name]
            geom = loaded.geometry.get(geom_name)
            if not isinstance(geom, trimesh.Trimesh):
                continue
            m = geom.copy()
            m.apply_transform(T)
            uvs = None
            if hasattr(m.visual, "uv") and m.visual.uv is not None:
                uvs = np.asarray(m.visual.uv, dtype=np.float64)
            items.append((node_name, m, uvs))
    elif isinstance(loaded, trimesh.Trimesh):
        uvs = None
        if hasattr(loaded.visual, "uv") and loaded.visual.uv is not None:
            uvs = np.asarray(loaded.visual.uv, dtype=np.float64)
        items.append((path.stem, loaded, uvs))

    return _validate_meshes(items, cfg)
