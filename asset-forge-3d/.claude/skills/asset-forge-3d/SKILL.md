---
name: asset-forge-3d
description: Procedural 3D asset creation in Python using Asset Forge 3D (primitives, hierarchy/pivots, rigs, automatic box UVs, procedural texturing with all-direction contact AO, validation, .glb export, and 4-angle turnaround review). Use when creating or evolving 3D game assets by code without Blender MCP.
---

# Asset Forge 3D — Agent Skill Router

Use this skill whenever you need to create, modify, texture, validate, or evolve 3D game assets (`.glb`) in Python using `asset_forge_3d`.

## Core Rules (Always Follow)
1. **Generate 3D geometry by Python code** — never assemble parts one-by-one through Blender MCP.
2. **Read the project `SPEC.md` first** (scale, palette, triangle budget, coordinate system: `+Y` up, `+Z` front, `min_y == 0`).
3. **Never front-project a 2D concept image onto a 3D mesh.** Paint textures procedurally via `MaterialSpec` (or bind tileable PBR maps via `PBRTextureBinding` on box UVs).
4. **Always enable all-direction Contact AO** so crevices, joints, overhangs, and bands receive natural contact shadows in `±X, ±Y, ±Z`.
5. **Always build, validate, and visually inspect the 4-angle turnaround PNG** (`FRONT`, `SIDE`, `BACK`, `3/4 ISO`) before declaring an asset done.
6. **Follow the Lineage Workflow**: approve the base asset (`v1`) first, then create variants (`v2`, tiers, skins) by importing and extending `v1`'s `build_asset()`.

## Modular Guides (Read the Relevant One Before Coding)
- **Modeling, Primitives, Hierarchy, Rigs & UVs**: `skills/modeling-and-uv.md`
- **Procedural Texturing, Contact AO & PBR Binding**: `skills/procedural-texturing.md`
- **Validation & 4-Angle Turnaround Review Loop**: `skills/validation-and-review.md`
- **Lineage & Asset Family Evolution**: `skills/lineage-workflow.md`

## Standard Build & Review Command
```bash
python3 -m asset_forge_3d build path/to/generate_<asset>.py --out-dir out --tex-size 512
python3 -m asset_forge_3d validate out/<asset>.glb
```
Then inspect `out/<asset>_turnaround.png` to verify silhouette, proportions, texture grain, contact shadows, and ground alignment across all 4 angles.
