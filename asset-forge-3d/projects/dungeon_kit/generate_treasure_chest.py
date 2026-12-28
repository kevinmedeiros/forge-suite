"""Dungeon Treasure Chest — multi-part prop with procedural oak wood planks,
arched barrel lid (extruded polygon), forged iron bands with rivets, and brass lockplate."""

from __future__ import annotations

import math

from asset_forge_3d import AssetModel, MaterialSpec


def _arch_lid_profile(half_w: float, base_h: float, arch_h: float, steps: int = 8) -> list[tuple[float, float]]:
    """2D profile (z, y) for an arched barrel chest lid."""
    pts = [(-half_w, 0.0), (half_w, 0.0)]
    for i in range(steps + 1):
        ang = math.pi * (i / steps)
        z = math.cos(ang) * half_w
        y = base_h + math.sin(ang) * arch_h
        pts.append((z, y))
    return pts


def build_asset() -> AssetModel:
    model = AssetModel(
        name="dungeon_treasure_chest",
        metadata={"kit": "dungeon_kit", "category": "prop", "version": "1.0"},
    )

    model.add_material(
        MaterialSpec(
            material_id="oak_wood",
            base_color="#825333",
            secondary_color="#4C2D19",
            pattern="wood",
            noise_scale=5.2,
            noise_strength=0.28,
            octaves=3,
            roughness=0.82,
            metallic=0.0,
            gradient_axis="y",
            gradient_strength=0.16,
            edge_wear_strength=0.16,
            edge_wear_color="#B6845E",
            seed=201,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="forged_iron",
            base_color="#454B55",
            secondary_color="#262A31",
            pattern="metal",
            noise_scale=6.5,
            noise_strength=0.24,
            octaves=3,
            roughness=0.38,
            metallic=0.88,
            gradient_axis="y",
            gradient_strength=0.12,
            edge_wear_strength=0.30,
            edge_wear_color="#909AA8",
            seed=202,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="royal_gold",
            base_color="#DCA63E",
            secondary_color="#986919",
            pattern="gold",
            noise_scale=7.0,
            noise_strength=0.22,
            octaves=3,
            roughness=0.28,
            metallic=0.92,
            gradient_axis="y",
            gradient_strength=0.10,
            edge_wear_strength=0.25,
            edge_wear_color="#FFE08A",
            seed=203,
        )
    )

    root = model.root

    # 1. Chest wooden base body (slightly tapered upward for stylized chunkiness)
    body = root.add_group("chest_body")
    body.add_tapered_box(
        "wood_core",
        bottom_size=(0.94, 0.56),
        top_size=(1.02, 0.62),
        height=0.46,
        bevel=0.02,
        material_id="oak_wood",
        position=(0.0, 0.27, 0.0),
    )

    # Feet blocks at four corners
    for sx in (-1, 1):
        for sz in (-1, 1):
            body.add_box(
                f"foot_{sx}_{sz}",
                size=(0.14, 0.06, 0.14),
                bevel=0.01,
                material_id="forged_iron",
                position=(sx * 0.41, 0.03, sz * 0.22),
            )

    # Horizontal plank trim strips on front & back for wood relief
    for sz in (-1, 1):
        for py in (0.16, 0.30, 0.43):
            body.add_box(
                f"plank_trim_{sz}_{py:.2f}",
                size=(0.96, 0.025, 0.03),
                material_id="oak_wood",
                position=(0.0, py, sz * 0.295),
            )

    # 2. Arched vaulted barrel lid (extruded along X). The pivot is the back hinge, so rotating the
    # "chest_lid" node around X in the engine opens it (negative angles).
    lid = root.add_group("chest_lid", position=(0.0, 0.50, 0.0), pivot=(0.0, 0.0, -0.34))
    lid_profile = _arch_lid_profile(half_w=0.315, base_h=0.05, arch_h=0.24, steps=10)
    lid.add_extrude_polygon("lid_wood", points_2d=lid_profile, depth=1.04, axis="x", material_id="oak_wood")

    # 3. Forged iron straps wrapping base & lid (left, center-left, center-right, right)
    straps = root.add_group("iron_straps")
    # The bands reach 5 mm below the lid wood: on the same plane they would flicker once the lid is open
    band_profile = _arch_lid_profile(half_w=0.332, base_h=0.055, arch_h=0.258, steps=10)
    for idx, bx in enumerate((-0.47, -0.18, 0.18, 0.47)):
        # Lower vertical band around chest body
        straps.add_box(f"lower_band_{idx}", size=(0.075, 0.48, 0.65), bevel=0.008, material_id="forged_iron", position=(bx, 0.28, 0.0))
        # Upper arched band over barrel lid (moves with the lid)
        lid.add_extrude_polygon(
            f"lid_band_{idx}",
            points_2d=band_profile,
            depth=0.08,
            axis="x",
            material_id="forged_iron",
            position=(bx, -0.005, 0.0),
        )

    # Horizontal rim collar between body and lid
    straps.add_box("rim_collar", size=(1.07, 0.06, 0.66), bevel=0.01, material_id="forged_iron", position=(0.0, 0.50, 0.0))

    # 4. Ornate gold lockplate & clasp on front (+Z)
    lock = root.add_group("lock_assembly", position=(0.0, 0.47, 0.335))
    lock.add_box("lock_plate", size=(0.18, 0.22, 0.045), bevel=0.01, material_id="royal_gold")
    lock.add_box("lock_clasp", size=(0.08, 0.12, 0.055), bevel=0.008, material_id="royal_gold", position=(0.0, 0.06, 0.01))
    lock.add_box("keyhole", size=(0.03, 0.065, 0.02), material_id="forged_iron", position=(0.0, -0.02, 0.022))

    # 5. Side carrying handles (build left handle, mirror to right!)
    handle_l = root.add_group("handle_left", position=(-0.52, 0.30, 0.0))
    handle_l.add_box("handle_mount", size=(0.04, 0.12, 0.22), bevel=0.008, material_id="royal_gold")
    handle_l.add_box("handle_bar", size=(0.04, 0.035, 0.18), material_id="forged_iron", position=(-0.05, -0.05, 0.0))
    handle_l.add_box("handle_arm_f", size=(0.07, 0.03, 0.03), material_id="forged_iron", position=(-0.025, -0.02, 0.08))
    handle_l.add_box("handle_arm_b", size=(0.07, 0.03, 0.03), material_id="forged_iron", position=(-0.025, -0.02, -0.08))
    root.children.append(handle_l.mirror_x("handle_right"))

    # 6. Back hinges (-Z)
    for hx in (-0.30, 0.30):
        straps.add_cylinder(
            f"hinge_{hx:.1f}",
            radius=0.028,
            height=0.11,
            sections=10,
            material_id="forged_iron",
            position=(hx, 0.50, -0.34),
            rotation_deg=(0.0, 0.0, 90.0),
        )

    model.align_to_ground()
    model.center_xz()
    return model
