# Validation & 4-Angle Turnaround Review Loop

## Mandatory Verification Pipeline
Every asset script must pass both automated validation and visual turnaround inspection:

1. **Build & Render**:
   ```bash
   python3 -m asset_forge_3d build projects/<kit>/generate_<asset>.py --out-dir out --tex-size 512
   ```
   The build must end with `Validation: PASS`. Only this step can tell that a `material_id` was never added to the model or that a `pattern` does not exist: the exported `.glb` no longer has that information.
2. **Validate the Exported `.glb`**:
   ```bash
   python3 -m asset_forge_3d validate out/<asset>.glb --max-tris 5000
   ```
   Verify:
   - `Validation: PASS`
   - `min_y: 0.0000` (strict ground alignment)
   - `Watertight parts: N/N`
   - `UVs: OK` (all UVs inside `[0, 1]`)
   - Triangle count within the `SPEC.md` budget.
3. **Visual 4-Angle Turnaround Check**:
   Open `out/<asset>_turnaround.png` and inspect all 4 panels:
   - **FRONT (+Z)**: Primary silhouette, symmetry, face/lockplate readability.
   - **SIDE (+X)**: Depth proportions, overhangs, handles/weapons not clipping awkwardly.
   - **BACK (-Z)**: No unfinished flat backs; hinges, capes, or straps properly detailed.
   - **3/4 ISO**: Overall silhouette, material contrast, procedural grain, and all-direction contact shadows.

If anything looks off (floating part, wrong scale, flat silhouette, weak contact AO), tweak the Python script parameters and re-run until all 4 views are clean.
