"""Automated pytest suite for Asset Forge 3D."""

from __future__ import annotations

import json
import struct
import sys
import warnings
from pathlib import Path

import numpy as np
from PIL import Image
import pytest
import trimesh

from asset_forge_3d import textures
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


def test_extrude_polygon_ignores_repeated_points():
    square = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)]
    expected = make_extrude_polygon(square, depth=1.0)
    repeated = {
        "closed": [*square, square[0]],
        "closed clockwise": [*square[::-1], square[-1]],
        "repeated in the middle": [square[0], square[1], square[1], *square[2:]],
        "closed with rounding": [*square, (-0.5 + 1e-13, -0.5)],
    }
    for name, points in repeated.items():
        mesh = make_extrude_polygon(points, depth=1.0)
        assert mesh.is_watertight, f"{name} polygon is not watertight"
        assert len(mesh.faces) == len(expected.faces), name
        assert mesh.volume == pytest.approx(1.0), name
    with pytest.raises(ValueError, match="3 different points"):
        make_extrude_polygon([(0.0, 0.0), (1.0, 0.0), (1.0, 0.0), (0.0, 0.0)])


def test_negative_group_scale_keeps_faces_outward(tmp_path: Path):
    box = make_box((1.0, 0.6, 0.4))
    for scale in [(-1, 1, 1), (1, -1, 1), (-1, -1, 1), (-1, -1, -1), (-2, 0.5, 1)]:
        outer = Group("outer", scale=scale)
        outer.add_part("own", box)
        outer.add_group("inner", rotation_deg=(20, 30, 0), scale=(1, 1, -1)).add_part("nested", box)
        for part, mesh in outer.flatten():
            size = abs(np.prod(scale)) * box.volume
            assert mesh.volume == pytest.approx(size), f"{part.name} is inside out with scale {scale}"

    # and the exported file shows the same, with and without the hierarchy
    model = AssetModel("flipped")
    model.add_material(MaterialSpec("iron", base_color="#49505C"))
    model.root.add_group("left", scale=(-1, 1, 1)).add_part("p", box, material_id="iron")
    model.align_to_ground()
    baked = bake_model_textures(model, atlas_size=128)
    for merged in (False, True):
        path = export_glb(model, baked, tmp_path / f"{merged}.glb", merge_by_material=merged)
        a, b, c = _world_triangles(path).reshape(-1, 3, 3).transpose(1, 0, 2)
        volume = np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0
        assert volume == pytest.approx(box.volume, abs=1e-3)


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


def _glb_nodes(path: Path) -> dict[str, dict]:
    """Nodes of a .glb by name, each with its parent name and its world matrix."""
    raw = Path(path).read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    nodes = json.loads(raw[20:20 + size])["nodes"]
    out: dict[str, dict] = {}

    def visit(index: int, parent: str | None, world: np.ndarray) -> None:
        node = nodes[index]
        world = world @ np.array(node.get("matrix", np.eye(4).ravel()), dtype=float).reshape(4, 4).T
        assert node["name"] not in out, f"duplicate node name {node['name']}"
        name = node["name"]
        if name == "world" and parent is None:
            name = None  # trimesh 4.x wraps the scene in a "world" node, newer versions do not
        else:
            out[name] = {"parent": parent, "world": world, "mesh": node.get("mesh")}
        for child in node.get("children", []):
            visit(child, name, world)

    children = {c for n in nodes for c in n.get("children", [])}
    for i in range(len(nodes)):
        if i not in children:
            visit(i, None, np.eye(4))
    return out


def _world_triangles(path: Path) -> np.ndarray:
    """All triangles in world space, winding included, in an order that does not depend on the node layout."""
    scene = trimesh.load(str(path), force="scene")
    tris = []
    for node in scene.graph.nodes_geometry:
        T, geom = scene.graph[node]
        mesh = scene.geometry[geom].copy()
        mesh.apply_transform(T)
        tris.append(mesh.triangles)
    tris = np.round(np.vstack(tris), 4) + 0.0
    rolled = [min(tuple(np.roll(t, k, axis=0).ravel()) for k in range(3)) for t in tris]
    return np.array(sorted(rolled))


