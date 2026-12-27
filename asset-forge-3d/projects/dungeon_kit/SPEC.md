# Dungeon Kit — Visual & Technical Specification

All scripts in `projects/dungeon_kit/` must obey this specification so every modular prop, architecture piece, and character looks like it belongs in the same game.

## 1. Coordinate & Scale Standards
- **Up axis**: `+Y` | **Front**: `+Z` | **Right**: `+X`
- **Ground alignment**: `min_y == 0.0` (call `model.align_to_ground()` at the end of `build_asset()`).
- **Units**: 1.0 unit = 1.0 meter.
  - Architecture (pillars, walls): height `2.6 m – 3.2 m`, footprint grid `0.8 m – 1.0 m`.
  - Props (chests, barrels, crates): height `0.6 m – 1.1 m`.
  - Characters (Slime Knight family): height `1.0 m – 1.45 m`.

## 2. Triangle Budgets
| Asset Class | Max Triangles | Atlas Resolution |
|---|---|---|
| Modular Architecture | 2,500 | 512×512 or 1024×1024 |
| Hero Props | 3,500 | 512×512 |
| Characters / Enemies | 4,000 | 512×512 |

## 3. Shared Color Palette (Stylized Warm-Cool Dungeon)
| Material ID | Pattern | Base Hex | Secondary Hex | Roughness | Metallic |
|---|---|---|---|---|---|
| `dungeon_stone` | `stone` | `#7A7F88` | `#4E535C` | 0.88 | 0.0 |
| `dark_stone` | `stone` | `#555A64` | `#363A42` | 0.90 | 0.0 |
| `moss_stone` | `dirt` | `#58734A` | `#394D31` | 0.92 | 0.0 |
| `oak_wood` | `wood` | `#7C5032` | `#4E2F1B` | 0.82 | 0.0 |
| `forged_iron` | `metal` | `#464C56` | `#2B2F37` | 0.42 | 0.85 |
| `royal_gold` | `gold` | `#D9A441` | `#9A6B1C` | 0.30 | 0.92 |
| `slime_emerald` | `slime` | `#39C97E` | `#1C8A57` | 0.25 | 0.0 |
| `slime_royal` | `slime` | `#2CB5B0` | `#16737D` | 0.22 | 0.0 |
| `crimson_cloth` | `fabric` | `#B8333B` | `#741B22` | 0.85 | 0.0 |
| `ruby_gem` | `solid` | `#E63950` | `#8C1629` | 0.15 | 0.1 |
| `eye_gloss` | `solid` | `#1A1D24` | `#0B0D12` | 0.12 | 0.0 |

## 4. Texturing & Contact Shadow Rules
- Every material uses procedural 3D noise (`seed` locked per asset) + convex edge wear + subtle vertical gradient.
- **All-direction Contact AO** is always enabled (`radius=0.25–0.32`, `strength=0.55–0.65`) so crevices under overhangs, around iron straps, and between modular segments naturally darken.
- Never project a flat 2D concept image onto a mesh.

## 5. Lineage Workflow
1. Build and visually approve the base asset (`generate_slime_knight.py`) via its 4-angle turnaround PNG.
2. Create evolutions (`generate_slime_knight_v2.py`) by importing the base builder and adding/modifying parts so silhouette, scale, and rig stay 100% cohesive.
