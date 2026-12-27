"""Asset Forge 3D — procedural 3D modeling, texturing, validation, and turnaround rendering."""

from .builder import (
    AssetModel,
    Bone,
    Group,
    Part,
    Skeleton,
    auto_box_uv,
    make_box,
    make_capsule,
    make_cone,
    make_cylinder,
    make_extrude_polygon,
    make_lathe,
    make_prism,
    make_sphere,
    make_tapered_box,
)
from .exporter import export_glb, export_obj
from .preview import render_turnaround
from .textures import (
    BakedTextureSet,
    ContactAOConfig,
    MaterialSpec,
    PBRTextureBinding,
    bake_model_textures,
)
from .validator import ValidationConfig, ValidationReport, validate_glb, validate_model

__all__ = [
    "AssetModel",
    "BakedTextureSet",
    "Bone",
    "ContactAOConfig",
    "Group",
    "MaterialSpec",
    "PBRTextureBinding",
    "Part",
    "Skeleton",
    "ValidationConfig",
    "ValidationReport",
    "auto_box_uv",
    "bake_model_textures",
    "export_glb",
    "export_obj",
    "make_box",
    "make_capsule",
    "make_cone",
    "make_cylinder",
    "make_extrude_polygon",
    "make_lathe",
    "make_prism",
    "make_sphere",
    "make_tapered_box",
    "render_turnaround",
    "validate_glb",
    "validate_model",
]

__version__ = "0.1.0"
