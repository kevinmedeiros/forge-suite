# Asset Forge 3D

Open-source procedural 3D modeling, UV unwrapping, procedural mesh texturing (with **all-direction contact AO**), geometry validation, and headless **4-angle turnaround rendering** — built for AI coding agents (**Claude Code** and **Codex**) to author clean, game-ready `.glb` assets entirely in Python without driving Blender via MCP.

---

## Why Asset Forge 3D?

- **Code-first 3D modeling**: Build modular props, architecture, and stylized characters using composable Python primitives, hierarchical groups/pivots, mirroring, and skeleton rig metadata.
- **Automatic 6-direction Box/Triplanar UV Atlas**: Splits every part into non-overlapping directional UV islands with uniform world-space texel density and pixel bleed dilation — zero stretched textures, zero seam artifacts.
- **Procedural Mesh Texturing + All-Direction Contact AO**:
  - Deterministic 3D multi-octave fBm noise (`stone`, `wood`, `metal`, `gold`, `slime`, `fabric`, `dirt`, `solid`) keyed by `seed`.
  - **All-direction Contact Shadow / Ambient Occlusion** baked per texel via surface-sample `cKDTree` across all touching/nearby faces in `±X, ±Y, ±Z` and diagonals (plus subtle ground contact shadow at `y=0`).
  - Directional/vertical gradients and sharp convex edge wear highlights.
  - Optional external PBR texture binding (`PBRTextureBinding`) mapped cleanly onto box UVs (never front-projecting a flat concept image).
- **Headless 4-Angle Turnaround Renderer**: Pure-NumPy z-buffered studio rasterizer outputs a 2×2 PNG contact sheet (`FRONT`, `SIDE`, `BACK`, `3/4 ISO`) on Linux, macOS, and Windows with no GPU or Blender required.
- **Game-Ready Export**: Real glTF 2.0 binary (`.glb`) that keeps your groups as nodes with their pivots (open a lid, swing an arm), with embedded albedo atlas, per-material PBR `roughnessFactor` / `metallicFactor`, optional `.rig.json` skeleton sidecar, and optional `.obj` + `.mtl` + `.png`.

---

## Quickstart

### 1. Install dependencies
Requires Python 3.10+ with `numpy`, `pillow`, `scipy`, and `trimesh`. The [main README](../README.md#quick-start) covers the whole suite; for this framework alone, in a virtual environment:

```bash
python3 -m venv .venv
source .venv/bin/activate    # Windows: .\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
# or with uv:
uv pip install numpy pillow scipy trimesh pytest
```

### 2. Build a procedural asset
```bash
python3 -m asset_forge_3d build projects/dungeon_kit/generate_treasure_chest.py --out-dir out
```

This runs the full pipeline:
1. Executes `build_asset() -> AssetModel`.
2. Unwraps UVs & bakes the procedural texture atlas + all-direction contact AO.
3. Validates geometry, UV bounds, triangle budget, ground alignment (`min_y == 0`), and material/pattern names (a mistyped name is an error).
4. Exports `out/<name>.glb` (and `out/<name>.rig.json` if rigged).
5. Renders `out/<name>_turnaround.png` (4-angle studio review sheet).

### 3. Validate any exported `.glb`
```bash
python3 -m asset_forge_3d validate out/dungeon_treasure_chest.glb --max-tris 5000
```

### 4. Run tests
```bash
python3 -m pytest -v
```

---

## CLI Reference

```
python3 -m asset_forge_3d build <script.py> [options]
  --out-dir DIR          Output directory (default: out)
  --tex-size N           UV atlas resolution in pixels (default: 512)
  --preview-size N       Per-panel turnaround resolution (default: 512)
  --max-tris N           Triangle budget limit (default: 5000)
  --ao-radius R          All-direction contact AO search radius (default: 0.28)
  --ao-strength S        Contact AO darkening strength 0..1 (default: 0.58)
  --no-ao                Disable contact AO baking
  --no-preview           Skip 4-angle turnaround PNG
  --obj                  Also export .obj + .mtl + albedo .png
  --merge-by-material    Drop the group hierarchy and write one mesh per material
  --save-atlas           Also save standalone albedo atlas PNG
  --require-watertight   Fail validation if any part is not watertight

python3 -m asset_forge_3d validate <model.glb> [options]
  --max-tris N           Triangle budget limit (default: 5000)
  --require-watertight   Fail if any part is not watertight
  --json                 Print validation report as JSON
```

An error is reported in a few lines, with the line of your script that caused it. Add `--traceback` to either command to see the full Python traceback.

---

## Python API Overview

```python
from asset_forge_3d import AssetModel, MaterialSpec

def build_asset() -> AssetModel:
    model = AssetModel(name="my_crate")
    model.add_material(
        MaterialSpec(
            material_id="oak_wood",
            base_color="#825333",
            secondary_color="#4C2D19",
            pattern="wood",
            noise_scale=5.0,
            noise_strength=0.28,
            roughness=0.82,
            metallic=0.0,
            edge_wear_strength=0.16,
            seed=42,
        )
    )
    body = model.root.add_group("body")
    body.add_box("core", size=(0.8, 0.8, 0.8), bevel=0.02, material_id="oak_wood", position=(0, 0.4, 0))
    model.align_to_ground()
    model.center_xz()
    return model
```

### Groups become nodes in the `.glb`

Every `add_group()` is exported as a node with the same name, nested the same way, with its origin on the group `pivot`. Its meshes hang below it, one per material (`chest_lid_oak_wood`, `chest_lid_forged_iron`). Rotate the node in the engine to animate it, for example with three.js:

```js
gltf.scene.getObjectByName('chest_lid').rotation.x = THREE.MathUtils.degToRad(-70); // opens the demo chest
```

- The top node has the model name and sits at the origin, so moving it keeps the ground alignment.
- Groups without parts are kept too. Use them as attachment points.
- Repeated names get a numeric suffix (`ring`, `ring_2`), because node names must be unique.
- Each group costs one draw call per material it uses. For static props, `--merge-by-material` (or `export_glb(..., merge_by_material=True)`) writes one mesh per material instead.

### Available Primitives (`Group.add_*` & `make_*`)
- `box(size, bevel)` & `tapered_box(bottom_size, top_size, height, bevel)`
- `cylinder(radius, height, sections, top_radius)` & `cone(radius, height, sections)`
- `sphere(radius, subdivisions)` & `capsule(radius, height, sections)`
- `prism(sides, radius, height)`
- `extrude_polygon(points_2d, depth, axis)`
- `lathe(profile_2d, sections)`
- Group helpers: `.translate()`, `.rotate_deg()`, `.scale_by()`, `.mirror_x(name, bone_map=...)` (swaps left/right bones by name), `pivot=(x, y, z)`

---

## Using with Claude Code & Codex

This repo ships ready-to-use agent skills in all standard discovery paths:
- **Root**: `SKILL.md` + modular guides in `skills/`
- **Claude Code**: `.claude/skills/asset-forge-3d/SKILL.md`
- **Codex / Agents**: `.agents/skills/asset-forge-3d/SKILL.md` and `.codex/skills/asset-forge-3d/SKILL.md`

Point Claude Code or Codex at this repository (or copy the skill folder into your game repo) and ask it to follow `SPEC.md` and build new assets or evolve existing lineages.
