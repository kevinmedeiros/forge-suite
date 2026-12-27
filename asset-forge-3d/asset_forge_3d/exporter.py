"""Export Asset Forge 3D models to real glTF 2.0 (.glb) with embedded textures/PBR materials,
optional rig JSON sidecar, and optional .obj + .mtl + .png."""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import trimesh
from trimesh.visual import TextureVisuals
from trimesh.visual.material import PBRMaterial

from .builder import AssetModel
from .textures import BakedPart, BakedTextureSet, MaterialSpec


def build_export_scene(model: AssetModel, baked: BakedTextureSet) -> trimesh.Scene:
    """Build a multi-material trimesh.Scene ready for glTF 2.0 (.glb) export."""
    scene = trimesh.Scene()
    by_mat: dict[str, list[BakedPart]] = defaultdict(list)
    for bp in baked.parts:
        by_mat[bp.part.material_id].append(bp)

    for mat_id, group_parts in by_mat.items():
        verts = np.vstack([bp.mesh.vertices for bp in group_parts])
        uvs = np.vstack([bp.uvs for bp in group_parts])
        faces = np.arange(len(verts), dtype=np.int64).reshape(-1, 3)

        spec = model.materials.get(mat_id, MaterialSpec(material_id=mat_id))
        mat = PBRMaterial(
            name=mat_id,
            baseColorTexture=baked.albedo_image,
            roughnessFactor=float(np.clip(spec.roughness, 0.0, 1.0)),
            metallicFactor=float(np.clip(spec.metallic, 0.0, 1.0)),
        )
        m = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
        m.visual = TextureVisuals(uv=uvs, material=mat)
        scene.add_geometry(m, node_name=f"{model.name}_{mat_id}", geom_name=f"mesh_{mat_id}")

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
) -> Path:
    """Export real glTF 2.0 binary (.glb) with embedded albedo atlas and PBR material factors."""
    out_file = Path(out_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    scene = build_export_scene(model, baked)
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
