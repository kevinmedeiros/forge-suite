"""Automated pytest suite for Asset Forge 3D."""

from __future__ import annotations

import sys
import warnings
from pathlib import Path

import numpy as np
from PIL import Image
import pytest
import trimesh

from asset_forge_3d import (
    AssetModel,
    ContactAOConfig,
    Group,
    MaterialSpec,
    PBRTextureBinding,
    ValidationConfig,
    auto_box_uv,
    bake_model_textures,
    export_glb,
    export_obj,
    make_box,
    make_capsule,
    make_cone,
    make_cylinder,
    make_extrude_polygon,
    make_lathe,
    make_prism,
    make_sphere,
    make_tapered_box,
    render_turnaround,
    validate_glb,
    validate_model,
)


def test_all_primitives_valid_and_watertight():
    primitives = [
        ("box", make_box((1.0, 2.0, 0.5))),
        ("bevel_box", make_box((1.0, 1.0, 1.0), bevel=0.1)),
        ("tapered_box", make_tapered_box((1.0, 1.0), (0.6, 0.6), height=1.2)),
        ("tapered_bevel", make_tapered_box((1.0, 1.0), (0.6, 0.6), height=1.2, bevel=0.06)),
        ("cylinder", make_cylinder(0.4, 1.0, sections=16)),
        ("tapered_cyl", make_cylinder(0.5, 1.0, sections=16, top_radius=0.3)),
        ("cone", make_cone(0.5, 1.0, sections=12)),
        ("sphere", make_sphere(0.5, subdivisions=2)),
        ("capsule", make_capsule(0.25, 0.5, sections=12)),
        ("prism", make_prism(6, 0.5, 1.0)),
        ("extrude", make_extrude_polygon([(-0.5, -0.5), (0.5, -0.5), (0.3, 0.5), (-0.3, 0.5)], depth=0.3, axis="z")),
        ("lathe", make_lathe([(0.4, 0.0), (0.5, 0.3), (0.2, 0.7), (0.0, 0.9)], sections=16)),
    ]
    for name, mesh in primitives:
        assert len(mesh.vertices) > 0, f"{name} has no vertices"
        assert len(mesh.faces) > 0, f"{name} has no faces"
        assert np.all(np.isfinite(mesh.vertices)), f"{name} has non-finite vertices"
        assert mesh.is_watertight, f"{name} should be watertight"
        assert mesh.volume > 0, f"{name} should have positive outward volume"


def test_group_transforms_mirror_and_ground_align():
    model = AssetModel("transform_test")
    arm_l = model.root.add_group("arm_l", position=(-0.5, 1.0, 0.0), rotation_deg=(0.0, 0.0, 15.0))
    arm_l.add_box("block", size=(0.2, 0.6, 0.2), material_id="mat_a")
    arm_r = arm_l.mirror_x("arm_r")
    model.root.children.append(arm_r)

    model.skeleton.add_bone("root", head=(0.0, 0.5, 0.0), tail=(0.0, 1.0, 0.0))
    model.align_to_ground()

    bounds = model.bounds()
    assert abs(bounds[0, 1]) < 1e-6, f"Expected min_y == 0, got {bounds[0, 1]}"
    # Mirrored pair should be symmetric across X=0
    assert abs(bounds[0, 0] + bounds[1, 0]) < 1e-6

    flat = model.flatten_parts()
    assert len(flat) == 2
    for _, m in flat:
        assert m.is_watertight
        assert m.volume > 0


def test_mirror_x_swaps_left_and_right_bones():
    arm = Group("arm")
    names = ["arm_left", "Hand.L", "r_foot", "mixamorig:LeftArm", "head", "cleft", None, "wing_a"]
    for i, bone in enumerate(names):
        arm.add_box(f"p{i}", bone=bone)

    mirrored = arm.mirror_x(bone_map={"wing_a": "wing_b"})
    assert [p.bone for p in mirrored.parts] == [
        "arm_right", "Hand.R", "l_foot", "mixamorig:RightArm", "head", "cleft", None, "wing_b"]
    assert [p.bone for p in arm.parts] == names, "the source group must not change"
    # an explicit entry wins over the automatic left/right swap
    assert arm.mirror_x(bone_map={"arm_left": "arm_left"}).parts[0].bone == "arm_left"


def test_auto_box_uv_and_atlas_bounds():
    mesh = make_box((2.0, 1.0, 0.5))
    unwrapped, uvs = auto_box_uv(mesh, texel_scale=1.0)
    assert len(uvs) == len(unwrapped.vertices)
    assert np.all(np.isfinite(uvs))

    model = AssetModel("uv_atlas_test")
    model.add_material(MaterialSpec("stone", base_color="#808590", pattern="stone"))
    model.root.add_box("a", size=(1.0, 0.5, 0.5), material_id="stone", position=(0.0, 0.25, 0.0))
    model.root.add_cylinder("b", radius=0.25, height=0.8, material_id="stone", position=(0.0, 0.9, 0.0))
    model.align_to_ground()

    baked = bake_model_textures(model, atlas_size=256)
    assert baked.combined_uvs.min() >= -1e-4
    assert baked.combined_uvs.max() <= 1.0 + 1e-4
    assert baked.albedo_image.size == (256, 256)