def _hinged_model() -> AssetModel:
    model = AssetModel("crate")
    model.add_material(MaterialSpec("wood", base_color="#7C4E2D", pattern="wood"))
    model.add_material(MaterialSpec("iron", base_color="#49505C", pattern="metal", metallic=0.85))
    body = model.root.add_group("body")
    body.add_box("core", size=(1.0, 0.5, 0.6), material_id="wood", position=(0.0, 0.25, 0.0))
    lid = model.root.add_group("lid", position=(0.0, 0.5, 0.0), rotation_deg=(-20.0, 0.0, 0.0),
                               scale=(1.0, 1.2, 1.0), pivot=(0.0, 0.0, -0.3))
    lid.add_box("lid_wood", size=(1.0, 0.1, 0.6), material_id="wood", position=(0.0, 0.05, 0.0))
    lid.add_box("lid_band", size=(0.1, 0.12, 0.62), material_id="iron", position=(0.0, 0.05, 0.0))
    handle = lid.add_group("handle", position=(0.1, 0.05, 0.3), rotation_deg=(0.0, 35.0, 0.0), pivot=(0.02, 0.0, 0.0))
    handle.add_box("grip", size=(0.2, 0.04, 0.05), material_id="iron")
    lid.add_group("gem_socket", position=(0.0, 0.1, 0.2))
    side = model.root.add_group("side_left", position=(-0.55, 0.2, 0.0), rotation_deg=(0.0, 0.0, 15.0))
    side.add_group("ring", position=(-0.02, 0.0, 0.05)).add_box("ring_box", size=(0.05, 0.1, 0.1), material_id="iron")
    model.root.children.append(side.mirror_x("side_right"))
    flipped = model.root.add_group("flipped", position=(0.0, 0.3, 0.35), scale=(-1.0, 1.0, 1.0))
    flipped.add_tapered_box("wedge", bottom_size=(0.3, 0.1), top_size=(0.1, 0.05), height=0.1, material_id="iron")
    model.align_to_ground()
    model.center_xz()
    return model


def test_glb_keeps_groups_as_nodes_with_pivots(tmp_path: Path):
    model = _hinged_model()
    baked = bake_model_textures(model, atlas_size=128)
    nodes = _glb_nodes(export_glb(model, baked, tmp_path / "crate.glb"))

    # the model node stays at the origin, so moving it in an engine keeps the ground alignment
    assert nodes["crate"]["parent"] is None
    assert np.allclose(nodes["crate"]["world"], np.eye(4))
    assert nodes["root"]["parent"] == "crate"
    assert nodes["body"]["parent"] == nodes["lid"]["parent"] == "root"
    assert nodes["handle"]["parent"] == "lid"

    # meshes hang from their group, one per material
    assert {n for n, d in nodes.items() if d["parent"] == "lid"} == {"lid_wood", "lid_iron", "handle", "gem_socket"}
    assert nodes["lid"]["mesh"] is None and nodes["lid_wood"]["mesh"] is not None

    # groups without parts survive as attachment points
    assert nodes["gem_socket"]["mesh"] is None

    # mirroring repeats child names; node names must stay unique
    assert nodes["ring"]["parent"] == "side_left" and nodes["ring_2"]["parent"] == "side_right"

    # each node sits on the pivot of its group
    lid = next(g for g in model.root.children if g.name == "lid")
    handle = lid.children[0]
    lid_world = model.root.local_matrix() @ lid.local_matrix()
    assert np.allclose(nodes["lid"]["world"][:3, 3], (lid_world @ [*lid.pivot, 1.0])[:3])
    handle_world = lid_world @ handle.local_matrix()
    assert np.allclose(nodes["handle"]["world"][:3, 3], (handle_world @ [*handle.pivot, 1.0])[:3])


def test_glb_hierarchy_does_not_move_geometry(tmp_path: Path):
    model = _hinged_model()
    baked = bake_model_textures(model, atlas_size=128)
    split = export_glb(model, baked, tmp_path / "split.glb")
    merged = export_glb(model, baked, tmp_path / "merged.glb", merge_by_material=True)
    assert np.allclose(_world_triangles(split), _world_triangles(merged), atol=2e-4)

    # merged files keep the flat layout: one node per material and nothing else
    assert list(_glb_nodes(merged)) == ["crate_wood", "crate_iron"]
    assert all(np.allclose(n["world"], np.eye(4)) for n in _glb_nodes(merged).values())

    # same input, same bytes
    again = export_glb(_hinged_model(), baked, tmp_path / "again.glb")
    assert again.read_bytes() == split.read_bytes()


def test_glb_export_rejects_a_model_changed_after_baking(tmp_path: Path):
    model = _hinged_model()
    baked = bake_model_textures(model, atlas_size=128)
    model.root.add_box("late", size=(0.1, 0.1, 0.1), material_id="iron")
    with pytest.raises(ValueError, match="bake_model_textures"):
        export_glb(model, baked, tmp_path / "stale.glb")


