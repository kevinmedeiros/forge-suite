# Lineage & Asset Family Evolution Workflow

Never create a family of related game assets from scratch one by one — silhouettes, proportions, and palettes will drift. Use the **Lineage Pattern**:

## Step 1: Lock `SPEC.md`
Define shared dimensions, triangle budgets, coordinate rules, and the shared `MaterialSpec` palette in `projects/<kit>/SPEC.md`.

## Step 2: Perfect the Base Asset (`v1`)
Build `generate_<family>.py`, iterate on its 4-angle turnaround PNG until proportions, silhouette, skeleton, and textures are approved.

## Step 3: Evolve Variants by Importing `v1`
Create `generate_<family>_v2.py` (or `_boss.py`, `_damaged.py`, `_gold.py`) by importing `v1`'s `build_asset()`:

```python
from generate_slime_knight import build_asset as build_base

def build_asset():
    model = build_base()
    model.name = "slime_knight_v2"
    model.metadata["lineage"] = "slime_knight_v1 -> slime_knight_v2"
    # Swap or add materials, attach new groups (crown, pauldrons, cape),
    # or upgrade existing part material_ids while keeping base proportions & rig!
    model.align_to_ground()
    model.center_xz()
    return model
```

## Why This Works
- **100% cohesive scale & rig**: v2 inherits exact ground contact, bone hierarchy, and core silhouette.
- **Tiny diff**: evolving a unit or prop takes ~50–100 lines of clean Python instead of rebuilding from zero.
- **Deterministic**: re-tuning v1 automatically propagates improvements to every child in the lineage.