def _overlapping_uv_pairs(uvs: np.ndarray) -> int:
    """Count pairs of UV triangles that share area (separating axis test, touching edges do not count)."""
    tris = uvs.reshape(-1, 3, 2)
    count = 0
    for i in range(len(tris) - 1):
        a, rest = tris[i], tris[i + 1:]
        depth = np.full(len(rest), np.inf)
        for tri_set in (np.broadcast_to(a, rest.shape), rest):
            for k in range(3):
                edge = tri_set[:, (k + 1) % 3] - tri_set[:, k]
                axis = np.stack([-edge[:, 1], edge[:, 0]], axis=1)
                axis /= np.maximum(np.linalg.norm(axis, axis=1, keepdims=True), 1e-12)
                pa = axis @ a.T
                pb = np.einsum("nij,nj->ni", rest, axis)
                depth = np.minimum(depth, np.minimum(pa.max(1), pb.max(1)) - np.maximum(pa.min(1), pb.min(1)))
        count += int(np.sum(depth > 1e-5))
    return count


def _spiral_ramp(turns: int = 2, steps: int = 16) -> trimesh.Trimesh:
    """One connected surface that passes over itself."""
    ang = np.linspace(0.0, turns * 2.0 * np.pi, turns * steps + 1)
    rows = [[(r * np.cos(a), 0.12 * a, r * np.sin(a)) for r in (0.3, 0.8)] for a in ang]
    quads = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(ang) - 1)]
    faces = [f for a, b, c, d in quads for f in ((a, c, b), (a, d, c))]
    return trimesh.Trimesh(vertices=np.array(rows).reshape(-1, 3), faces=faces, process=False)


@pytest.mark.parametrize("name, mesh", [
    ("table", make_lathe([(0.5, 0.0), (0.5, 0.1), (0.1, 0.15), (0.1, 0.7), (0.5, 0.75), (0.5, 0.85)], sections=16)),
    ("u_profile", make_extrude_polygon([(0, 0), (3, 0), (3, 2), (2, 2), (2, 1), (1, 1), (1, 2), (0, 2)], depth=1.0)),
    ("spiral_ramp", _spiral_ramp()),
])
def test_stacked_surfaces_do_not_share_uv_space(name, mesh):
    model = AssetModel(name)
    model.root.add_part(name, mesh)
    model.align_to_ground()
    baked = bake_model_textures(model, atlas_size=128, ao_config=ContactAOConfig(enabled=False))
    assert len(baked.combined_mesh.faces) == len(mesh.faces)
    assert _overlapping_uv_pairs(baked.combined_uvs) == 0


def test_all_direction_contact_ao_darkens_crevices():
    """Verify contact AO darkens touching faces in horizontal (+X/-X) and vertical (+Y/-Y) directions."""
    model = AssetModel("ao_test")
    model.add_material(
        MaterialSpec(
            material_id="flat_white",
            base_color="#FFFFFF",
            pattern="solid",
            noise_strength=0.0,
            gradient_axis=None,
            edge_wear_strength=0.0,
        )
    )
    # Two touching cubes side-by-side along X + a third stacked on top along Y
    model.root.add_box("left_cube", size=(1.0, 1.0, 1.0), material_id="flat_white", position=(-0.5, 0.5, 0.0))
    model.root.add_box("right_cube", size=(1.0, 1.0, 1.0), material_id="flat_white", position=(0.5, 0.5, 0.0))
    model.root.add_box("top_cube", size=(0.6, 0.6, 0.6), material_id="flat_white", position=(-0.5, 1.3, 0.0))
    model.align_to_ground()

    baked_with_ao = bake_model_textures(
        model,
        atlas_size=256,
        ao_config=ContactAOConfig(enabled=True, radius=0.35, strength=0.65, sample_count=5000),
    )
    baked_no_ao = bake_model_textures(
        model,
        atlas_size=256,
        ao_config=ContactAOConfig(enabled=False),
    )

    ao_arr = np.asarray(baked_with_ao.ao_image, dtype=np.float32) / 255.0
    no_ao_arr = np.asarray(baked_no_ao.ao_image, dtype=np.float32) / 255.0

    # With AO disabled, AO map is uniformly 1.0; with AO enabled, crevices are visibly darker than open faces
    assert no_ao_arr.min() > 0.99
    assert ao_arr.min() < 0.70, f"Expected noticeable crevice darkening (<0.70), got min={ao_arr.min():.3f}"
    assert ao_arr.max() > 0.92, f"Expected exposed faces to stay bright (>0.92), got max={ao_arr.max():.3f}"


