"""Slime Knight Champion (v2) — Lineage Evolution demonstrating how v2 imports and
extends v1 (generate_slime_knight.py) with royal crown, crimson plume, gilded pauldrons,
and upgraded broadsword while keeping exact silhouette proportions & rig cohesion."""

from __future__ import annotations

import math

from asset_forge_3d import AssetModel, MaterialSpec
from generate_slime_knight import build_asset as build_slime_knight_v1


def build_asset() -> AssetModel:
    # Start from the approved base asset (lineage inheritance!)
    model = build_slime_knight_v1()
    model.name = "slime_knight_v2"
    model.metadata["version"] = "2.0"
    model.metadata["lineage"] = "slime_knight_v1 -> slime_knight_v2"
    model.metadata["tier"] = "champion"

    # Upgrade slime palette to royal teal while preserving exact texture style
    model.add_material(
        MaterialSpec(
            material_id="slime_emerald",
            base_color="#2CC0B8",
            secondary_color="#14737E",
            pattern="slime",
            noise_scale=3.6,
            noise_strength=0.25,
            octaves=3,
            roughness=0.22,
            metallic=0.0,
            gradient_axis="y",
            gradient_strength=0.24,
            gradient_bottom_color="#0F5461",
            gradient_top_color="#6DF0E8",
            edge_wear_strength=0.10,
            seed=301,
        )
    )

    # New royal champion materials
    model.add_material(
        MaterialSpec(
            material_id="royal_gold",
            base_color="#E2AC3F",
            secondary_color="#9C6B16",
            pattern="gold",
            noise_scale=6.8,
            noise_strength=0.22,
            octaves=3,
            roughness=0.26,
            metallic=0.94,
            gradient_axis="y",
            gradient_strength=0.12,
            edge_wear_strength=0.26,
            edge_wear_color="#FFE89C",
            seed=310,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="crimson_cloth",
            base_color="#C2333D",
            secondary_color="#731820",
            pattern="fabric",
            noise_scale=5.5,
            noise_strength=0.24,
            octaves=3,
            roughness=0.84,
            metallic=0.0,
            gradient_axis="y",
            gradient_strength=0.16,
            edge_wear_strength=0.10,
            seed=311,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="ruby_gem",
            base_color="#F03652",
            secondary_color="#911226",
            pattern="solid",
            noise_scale=3.0,
            noise_strength=0.08,
            roughness=0.12,
            metallic=0.15,
            edge_wear_strength=0.30,
            edge_wear_color="#FF9EB0",
            seed=312,
        )
    )

    root = model.root

    # 1. Royal Golden Crown mounted atop the helmet
    crown = root.add_group("royal_crown", position=(0.0, 0.96, 0.0))
    crown.add_cylinder("crown_band", radius=0.33, top_radius=0.35, height=0.11, sections=16, material_id="royal_gold", bone="head_helm")
    for k in range(6):
        ang = math.radians(k * 60.0 + 30.0)
        cx = math.cos(ang) * 0.335
        cz = math.sin(ang) * 0.335
        crown.add_cone(
            f"crown_spike_{k}",
            radius=0.055,
            height=0.16,
            sections=4,
            material_id="royal_gold",
            position=(cx, 0.13, cz),
            bone="head_helm",
        )
    # Center front ruby jewel
    crown.add_sphere("crown_ruby", radius=0.055, subdivisions=1, material_id="ruby_gem", position=(0.0, 0.01, 0.35), bone="head_helm")

    # 2. Crimson royal plume trailing from helmet top
    plume = root.add_group("crimson_plume", position=(0.0, 1.12, -0.10))
    plume.add_capsule("plume_top", radius=0.08, height=0.18, sections=10, material_id="crimson_cloth", position=(0.0, 0.08, -0.02), rotation_deg=(-35.0, 0.0, 0.0), bone="head_helm")
    plume.add_capsule("plume_tail", radius=0.07, height=0.22, sections=10, material_id="crimson_cloth", position=(0.0, -0.04, -0.18), rotation_deg=(-68.0, 0.0, 0.0), bone="head_helm")

    # 3. Gilded shoulder pauldrons (build left, mirror_x to right!)
    pauldron_l = root.add_group("pauldron_left", position=(-0.44, 0.56, 0.02), rotation_deg=(0.0, 0.0, 18.0))
    pauldron_l.add_sphere("pauldron_plate", radius=0.18, subdivisions=2, material_id="forged_iron", scale=(1.1, 0.65, 1.15), bone="arm_left")
    pauldron_l.add_box("pauldron_trim", size=(0.38, 0.05, 0.38), bevel=0.01, material_id="royal_gold", position=(0.0, -0.05, 0.0), bone="arm_left")
    pauldron_l.add_cone("pauldron_spike", radius=0.045, height=0.13, sections=6, material_id="royal_gold", position=(-0.05, 0.14, 0.0), rotation_deg=(0.0, 0.0, 22.0), bone="arm_left")
    root.children.append(pauldron_l.mirror_x("pauldron_right"))

    # 4. Royal cape draped down the back (-Z)
    cape = root.add_group("royal_cape", position=(0.0, 0.42, -0.40), rotation_deg=(14.0, 0.0, 0.0))
    cape.add_tapered_box("cape_cloth", bottom_size=(0.66, 0.05), top_size=(0.44, 0.04), height=0.58, bevel=0.01, material_id="crimson_cloth", bone="body")
    cape.add_box("cape_hem_gold", size=(0.67, 0.05, 0.06), material_id="royal_gold", position=(0.0, -0.27, 0.0), bone="body")

    # 5. Upgrade sword crossguard & pommel to royal gold, and shield boss to gold+ruby
    for child in root.children:
        if child.name == "arm_right":
            for sub in child.children:
                if sub.name == "sword":
                    for p in sub.parts:
                        if p.name in ("sword_guard", "sword_pommel"):
                            p.material_id = "royal_gold"
                    sub.add_sphere("sword_gem", radius=0.035, subdivisions=1, material_id="ruby_gem", position=(0.0, 0.06, 0.03), bone="arm_right")
        elif child.name == "arm_left":
            for sub in child.children:
                if sub.name == "shield":
                    for p in sub.parts:
                        if p.name in ("shield_boss", "shield_band_h"):
                            p.material_id = "royal_gold"
                    sub.add_sphere("shield_ruby", radius=0.042, subdivisions=1, material_id="ruby_gem", position=(0.0, 0.04, 0.075), bone="arm_left")

    model.align_to_ground()
    model.center_xz()
    return model
