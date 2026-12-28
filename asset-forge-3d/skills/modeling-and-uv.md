# Modeling, Hierarchy, Rigs & Clean UVs

## Coordinate System
- `+Y` is Up, `+Z` is Front (face/lockplate/eyes), `+X` is Right.
- 1 unit = 1 meter.
- Always finish `build_asset()` with:
  ```python
  model.align_to_ground()
  model.center_xz()
  return model
  ```

## Choosing the Right Primitive
- **Beveled blocks & architecture**: `add_box(..., bevel=0.02)`, `add_tapered_box(bottom_size, top_size, height, bevel=0.02)`.
- **Columns, shafts, barrels, rivets**: `add_prism(sides=8, ...)`, `add_cylinder(radius, height, top_radius=...)`.
- **Arches, shields, blades, custom silhouettes**: `add_extrude_polygon(points_2d, depth, axis="x"|"y"|"z")`.
- **Helmets, goblets, pillars, potions**: `add_lathe(profile_2d=[(r, y), ...], sections=16)`.
- **Organic stylized blobs & limbs**: `add_sphere(radius, subdivisions=2, scale=...)`, `add_capsule(radius, height)`.

## Hierarchy, Pivots & Mirroring
- Group logical sub-assemblies with `root.add_group("name", position=..., rotation_deg=..., pivot=...)`.
- Each group is exported as a `.glb` node with the same name and its origin on `pivot`. Put everything that moves together in one group and place the pivot on the joint (hinge, shoulder, wheel axle), so the engine can animate it by rotating the node.
- An empty group is exported as an attachment point (weapon hand, muzzle, gem socket).
- For static props with many groups, build with `--merge-by-material` to write one mesh per material and save draw calls. Nothing can be animated separately in that file.
- For symmetric limbs, pauldrons, handles, or brackets, build **one side only** (left `-X`) and mirror it with `mirror_x()`:
  ```python
  root.children.append(pauldron_l.mirror_x("pauldron_right"))
  ```
  `mirror_x()` automatically flips triangle winding so outward normals stay valid, and swaps left/right bones by name (`arm_left` -> `arm_right`). Pass `bone_map={"source": "target"}` for bones named differently, or `{"name": "name"}` to keep a part on its original bone.

## Skeleton / Rig Metadata
- For characters or animated props, register bones on `model.skeleton.add_bone(name, parent, head, tail)` and pass `bone="bone_name"` when adding parts.
- `export_glb()` embeds the rig in glTF metadata and writes `<name>.rig.json`.

## Automatic Box / Triplanar UVs
- You do **not** hand-unwrap UVs. `bake_model_textures()` splits every part into directional islands (`+X, -X, +Y, -Y, +Z, -Z`; surfaces that would overlap in the same direction, such as a table top and its base, get separate islands) with uniform world-space texel density and pixel-bleed dilation, guaranteeing zero overlapping faces and zero stretched UVs.
