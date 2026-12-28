"""CLI entry point for Asset Forge 3D: build & validate."""

from __future__ import annotations

import argparse
import importlib.util
import sys
import traceback
from pathlib import Path

from .builder import AssetModel
from .exporter import export_glb, export_obj
from .preview import render_turnaround
from .textures import ContactAOConfig, bake_model_textures
from .validator import ValidationConfig, validate_glb, validate_model


PACKAGE_DIR = Path(__file__).resolve().parent


def _positive_int(text: str) -> int:
    if not text.isdecimal() or int(text) < 1:
        raise argparse.ArgumentTypeError(f"'{text}' is not a positive integer")
    return int(text)


def _error_location(ex: Exception, script_dir: Path) -> str | None:
    """'file:line' of the asset script (or of a module next to it) where the error happened, if it was there."""
    places = [(frame.filename, frame.lineno) for frame in traceback.extract_tb(ex.__traceback__)]
    if isinstance(ex, SyntaxError) and ex.filename:
        places.append((ex.filename, ex.lineno))
    for filename, line in reversed(places):
        path = Path(filename)
        if path.is_relative_to(script_dir) and not path.is_relative_to(PACKAGE_DIR) and "site-packages" not in path.parts:
            return f"{path.relative_to(Path.cwd()) if path.is_relative_to(Path.cwd()) else path}:{line}"
    return None


def _describe_error(ex: Exception, script_dir: Path | None) -> str:
    if isinstance(ex, (ValueError, OSError)) and not isinstance(ex, UnicodeError):
        text = str(ex)  # written for people; other types need their name to make sense ("KeyError: 'body'")
    else:
        summary = traceback.format_exception_only(type(ex), ex)
        text = summary[-1 if isinstance(ex, SyntaxError) else 0].strip()
    location = _error_location(ex, script_dir) if script_dir else None
    return f"ERROR: {text}\n" + (f"  at {location}\n" if location else "") + "Add --traceback to see the full error."


def _load_script_model(script_path: Path) -> AssetModel:
    if not script_path.exists():
        raise FileNotFoundError(f"Script not found: {script_path}")

    script_dir = str(script_path.resolve().parent)
    if script_dir not in sys.path:
        sys.path.insert(0, script_dir)

    spec = importlib.util.spec_from_file_location(script_path.stem, str(script_path))
    if spec is None or spec.loader is None:
        raise ValueError(f"Could not load module from {script_path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[script_path.stem] = module
    spec.loader.exec_module(module)

    builder_fn = getattr(module, "build_asset", None) or getattr(module, "build", None)
    if builder_fn is None or not callable(builder_fn):
        raise ValueError(f"{script_path} must define a callable build_asset() -> AssetModel")

    model = builder_fn()
    if not isinstance(model, AssetModel):
        raise ValueError(f"build_asset() must return an AssetModel, got {type(model).__name__}")
    return model


def cmd_build(args: argparse.Namespace) -> int:
    script_path = Path(args.script).resolve()
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    model = _load_script_model(script_path)
    ao_cfg = ContactAOConfig(
        enabled=not args.no_ao,
        radius=args.ao_radius,
        strength=args.ao_strength,
    )
    baked = bake_model_textures(model, atlas_size=args.tex_size, ao_config=ao_cfg)
    val_cfg = ValidationConfig(max_triangles=args.max_tris, require_watertight=args.require_watertight)
    report = validate_model(model, baked=baked, config=val_cfg)

    glb_path = export_glb(model, baked, out_dir / f"{model.name}.glb", merge_by_material=args.merge_by_material)
    print(f"GLB exported:      {glb_path}")

    if args.save_atlas:
        atlas_path = out_dir / f"{model.name}_albedo.png"
        baked.albedo_image.save(str(atlas_path))
        print(f"Atlas saved:       {atlas_path}")

    if args.obj:
        obj_path, tex_path = export_obj(model, baked, out_dir)
        print(f"OBJ exported:      {obj_path} (+ {tex_path.name})")

    if not args.no_preview:
        png_path = render_turnaround(
            baked,
            out_dir / f"{model.name}_turnaround.png",
            panel_size=args.preview_size,
            validation=report,
        )
        print(f"4-angle preview:   {png_path}")

    print(report.to_text())
    return 0 if report.passed else 1


def cmd_validate(args: argparse.Namespace) -> int:
    val_cfg = ValidationConfig(max_triangles=args.max_tris, require_watertight=args.require_watertight)
    report = validate_glb(args.model, config=val_cfg)
    if args.json:
        print(report.to_json())
    else:
        print(report.to_text())
    return 0 if report.passed else 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="asset_forge_3d",
        description="Asset Forge 3D — procedural 3D modeling, texturing, validation & 4-angle turnaround CLI",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_build = sub.add_parser("build", help="Build a procedural 3D asset script into .glb and 4-angle preview PNG")
    p_build.add_argument("script", help="Path to Python asset script defining build_asset() -> AssetModel")
    p_build.add_argument("--out-dir", default="out", help="Output directory (default: out)")
    p_build.add_argument("--tex-size", type=_positive_int, default=512, help="Baked UV atlas resolution (default: 512)")
    p_build.add_argument("--preview-size", type=_positive_int, default=512, help="Per-angle preview panel size (default: 512)")
    p_build.add_argument("--max-tris", type=int, default=5000, help="Triangle budget limit (default: 5000)")
    p_build.add_argument("--ao-radius", type=float, default=0.28, help="Contact AO search radius (default: 0.28)")
    p_build.add_argument("--ao-strength", type=float, default=0.58, help="Contact AO darkening strength (default: 0.58)")
    p_build.add_argument("--no-ao", action="store_true", help="Disable contact AO baking")
    p_build.add_argument("--no-preview", action="store_true", help="Skip 4-angle turnaround PNG")
    p_build.add_argument("--obj", action="store_true", help="Also export .obj + .mtl + .png")
    p_build.add_argument("--merge-by-material", action="store_true", help="Drop the group hierarchy and write one mesh per material (static props)")
    p_build.add_argument("--save-atlas", action="store_true", help="Also save standalone albedo atlas PNG")
    p_build.add_argument("--require-watertight", action="store_true", help="Fail validation if any part is not watertight")
    p_build.set_defaults(func=cmd_build)

    p_val = sub.add_parser("validate", help="Validate an exported .glb file")
    p_val.add_argument("model", help="Path to .glb file")
    p_val.add_argument("--max-tris", type=int, default=5000, help="Triangle budget limit (default: 5000)")
    p_val.add_argument("--require-watertight", action="store_true", help="Fail if any part is not watertight")
    p_val.add_argument("--json", action="store_true", help="Output report as JSON")
    p_val.set_defaults(func=cmd_validate)

    for command in (p_build, p_val):
        command.add_argument("--traceback", action="store_true", help="Show the full Python traceback of an error")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.func(args))
    except Exception as ex:
        if args.traceback:
            raise
        script = getattr(args, "script", None)
        print(_describe_error(ex, Path(script).resolve().parent if script else None), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
