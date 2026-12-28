"""Export Asset Forge 3D models to real glTF 2.0 (.glb) with embedded textures/PBR materials,
optional rig JSON sidecar, and optional .obj + .mtl + .png."""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path
from typing import Callable

import numpy as np
import trimesh
from trimesh.visual import TextureVisuals
from trimesh.visual.material import PBRMaterial

from .builder import AssetModel, Group
from .textures import BakedPart, BakedTextureSet, MaterialSpec


def _parts_by_material(parts: list[BakedPart]) -> dict[str, list[BakedPart]]:
    by_mat: dict[str, list[BakedPart]] = defaultdict(list)
    for bp in parts:
        by_mat[bp.part.material_id].append(bp)
    return by_mat


def _add_group_nodes(
    scene: trimesh.Scene,
    model: AssetModel,
    baked: BakedTextureSet,
    make_mesh: Callable[[str, list[BakedPart], np.ndarray | None], trimesh.Trimesh],
) -> None:
    """Add one node per Group, placed on its pivot, with one child mesh per material."""
    flat = model.flatten_parts()
    if len(flat) != len(baked.parts) or any(part.name != bp.part.name for (part, _), bp in zip(flat, baked.parts)):
        raise ValueError(
            f"Model '{model.name}' changed after its textures were baked; run bake_model_textures() again before exporting"
        )

    used = {scene.graph.base_frame}

    def unique(name: str) -> str:
        candidate, n = name, 2
        while candidate in used:
            candidate, n = f"{name}_{n}", n + 1
        used.add(candidate)
        return candidate

    # The model node keeps an identity transform: moving it in an engine must not undo align_to_ground()/center_xz()
    top = unique(model.name)
    scene.graph.update(frame_to=top, frame_from=scene.graph.base_frame, matrix=np.eye(4))
    remaining = iter(baked.parts)  # same order as Group.flatten(): the parts of a group, then its children

    def add(group: Group, parent_node: str, parent_world: np.ndarray, parent_pivot: np.ndarray) -> None:
        # flatten() uses T(position) T(pivot) R S T(-pivot). With the node origin on the pivot, what is left
        # relative to the parent node is a plain translation/rotation/scale that engines can animate.
        to_pivot, from_parent_pivot = np.eye(4), np.eye(4)
        to_pivot[:3, 3] = group.pivot
        from_parent_pivot[:3, 3] = -parent_pivot
        local = from_parent_pivot @ group.local_matrix() @ to_pivot
        world = parent_world @ local
        node = unique(group.name)
        scene.graph.update(frame_to=node, frame_from=parent_node, matrix=local)

        own = [next(remaining) for _ in group.parts]
        if own and abs(np.linalg.det(world[:3, :3])) < 1e-12:
            raise ValueError(f"Group '{group.name}' has a zero scale; use merge_by_material=True to export it flattened")
        for mat_id, parts in _parts_by_material(own).items():
            name = unique(f"{node}_{mat_id}")
            scene.add_geometry(
                make_mesh(mat_id, parts, world), node_name=name, geom_name=f"mesh_{name}", parent_node_name=node
            )
        for child in group.children:
            add(child, node, world, np.asarray(group.pivot, dtype=np.float64))

    add(model.root, top, np.eye(4), np.zeros(3))