def test_treasure_chest_lid_opens_on_its_hinge(tmp_path: Path):
    kit_dir = str(Path(__file__).resolve().parent.parent / "projects" / "dungeon_kit")
    if kit_dir not in sys.path:
        sys.path.insert(0, kit_dir)
    import generate_treasure_chest as chest_mod

    model = chest_mod.build_asset()
    path = export_glb(model, bake_model_textures(model, atlas_size=128), tmp_path / "chest.glb")
    scene = trimesh.load(str(path), force="scene")

    def bounds_of(group: str) -> np.ndarray:
        nodes = [n for n in scene.graph.nodes_geometry if scene.graph.transforms.parents[n] == group]
        assert nodes, f"no meshes under {group}"
        pts = [trimesh.transform_points(scene.geometry[scene.graph[n][1]].vertices, scene.graph[n][0]) for n in nodes]
        return np.array([np.vstack(pts).min(axis=0), np.vstack(pts).max(axis=0)])

    # the underside becomes visible, so wood and iron must not share a plane there
    lid_parts = {p.name: p.mesh.bounds[0][1] for g in model.root.children if g.name == "chest_lid" for p in g.parts}
    assert all(y < lid_parts["lid_wood"] - 0.002 for name, y in lid_parts.items() if name.startswith("lid_band"))

    hinge = scene.graph["chest_lid"][0][:3, 3]
    closed_lid, closed_body = bounds_of("chest_lid"), bounds_of("chest_body")
    assert hinge[2] < closed_body[0][2], "the hinge must be behind the body"

    edge = scene.graph.transforms.edge_data[(scene.graph.transforms.parents["chest_lid"], "chest_lid")]["matrix"]
    turn = trimesh.transformations.rotation_matrix(np.radians(-90.0), [1, 0, 0])
    scene.graph.update("chest_lid", scene.graph.transforms.parents["chest_lid"], matrix=edge @ turn)
    open_lid = bounds_of("chest_lid")

    assert np.allclose(bounds_of("chest_body"), closed_body)
    # wood and iron bands swing together: the whole lid ends up behind the hinge line
    assert open_lid[1][2] <= hinge[2] + 0.05
    assert open_lid[1][1] > closed_lid[1][1] + 0.2


def test_cli_build_merge_by_material(tmp_path: Path):
    from asset_forge_3d.__main__ import main

    script = tmp_path / "generate_two.py"
    script.write_text(
        "from asset_forge_3d import AssetModel, MaterialSpec\n"
        "def build_asset():\n"
        "    m = AssetModel('two')\n"
        "    m.add_material(MaterialSpec('wood', base_color='#7C4E2D'))\n"
        "    for i, name in enumerate(('a', 'b')):\n"
        "        m.root.add_group(name).add_box(name, material_id='wood', position=(i * 2.0, 0.5, 0.0))\n"
        "    return m\n"
    )
    args = ["build", str(script), "--tex-size", "128", "--no-preview", "--out-dir"]
    assert main([*args, str(tmp_path / "split")]) == 0
    assert main([*args, str(tmp_path / "merged"), "--merge-by-material"]) == 0
    assert {"two", "root", "a", "b", "a_wood", "b_wood"} == set(_glb_nodes(tmp_path / "split" / "two.glb"))
    assert ["two_wood"] == list(_glb_nodes(tmp_path / "merged" / "two.glb"))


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


def _two_material_model() -> AssetModel:
    model = AssetModel("crate")
    model.add_material(MaterialSpec("oak_wood", base_color="#7C4E2D", pattern="Wood"))
    model.add_material(MaterialSpec("iron", base_color="#49505C", pattern="metal"))
    model.root.add_box("body", size=(1.0, 0.5, 0.5), material_id="oak_wood", position=(0.0, 0.25, 0.0))
    model.root.add_box("band", size=(0.1, 0.5, 0.52), material_id="iron", position=(0.0, 0.25, 0.0))
    model.root.add_box("plain", size=(0.1, 0.1, 0.1), position=(0.8, 0.05, 0.0))
    return model


def test_validation_accepts_known_materials_and_the_default_one():
    model = _two_material_model()
    model.add_material(MaterialSpec("never_used", pattern="wod"))
    assert validate_model(model).errors == []


def test_validation_reports_a_material_that_was_never_added():
    model = _two_material_model()
    for i in range(5):
        model.root.add_box(f"leg_{i}", size=(0.1, 0.1, 0.1), material_id="oak", position=(i * 0.2, 0.05, 0.0))
    report = validate_model(model)
    assert not report.passed
    assert len(report.errors) == 1, "one message per material, not per part"
    assert "'oak'" in report.errors[0] and "leg_0" in report.errors[0] and "5 parts" in report.errors[0]
    assert "iron, oak_wood" in report.errors[0], "it lists the materials that exist"


def test_validation_reports_an_unknown_pattern():
    model = _two_material_model()
    model.materials["oak_wood"].pattern = "wod"
    report = validate_model(model)
    assert not report.passed
    assert len(report.errors) == 1
    assert "'oak_wood'" in report.errors[0] and "'wod'" in report.errors[0]
    for pattern in ("solid", "stone", "wood", "metal", "gold", "slime", "dirt", "fabric"):
        assert pattern in report.errors[0]

    # an external texture replaces the pattern, so its name does not matter
    model.materials["oak_wood"].pbr_binding = PBRTextureBinding(albedo_path="oak.png")
    assert validate_model(model).errors == []


