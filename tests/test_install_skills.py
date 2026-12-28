"""Tests for scripts/install-skills.sh and .ps1. They install a temporary copy into a temporary home folder."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ("music-forge", "asset-forge-3d", "asset-forge-2d")
WINDOWS = sys.platform == "win32"
POWERSHELL = shutil.which("powershell" if WINDOWS else "pwsh")

INSTALLERS = [
    pytest.param(["bash"], "install-skills.sh", id="sh",
                 marks=pytest.mark.skipif(WINDOWS, reason="Windows uses the PowerShell installer")),
    pytest.param([POWERSHELL, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"], "install-skills.ps1", id="ps1",
                 marks=pytest.mark.skipif(POWERSHELL is None, reason="PowerShell is not installed")),
]


def snapshot(folder: Path) -> dict[str, bytes]:
    return {p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob("*") if p.is_file()}


@pytest.mark.parametrize("command, script", INSTALLERS)
def test_installed_skills_say_where_the_framework_is(tmp_path: Path, command: list[str], script: str):
    repo, home = tmp_path / "Jos\u00e9's games" / "forge-suite", tmp_path / "home"
    shutil.copytree(ROOT / "scripts", repo / "scripts", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(ROOT / ".claude" / "skills", repo / ".claude" / "skills")
    for skill in SKILLS:
        (repo / skill).mkdir()
    home.mkdir()
    before = snapshot(repo)

    # Every variable that defines $HOME, so the real home folder is never touched. PSModulePath may come from another
    # PowerShell version, which would load the wrong modules.
    env = {k: v for k, v in os.environ.items() if k.upper() != "PSMODULEPATH"}
    drive, path = os.path.splitdrive(str(home))
    env.update(HOME=str(home), USERPROFILE=str(home), HOMEDRIVE=drive, HOMEPATH=path)
    for _ in range(2):  # installing again replaces the copies
        run = subprocess.run([*command, str(repo / "scripts" / script)], env=env, cwd=tmp_path, capture_output=True)
        assert run.returncode == 0, run.stdout + run.stderr

    assert snapshot(repo) == before, "the repository must not change"
    for agent in (".claude", ".agents", ".codex"):
        installed = home / agent / "skills"
        assert sorted(p.name for p in installed.iterdir()) == sorted(SKILLS)
        for skill in SKILLS:
            files, expected = snapshot(installed / skill), snapshot(repo / ".claude" / "skills" / skill)
            text, source = files.pop("SKILL.md"), expected.pop("SKILL.md")
            assert files == expected
            assert text.startswith(source), "the note comes after the original text, front matter included"
            note = text[len(source):].decode("utf-8")
            folder, venv = re.findall(r"`([^`]+)`", note)
            assert os.path.isabs(folder) and os.path.samefile(folder, repo / skill)
            assert Path(venv).name == ".venv" and os.path.samefile(Path(venv).parent, repo)
