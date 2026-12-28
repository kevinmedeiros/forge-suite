# Procedural Texturing, All-Direction Contact AO & PBR Binding

## Defining Materials (`MaterialSpec`)
Register every `material_id` on `model.add_material(MaterialSpec(...))` using the palette from your project's `SPEC.md`:

- `pattern`:
  - `"stone"`: multi-octave speckle + carved veins/cracks.
  - `"wood"`: stretched directional grain + ring warp.
  - `"metal"` / `"gold"`: anisotropic brushed scratches + upward metallic sheen.
  - `"slime"`: soft organic blotches + bright bubble highlights.
  - `"fabric"`: subtle crosshatch weave + wear.
  - `"dirt"`: clumpy organic mottling (moss, leather, soil).
  - `"solid"`: clean glossy or matte material (eyes, gems).
- `seed`: lock an explicit integer seed per material so builds are 100% deterministic.
- `gradient_axis="y"` + `gradient_strength=0.14..0.24`: darkens the lower half slightly and brightens the top for stylized readability.
- `edge_wear_strength=0.15..0.30`: automatically detects sharp convex edges (>24°) and adds crisp edge highlights.

## All-Direction Contact Shadow / Ambient Occlusion
`ContactAOConfig` computes real 3D proximity darkening using surface-sample `cKDTree` queries in **every direction** (`±X, ±Y, ±Z` and diagonals) plus subtle ground contact AO at `y=0`:
- Default: `radius=0.28`, `strength=0.58`.
- For large architecture (pillars/walls): `radius=0.30..0.40`.
- For tiny detailed props: `radius=0.15..0.22`.
- Design parts so bands, rivets, trims, and limbs slightly touch or intersect their parent surfaces — contact AO will automatically paint crisp crevice shadows around every joint!

## External PBR Texture Binding (Optional)
If a specific art style requires an external tileable PBR image (e.g. from an image generator or CC0 library), bind it with `PBRTextureBinding(albedo_path=..., uv_tile=(2.0, 2.0))` on `MaterialSpec`.
- It tiles cleanly over the mesh's 6-direction box UVs.
- Only the albedo map is used: `roughness_path` and `normal_path` are not supported yet and only emit a warning. Set `roughness` and `metallic` on `MaterialSpec`.
- **NEVER** front-project a 2D concept art illustration onto the mesh.