def build_export_scene(
    model: AssetModel, baked: BakedTextureSet, merge_by_material: bool = False
) -> trimesh.Scene:
    """Build a multi-material trimesh.Scene ready for glTF 2.0 (.glb) export.

    By default every Group becomes a node with its origin on the group pivot, so engines can animate it.
    merge_by_material=True drops the hierarchy and writes one mesh per material (fewest draw calls).
    """
    scene = trimesh.Scene()
    materials: dict[str, PBRMaterial] = {}

    def material(mat_id: str) -> PBRMaterial:
        if mat_id not in materials:
            spec = model.materials.get(mat_id, MaterialSpec(material_id=mat_id))
            materials[mat_id] = PBRMaterial(
                name=mat_id,
                baseColorTexture=baked.albedo_image,
                roughnessFactor=float(np.clip(spec.roughness, 0.0, 1.0)),
                metallicFactor=float(np.clip(spec.metallic, 0.0, 1.0)),
            )
        return materials[mat_id]

    def make_mesh(mat_id: str, parts: list[BakedPart], node_world: np.ndarray | None = None) -> trimesh.Trimesh:
        verts = np.vstack([bp.mesh.vertices for bp in parts])
        uvs = np.vstack([bp.uvs for bp in parts])
        faces = np.arange(len(verts), dtype=np.int64).reshape(-1, 3)
        if node_world is not None:
            verts = trimesh.transform_points(verts, np.linalg.inv(node_world))
            if np.linalg.det(node_world[:3, :3]) < 0:
                faces = faces[:, ::-1]  # glTF reverses the winding of nodes with a negative determinant
        m = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
        m.visual = TextureVisuals(uv=uvs, material=material(mat_id))
        return m

    if merge_by_material:
        for mat_id, parts in _parts_by_material(baked.parts).items():
            scene.add_geometry(make_mesh(mat_id, parts), node_name=f"{model.name}_{mat_id}", geom_name=f"mesh_{mat_id}")
    else:
        _add_group_nodes(scene, model, baked, make_mesh)

    scene.metadata["generator"] = "Asset Forge 3D"
    scene.metadata["model_name"] = model.name
    if model.metadata:
        scene.metadata["asset_metadata"] = model.metadata
    if model.skeleton.bones:
        scene.metadata["rig"] = model.skeleton.to_dict()
    return scene


def export_glb(
    model: AssetModel,
    baked: BakedTextureSet,
    out_path: str | Path,
    write_rig_json: bool = True,
    merge_by_material: bool = False,
) -> Path:
    """Export real glTF 2.0 binary (.glb) with embedded albedo atlas and PBR material factors.

    Groups are kept as nodes with their pivots; see build_export_scene() for merge_by_material.
    """
    out_file = Path(out_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    scene = build_export_scene(model, baked, merge_by_material=merge_by_material)
    glb_bytes = scene.export(file_type="glb")
    out_file.write_bytes(glb_bytes)

    if write_rig_json and model.skeleton.bones:
        rig_file = out_file.with_suffix(".rig.json")
        rig_payload = {
            "model": model.name,
            "skeleton": model.skeleton.to_dict(),
            "part_bones": {bp.part.name: bp.part.bone for bp in baked.parts if bp.part.bone},
        }
        rig_file.write_text(json.dumps(rig_payload, indent=2), encoding="utf-8")

    return out_file


def export_obj(
    model: AssetModel,
    baked: BakedTextureSet,
    out_dir: str | Path,
    name: str | None = None,
) -> tuple[Path, Path]:
    """Export Wavefront .obj + .mtl + albedo .png texture."""
    base_name = name or model.name
    out_root = Path(out_dir)
    out_root.mkdir(parents=True, exist_ok=True)

    tex_path = out_root / f"{base_name}_albedo.png"
    mtl_path = out_root / f"{base_name}.mtl"
    obj_path = out_root / f"{base_name}.obj"

    baked.albedo_image.save(str(tex_path), format="PNG")
    mtl_path.write_text(
        f"newmtl {base_name}_mat\nKa 1.0 1.0 1.0\nKd 1.0 1.0 1.0\nKs 0.1 0.1 0.1\nd 1.0\nmap_Kd {tex_path.name}\n",
        encoding="utf-8",
    )

    verts = np.asarray(baked.combined_mesh.vertices, dtype=np.float64)
    uvs = np.asarray(baked.combined_uvs, dtype=np.float64)
    faces = np.asarray(baked.combined_mesh.faces, dtype=np.int64)

    lines = [
        f"# Exported by Asset Forge 3D ({model.name})",
        f"mtllib {mtl_path.name}",
        f"o {base_name}",
        f"usemtl {base_name}_mat",
    ]
    for v in verts:
        lines.append(f"v {v[0]:.6f} {v[1]:.6f} {v[2]:.6f}")
    for uv in uvs:
        lines.append(f"vt {uv[0]:.6f} {uv[1]:.6f}")
    for f in faces:
        a, b, c = int(f[0]) + 1, int(f[1]) + 1, int(f[2]) + 1
        lines.append(f"f {a}/{a} {b}/{b} {c}/{c}")

    obj_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return obj_path, tex_path
