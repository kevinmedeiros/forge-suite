"""Modular Dungeon Stone Pillar — architecture piece with stepped plinth, octagonal shaft,
iron reinforcement bands, corbel capital, and procedural stone + contact AO."""

from __future__ import annotations

import math

from asset_forge_3d import AssetModel, MaterialSpec


def build_asset() -> AssetModel:
    model = AssetModel(
        name="dungeon_stone_pillar",
        metadata={"kit": "dungeon_kit", "category": "architecture", "version": "1.0"},
    )

    # Shared dungeon_kit materials
    model.add_material(
        MaterialSpec(
            material_id="dungeon_stone",
            base_color="#7E838C",
            secondary_color="#4E535D",
            pattern="stone",
            noise_scale=3.8,
            noise_strength=0.28,
            octaves=3,
            roughness=0.88,
            metallic=0.0,
            gradient_axis="y",
            gradient_strength=0.18,
            edge_wear_strength=0.22,
            edge_wear_color="#B2B7C0",
            seed=101,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="dark_stone",
            base_color="#5A5F69",
            secondary_color="#383C44",
            pattern="stone",
            noise_scale=4.2,
            noise_strength=0.30,
            octaves=3,
            roughness=0.90,
            metallic=0.0,
            gradient_axis="y",
            gradient_strength=0.16,
            edge_wear_strength=0.20,
            edge_wear_color="#898F9B",
            seed=102,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="forged_iron",
            base_color="#464D58",
            secondary_color="#282C34",
            pattern="metal",
            noise_scale=6.0,
            noise_strength=0.24,
            octaves=3,
            roughness=0.40,
            metallic=0.86,
            gradient_axis="y",
            gradient_strength=0.10,
            edge_wear_strength=0.28,
            edge_wear_color="#8D96A6",
            seed=103,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="moss_stone",
            base_color="#557247",
            secondary_color="#354A2B",
            pattern="dirt",
            noise_scale=5.5,
            noise_strength=0.30,
            octaves=3,
            roughness=0.92,
            metallic=0.0,
            gradient_axis="y",
            gradient_strength=0.12,
            edge_wear_strength=0.08,
            seed=104,
        )
    )

    root = model.root

    # 1. Stepped plinth base
    base = root.add_group("plinth_base")
    base.add_box("plinth_lower", size=(0.94, 0.22, 0.94), bevel=0.03, material_id="dark_stone", position=(0.0, 0.11, 0.0))
    base.add_tapered_box(
        "plinth_mid",
        bottom_size=(0.82, 0.82),
        top_size=(0.68, 0.68),
        height=0.18,
        bevel=0.02,
        material_id="dungeon_stone",
        position=(0.0, 0.31, 0.0),
    )
    base.add_prism("plinth_collar", sides=8, radius=0.36, height=0.10, material_id="dark_stone", position=(0.0, 0.45, 0.0))

    # Subtle moss patches hugging the plinth base
    base.add_box("moss_patch_front", size=(0.34, 0.07, 0.14), bevel=0.02, material_id="moss_stone", position=(-0.20, 0.23, 0.38))
    base.add_box("moss_patch_side", size=(0.14, 0.06, 0.28), bevel=0.02, material_id="moss_stone", position=(0.38, 0.22, -0.15))

    # 2. Octagonal main shaft with stacked stone drum segments
    shaft = root.add_group("shaft")
    shaft.add_prism("shaft_lower", sides=8, radius=0.30, height=0.62, material_id="dungeon_stone", position=(0.0, 0.81, 0.0))
    shaft.add_prism("shaft_mid", sides=8, radius=0.29, height=0.64, material_id="dungeon_stone", position=(0.0, 1.44, 0.0))
    shaft.add_prism("shaft_upper", sides=8, radius=0.28, height=0.58, material_id="dungeon_stone", position=(0.0, 2.05, 0.0))

    # 3. Iron reinforcement bands + rivets at drum joints
    bands = root.add_group("iron_bands")
    for idx, y_band in enumerate((1.12, 1.76)):
        bands.add_prism(f"iron_band_{idx}", sides=8, radius=0.325, height=0.09, material_id="forged_iron", position=(0.0, y_band, 0.0))
        for k in range(8):
            ang = math.radians(k * 45.0 + 22.5)
            rx = math.cos(ang) * 0.315
            rz = math.sin(ang) * 0.315
            bands.add_box(
                f"rivet_{idx}_{k}",
                size=(0.04, 0.04, 0.04),
                material_id="forged_iron",
                position=(rx, y_band, rz),
                rotation_deg=(0.0, -math.degrees(ang), 0.0),
            )

    # 4. Flared corbel capital at top
    cap = root.add_group("capital")
    cap.add_prism("cap_neck", sides=8, radius=0.33, height=0.10, material_id="dark_stone", position=(0.0, 2.39, 0.0))
    cap.add_tapered_box(
        "cap_flare",
        bottom_size=(0.64, 0.64),
        top_size=(0.88, 0.88),
        height=0.22,
        bevel=0.025,
        material_id="dungeon_stone",
        position=(0.0, 2.55, 0.0),
    )
    cap.add_box("cap_abacus", size=(0.98, 0.16, 0.98), bevel=0.025, material_id="dark_stone", position=(0.0, 2.74, 0.0))

    # 5. Decorative side corbel brackets (front/back/sides)
    for idx, (dx, dz, ry) in enumerate(((0.0, 0.36, 0.0), (0.0, -0.36, 180.0), (0.36, 0.0, 90.0), (-0.36, 0.0, -90.0))):
        cap.add_tapered_box(
            f"corbel_{idx}",
            bottom_size=(0.18, 0.14),
            top_size=(0.24, 0.24),
            height=0.22,
            bevel=0.015,
            material_id="dark_stone",
            position=(dx, 2.50, dz),
            rotation_deg=(0.0, ry, 0.0),
        )

    model.align_to_ground()
    model.center_xz()
    return model
