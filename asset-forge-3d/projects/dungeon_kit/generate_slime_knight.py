"""Slime Knight (Base v1) — stylized dungeon creature with gelatinous slime body,
iron kettle-helm, kite shield, short sword, and basic animation skeleton."""

from __future__ import annotations

from asset_forge_3d import AssetModel, MaterialSpec


def build_asset() -> AssetModel:
    model = AssetModel(
        name="slime_knight_v1",
        metadata={
            "kit": "dungeon_kit",
            "category": "character",
            "family": "slime_knight",
            "version": "1.0",
        },
    )

    # Materials
    model.add_material(
        MaterialSpec(
            material_id="slime_emerald",
            base_color="#38C97E",
            secondary_color="#198754",
            pattern="slime",
            noise_scale=3.6,
            noise_strength=0.25,
            octaves=3,
            roughness=0.24,
            metallic=0.0,
            gradient_axis="y",
            gradient_strength=0.22,
            gradient_bottom_color="#136842",
            gradient_top_color="#67E8A5",
            edge_wear_strength=0.10,
            seed=301,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="forged_iron",
            base_color="#5A6370",
            secondary_color="#333942",
            pattern="metal",
            noise_scale=5.8,
            noise_strength=0.22,
            octaves=3,
            roughness=0.36,
            metallic=0.88,
            gradient_axis="y",
            gradient_strength=0.14,
            edge_wear_strength=0.30,
            edge_wear_color="#A8B3C4",
            seed=302,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="oak_wood",
            base_color="#805130",
            secondary_color="#4B2C17",
            pattern="wood",
            noise_scale=5.5,
            noise_strength=0.26,
            octaves=3,
            roughness=0.80,
            metallic=0.0,
            gradient_axis="y",
            gradient_strength=0.14,
            edge_wear_strength=0.16,
            seed=303,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="eye_gloss",
            base_color="#181C24",
            secondary_color="#090B0E",
            pattern="solid",
            noise_scale=2.0,
            noise_strength=0.04,
            roughness=0.12,
            metallic=0.0,
            gradient_axis=None,
            edge_wear_strength=0.0,
            seed=304,
        )
    )
    model.add_material(
        MaterialSpec(
            material_id="leather_strap",
            base_color="#5B3924",
            secondary_color="#3A2214",
            pattern="dirt",
            noise_scale=6.0,
            noise_strength=0.20,
            roughness=0.85,
            metallic=0.0,
            edge_wear_strength=0.14,
            seed=305,
        )
    )

    # Basic animation skeleton
    skel = model.skeleton
    skel.add_bone("root", parent=None, head=(0.0, 0.0, 0.0), tail=(0.0, 0.35, 0.0))
    skel.add_bone("body", parent="root", head=(0.0, 0.35, 0.0), tail=(0.0, 0.72, 0.0))
    skel.add_bone("head_helm", parent="body", head=(0.0, 0.72, 0.0), tail=(0.0, 1.05, 0.0))
    skel.add_bone("arm_left", parent="body", head=(-0.38, 0.42, 0.05), tail=(-0.56, 0.42, 0.12))
    skel.add_bone("arm_right", parent="body", head=(0.38, 0.42, 0.05), tail=(0.56, 0.42, 0.12))

    root = model.root

    # 1. Plump slime body (squash-and-stretch blob silhouette)
    body = root.add_group("slime_body")
    body.add_sphere(
        "body_main",
        radius=0.40,
        subdivisions=2,
        material_id="slime_emerald",
        position=(0.0, 0.38, 0.0),
        scale=(1.12, 0.94, 1.06),
        bone="body",
    )
    # Soft base skirt puddle so slime sits solidly on ground
    body.add_cylinder(
        "body_base_skirt",
        radius=0.46,
        top_radius=0.38,
        height=0.18,
        sections=16,
        material_id="slime_emerald",
        position=(0.0, 0.09, 0.0),
        bone="root",
    )
    # Cute little slime drip nubs around base
    for idx, (dx, dz, r) in enumerate(((-0.36, 0.24, 0.11), (0.34, 0.22, 0.10), (-0.28, -0.32, 0.12), (0.30, -0.28, 0.10))):
        body.add_sphere(f"drip_{idx}", radius=r, subdivisions=1, material_id="slime_emerald", position=(dx, r * 0.75, dz), scale=(1.1, 0.75, 1.1), bone="root")

    # Expressive glossy eyes on front (+Z)
    eyes = body.add_group("eyes", position=(0.0, 0.44, 0.38))
    eyes.add_capsule("eye_left", radius=0.055, height=0.06, sections=12, material_id="eye_gloss", position=(-0.13, 0.0, 0.0), bone="body")
    eyes.add_capsule("eye_right", radius=0.055, height=0.06, sections=12, material_id="eye_gloss", position=(0.13, 0.0, 0.0), bone="body")

    # Leather belt around slime waist
    body.add_cylinder("waist_belt", radius=0.45, top_radius=0.44, height=0.07, sections=16, material_id="leather_strap", position=(0.0, 0.24, 0.0), bone="body")
    body.add_box("belt_buckle", size=(0.12, 0.10, 0.05), bevel=0.01, material_id="forged_iron", position=(0.0, 0.24, 0.45), bone="body")

    # 2. Iron kettle-helmet perched on top
    helm = root.add_group("helmet", position=(0.0, 0.66, 0.0))
    helm_profile = [
        (0.46, 0.00),
        (0.48, 0.04),
        (0.39, 0.08),
        (0.37, 0.22),
        (0.28, 0.34),
        (0.14, 0.41),
        (0.00, 0.44),
    ]
    helm.add_lathe("helm_dome", profile_2d=helm_profile, sections=16, material_id="forged_iron", bone="head_helm")
    helm.add_box("helm_crest_ridge", size=(0.06, 0.10, 0.56), bevel=0.01, material_id="forged_iron", position=(0.0, 0.39, 0.0), bone="head_helm")
    # Nose guard descending over front
    helm.add_box("nose_guard", size=(0.055, 0.16, 0.05), bevel=0.008, material_id="forged_iron", position=(0.0, -0.04, 0.42), bone="head_helm")

    # 3. Left arm + wooden/iron kite shield
    arm_l = root.add_group("arm_left", position=(-0.48, 0.40, 0.08))
    arm_l.add_sphere("hand_left", radius=0.11, subdivisions=1, material_id="slime_emerald", position=(0.0, 0.0, 0.0), bone="arm_left")
    shield_pts = [
        (-0.22, 0.24),
        (0.22, 0.24),
        (0.24, 0.02),
        (0.14, -0.18),
        (0.0, -0.32),
        (-0.14, -0.18),
        (-0.24, 0.02),
    ]
    shield_g = arm_l.add_group("shield", position=(-0.09, 0.02, 0.10), rotation_deg=(0.0, -30.0, 0.0))
    shield_g.add_extrude_polygon("shield_wood", points_2d=shield_pts, depth=0.055, axis="z", material_id="oak_wood", bone="arm_left")
    shield_g.add_box("shield_boss", size=(0.12, 0.12, 0.08), bevel=0.02, material_id="forged_iron", position=(0.0, 0.04, 0.03), bone="arm_left")
    shield_g.add_box("shield_band_h", size=(0.46, 0.045, 0.068), material_id="forged_iron", position=(0.0, 0.04, 0.0), bone="arm_left")

    # 4. Right arm + short knight sword
    arm_r = root.add_group("arm_right", position=(0.48, 0.40, 0.10))
    arm_r.add_sphere("hand_right", radius=0.11, subdivisions=1, material_id="slime_emerald", position=(0.0, 0.0, 0.0), bone="arm_right")
    sword = arm_r.add_group("sword", position=(0.05, 0.02, 0.08), rotation_deg=(28.0, 0.0, -14.0))
    sword.add_cylinder("sword_grip", radius=0.028, height=0.18, sections=10, material_id="leather_strap", position=(0.0, -0.04, 0.0), bone="arm_right")
    sword.add_sphere("sword_pommel", radius=0.048, subdivisions=1, material_id="forged_iron", position=(0.0, -0.15, 0.0), bone="arm_right")
    sword.add_box("sword_guard", size=(0.22, 0.045, 0.055), bevel=0.008, material_id="forged_iron", position=(0.0, 0.06, 0.0), bone="arm_right")
    sword.add_tapered_box(
        "sword_blade",
        bottom_size=(0.085, 0.028),
        top_size=(0.045, 0.018),
        height=0.52,
        bevel=0.005,
        material_id="forged_iron",
        position=(0.0, 0.34, 0.0),
        bone="arm_right",
    )
    sword.add_cone("sword_tip", radius=0.036, height=0.12, sections=4, material_id="forged_iron", position=(0.0, 0.65, 0.0), rotation_deg=(0.0, 45.0, 0.0), bone="arm_right")

    model.align_to_ground()
    model.center_xz()
    return model
