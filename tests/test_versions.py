"""forge-suite is released as a whole: every place that declares a version must have the one of the latest release."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_every_framework_has_the_version_of_the_changelog():
    def find(pattern: str, *path: str) -> str:
        return re.search(pattern, ROOT.joinpath(*path).read_text(encoding="utf-8"), re.MULTILINE).group(1)

    latest = find(r"^## (\d+\.\d+\.\d+)$", "CHANGELOG.md")
    declared = {
        "music-forge": find(r'^__version__ = "(.+)"$', "music-forge", "music_forge", "__init__.py"),
        "asset-forge-3d": find(r'^__version__ = "(.+)"$', "asset-forge-3d", "asset_forge_3d", "__init__.py"),
        "asset-forge-3d (pyproject)": find(r'^version = "(.+)"$', "asset-forge-3d", "pyproject.toml"),
        "asset-forge-2d": json.loads((ROOT / "asset-forge-2d" / "package.json").read_text(encoding="utf-8"))["version"],
    }
    assert declared == dict.fromkeys(declared, latest)
