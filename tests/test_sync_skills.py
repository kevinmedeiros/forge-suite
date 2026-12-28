"""Tests for scripts/sync_skills.py. They work on a temporary copy, never on the repository itself."""

from __future__ import annotations

import importlib.util
import shutil
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
AGENTS = (".claude", ".agents", ".codex")

spec = importlib.util.spec_from_file_location("sync_skills", ROOT / "scripts" / "sync_skills.py")
sync_skills = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync_skills)


def snapshot(root: Path) -> dict[str, bytes]:
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()}


def copies(root: Path, skill: str, name: str) -> list[Path]:
    return [base / agent / "skills" / skill / name for base in (root, root / skill) for agent in AGENTS]


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    """A small repository with the same layout, already in sync."""
    for skill in sync_skills.SKILLS:
        (tmp_path / skill).mkdir()
        (tmp_path / skill / "SKILL.md").write_bytes(f"# {skill}\n".encode())
    guides = tmp_path / "asset-forge-3d" / "skills"
    guides.mkdir()
    (guides / "modeling.md").write_bytes(b"modeling v1\n")
    assert sync_skills.main([], root=tmp_path) == 0
    assert sync_skills.main(["--check"], root=tmp_path) == 0
    return tmp_path


def test_repository_skills_are_in_sync(capsys):
    assert sync_skills.main(["--check"], root=ROOT) == 0, capsys.readouterr().out


def test_every_copy_is_created(repo: Path):
    for skill in sync_skills.SKILLS:
        for copy in copies(repo, skill, "SKILL.md"):
            assert copy.read_bytes() == (repo / skill / "SKILL.md").read_bytes()
    for copy in copies(repo, "asset-forge-3d", "skills/modeling.md"):
        assert copy.read_bytes() == b"modeling v1\n"


def test_edit_in_the_source_reaches_every_copy(repo: Path, capsys):
    (repo / "asset-forge-3d" / "skills" / "modeling.md").write_bytes(b"modeling v2\n")
    (repo / "asset-forge-3d" / "skills" / "new.md").write_bytes(b"new guide\n")
    before = snapshot(repo)

    assert sync_skills.main(["--check"], root=repo) == 1
    assert snapshot(repo) == before, "--check must not write"
    assert ".codex/skills/asset-forge-3d/skills/modeling.md" in capsys.readouterr().out

    assert sync_skills.main([], root=repo) == 0
    assert all(c.read_bytes() == b"modeling v2\n" for c in copies(repo, "asset-forge-3d", "skills/modeling.md"))
    assert all(c.read_bytes() == b"new guide\n" for c in copies(repo, "asset-forge-3d", "skills/new.md"))
    assert sync_skills.main(["--check"], root=repo) == 0


@pytest.mark.parametrize("source_also_edited", [False, True])
def test_edit_made_in_a_copy_is_not_lost(repo: Path, capsys, source_also_edited: bool):
    edited = repo / ".claude" / "skills" / "music-forge" / "SKILL.md"
    edited.write_bytes(b"# edited in the wrong place\n")
    if source_also_edited:
        (repo / "music-forge" / "SKILL.md").write_bytes(b"# edited in the source\n")
    (repo / "asset-forge-2d" / "SKILL.md").write_bytes(b"# another change\n")
    before = snapshot(repo)

    assert sync_skills.main([], root=repo) == 1
    assert snapshot(repo) == before, "nothing may be written when there is a conflict"
    out = capsys.readouterr().out
    assert ".claude/skills/music-forge/SKILL.md" in out and "music-forge/SKILL.md" in out and "--force" in out

    assert sync_skills.main(["--force"], root=repo) == 0
    assert edited.read_bytes() == (repo / "music-forge" / "SKILL.md").read_bytes()


def test_files_missing_from_the_source_are_only_deleted_with_force(repo: Path, capsys):
    (repo / "asset-forge-3d" / "skills" / "modeling.md").unlink()
    extra = repo / ".agents" / "skills" / "music-forge" / "notes.md"
    extra.write_bytes(b"my notes\n")
    before = snapshot(repo)

    assert sync_skills.main([], root=repo) == 1
    assert snapshot(repo) == before
    assert ".agents/skills/music-forge/notes.md" in capsys.readouterr().out

    assert sync_skills.main(["--force"], root=repo) == 0
    assert not extra.exists()
    assert not any(c.exists() for c in copies(repo, "asset-forge-3d", "skills/modeling.md"))


def test_missing_copy_is_restored_and_other_skills_are_untouched(repo: Path):
    shutil.rmtree(repo / ".codex")
    other = repo / ".claude" / "skills" / "my-own-skill" / "SKILL.md"
    other.parent.mkdir()
    other.write_bytes(b"mine\n")
    assert sync_skills.main(["--check"], root=repo) == 1
    assert sync_skills.main([], root=repo) == 0
    assert (repo / ".codex" / "skills" / "music-forge" / "SKILL.md").exists()
    assert sync_skills.main(["--force"], root=repo) == 0
    assert other.read_bytes() == b"mine\n"


def test_line_endings_do_not_count_as_a_difference(repo: Path):
    (repo / ".claude" / "skills" / "music-forge" / "SKILL.md").write_bytes(b"# music-forge\r\n")
    assert sync_skills.main(["--check"], root=repo) == 0


def test_missing_source_is_an_error_and_deletes_nothing(repo: Path):
    (repo / "music-forge" / "SKILL.md").unlink()
    before = snapshot(repo)
    for args in ([], ["--force"], ["--check"]):
        assert sync_skills.main(args, root=repo) == 1
    assert snapshot(repo) == before