def test_every_listed_pattern_has_its_own_look():
    rng = np.random.default_rng(0)
    pos = rng.uniform(-1.0, 1.0, (400, 3))
    normal = np.tile([0.0, 1.0, 0.0], (400, 1))
    looks = {}
    for pattern in textures.PATTERNS:
        spec = MaterialSpec("m", base_color="#7C4E2D", pattern=pattern)
        looks[pattern] = textures._evaluate_material(spec, pos, normal, np.zeros(400), np.array([[-1.0] * 3, [1.0] * 3]))
    assert np.array_equal(looks.pop("gold"), looks["metal"])
    names = sorted(looks)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            assert not np.allclose(looks[a], looks[b]), (a, b)


def _run_cli(capsys, *args) -> tuple[int, str, str]:
    from asset_forge_3d.__main__ import main

    code = main([str(a) for a in args])
    out, err = capsys.readouterr()
    return code, out, err


@pytest.mark.parametrize(
    "body, message, line",
    [
        ("    m.root.add_box('b', size=(0, 1, 1))\n", "ERROR: Box size must be positive, got (0, 1, 1)", 4),
        ("    m.root.add_box('b', sized=(1, 1, 1))\n", "ERROR: TypeError: ", 4),
        ("    m.root.add_box('b', size=(1, 1, 1)\n", "ERROR: SyntaxError: ", 4),
        ("    import module_that_does_not_exist\n", "ERROR: ModuleNotFoundError: No module named", 4),
        ("    m.add_material(MaterialSpec('w', base_color='#GGG'))\n    m.root.add_box('b', material_id='w')\n",
         "ERROR: Invalid hex color: '#GGG'", None),
        ("", "ERROR: Cannot bake textures for an empty AssetModel", None),
        ("    return 3\n", "ERROR: build_asset() must return an AssetModel, got int", None),
    ],
    ids=["value", "argument", "syntax", "import", "color", "empty", "return"],
)
def test_cli_build_reports_script_errors_in_a_few_lines(tmp_path: Path, capsys, body: str, message: str, line):
    script = tmp_path / "generate_bad.py"
    script.write_text(
        "from asset_forge_3d import AssetModel, MaterialSpec\ndef build_asset():\n    m = AssetModel('x')\n" + body + "    return m\n"
    )
    args = ["build", script, "--out-dir", tmp_path / "out", "--no-preview", "--tex-size", "64"]
    code, _, err = _run_cli(capsys, *args)
    assert code == 1
    lines = err.splitlines()
    assert lines[0].startswith(message), err
    assert len(lines) <= 3 and "--traceback" in lines[-1], err
    location = [text for text in lines if text.startswith("  at ")]
    assert bool(location) == bool(line), err
    if line:
        assert location[0].endswith(f"generate_bad.py:{line}"), err

    with pytest.raises(Exception):
        _run_cli(capsys, *args, "--traceback")


def test_cli_error_points_to_the_imported_script_that_caused_it(tmp_path: Path, capsys):
    (tmp_path / "base_for_error_test.py").write_text("def part(group):\n\n    group.add_sphere('s', radius=-1)\n")
    script = tmp_path / "generate_variant.py"
    script.write_text(
        "from asset_forge_3d import AssetModel\nimport base_for_error_test\n"
        "def build_asset():\n    m = AssetModel('x')\n    base_for_error_test.part(m.root)\n    return m\n"
    )
    code, _, err = _run_cli(capsys, "build", script, "--out-dir", tmp_path / "out")
    assert code == 1
    assert err.splitlines()[:1] == ["ERROR: Sphere radius must be positive"]
    assert err.splitlines()[1].endswith("base_for_error_test.py:3")


def test_cli_rejects_sizes_that_cannot_work(tmp_path: Path, capsys):
    for option in ("--tex-size", "--preview-size"):
        for value in ("0", "-5", "big"):
            with pytest.raises(SystemExit) as exit_info:
                _run_cli(capsys, "build", "any.py", option, value)
            assert exit_info.value.code == 2
            assert f"{option}: '{value}' is not a positive integer" in capsys.readouterr().err


def test_cli_validate_reports_unreadable_files(tmp_path: Path, capsys):
    corrupt = tmp_path / "corrupt.glb"
    corrupt.write_bytes(b"not a model")
    for path in (corrupt, tmp_path):
        code, out, err = _run_cli(capsys, "validate", path)
        assert code == 1 and err == ""
        assert "Validation: FAIL" in out and path.name in out
    code, out, _ = _run_cli(capsys, "validate", corrupt, "--json")
    assert code == 1 and json.loads(out)["passed"] is False