def test_external_pbr_texture_binding(tmp_path: Path):
    tex_file = tmp_path / "checker.png"
    arr = np.zeros((64, 64, 3), dtype=np.uint8)
    arr[:32, :32] = [220, 40, 40]
    arr[32:, 32:] = [40, 220, 40]
    Image.fromarray(arr).save(tex_file)

    model = AssetModel("pbr_test")
    model.add_material(
        MaterialSpec(
            material_id="ext_mat",
            pbr_binding=PBRTextureBinding(albedo_path=tex_file, uv_tile=(2.0, 2.0)),
        )
    )
    model.root.add_box("crate", size=(1.0, 1.0, 1.0), material_id="ext_mat", position=(0.0, 0.5, 0.0))
    model.align_to_ground()

    baked = bake_model_textures(model, atlas_size=128, ao_config=ContactAOConfig(enabled=False))
    img_arr = np.asarray(baked.albedo_image)
    assert img_arr[:, :, 0].max() > 180
    assert img_arr[:, :, 1].max() > 180


@pytest.mark.parametrize("field", ["roughness_path", "normal_path"])
def test_unsupported_pbr_maps_warn(field):
    with pytest.warns(UserWarning, match=field):
        PBRTextureBinding(albedo_path="a.png", **{field: "b.png"})


def test_supported_pbr_binding_does_not_warn():
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        PBRTextureBinding(albedo_path="a.png", uv_tile=(2.0, 2.0))


def test_validation_catches_errors():
    # Ground alignment failure
    m = AssetModel("floating")
    m.root.add_box("box", size=(1.0, 1.0, 1.0), position=(0.0, 2.0, 0.0))
    rep = validate_model(m)
    assert not rep.passed
    assert any("not aligned to ground" in e for e in rep.errors)

    # Triangle budget failure
    m.align_to_ground()
    rep_budget = validate_model(m, config=ValidationConfig(max_triangles=4))
    assert not rep_budget.passed
    assert any("exceeds budget" in e for e in rep_budget.errors)

    # Passing model
    rep_ok = validate_model(m, config=ValidationConfig(max_triangles=100))
    assert rep_ok.passed


def test_glb_export_reload_obj_and_turnaround_preview(tmp_path: Path):
    model = AssetModel("export_prop")
    model.add_material(MaterialSpec("wood", base_color="#7C4E2D", pattern="wood", roughness=0.8, metallic=0.0))
    model.add_material(MaterialSpec("iron", base_color="#49505C", pattern="metal", roughness=0.35, metallic=0.85))
    model.root.add_box("body", size=(0.8, 0.5, 0.5), bevel=0.02, material_id="wood", position=(0.0, 0.25, 0.0))
    model.root.add_box("band", size=(0.1, 0.54, 0.54), material_id="iron", position=(0.0, 0.27, 0.0))
    model.skeleton.add_bone("root", head=(0.0, 0.0, 0.0), tail=(0.0, 0.5, 0.0))
    model.align_to_ground()

    baked = bake_model_textures(model, atlas_size=256)
    report = validate_model(model, baked=baked)
    assert report.passed

    glb_path = export_glb(model, baked, tmp_path / "export_prop.glb")
    assert glb_path.exists() and glb_path.stat().st_size > 1000
    assert (tmp_path / "export_prop.rig.json").exists()

    # Reload via trimesh.load and verify integrity
    reloaded = trimesh.load(str(glb_path), force="scene")
    assert isinstance(reloaded, trimesh.Scene)
    assert len(reloaded.geometry) == 2

    glb_report = validate_glb(glb_path)
    assert glb_report.passed, glb_report.to_text()
    assert glb_report.stats["has_uvs"] is True

    # OBJ export
    obj_path, tex_path = export_obj(model, baked, tmp_path / "obj")
    assert obj_path.exists() and tex_path.exists()

    # 4-angle turnaround preview PNG
    png_path = render_turnaround(baked, tmp_path / "export_prop_turnaround.png", panel_size=256, validation=report)
    assert png_path.exists()
    img = Image.open(png_path)
    assert img.width > 500 and img.height > 500
    arr = np.asarray(img)
    assert arr.std() > 10.0, "Turnaround PNG appears blank"


def test_dungeon_kit_lineage_v1_to_v2():
    kit_dir = str(Path(__file__).resolve().parent.parent / "projects" / "dungeon_kit")
    if kit_dir not in sys.path:
        sys.path.insert(0, kit_dir)
    import generate_slime_knight as v1_mod
    import generate_slime_knight_v2 as v2_mod

    m1 = v1_mod.build_asset()
    m2 = v2_mod.build_asset()

    assert m1.name == "slime_knight_v1"
    assert m2.name == "slime_knight_v2"
    assert m2.metadata.get("lineage") == "slime_knight_v1 -> slime_knight_v2"
    assert len(m2.skeleton.bones) == len(m1.skeleton.bones)
    assert m2.triangle_count() > m1.triangle_count()
    assert validate_model(m1).passed
    assert validate_model(m2).passed

    # The right pauldron is a mirrored copy of the left one and must follow the right arm
    bones = {part.name: part.bone for part, _ in m2.flatten_parts()}
    assert bones["pauldron_plate"] == "arm_left"
    assert bones["pauldron_plate_mirror"] == "arm_right"
