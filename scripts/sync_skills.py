"""Copy each framework's skill to every folder where Claude Code and Codex look for it.

The source is <framework>/SKILL.md plus <framework>/skills/. Edit only those files, then run:

    python scripts/sync_skills.py           # update the copies
    python scripts/sync_skills.py --check   # only report differences (used in CI)

Without --force, nothing is written when a copy has changes that the other copies do not have, and no file is
deleted. The same change made by hand in all six copies cannot be told apart from an edit in the source, so the
source wins.
"""

from __future__ import annotations

import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ("music-forge", "asset-forge-3d", "asset-forge-2d")
AGENTS = (".claude", ".agents", ".codex")


def read(path: Path) -> bytes | None:
    """File content with LF line endings (Git may check out CRLF on Windows), or None if it does not exist."""
    return path.read_bytes().replace(b"\r\n", b"\n") if path.is_file() else None


def files_in(folder: Path, *patterns: str) -> set[str]:
    """Files matching the patterns, relative to folder. Hidden files are ignored."""
    names = {p.relative_to(folder) for pattern in patterns for p in folder.glob(pattern) if p.is_file()}
    return {n.as_posix() for n in names if not any(part.startswith(".") for part in n.parts)}


def compare(root: Path) -> tuple[list[tuple[Path, Path]], list[tuple[Path, Path]]]:
    """Return (outdated, conflicts) as lists of (source, copy).

    When only the source was edited, all the copies still agree with each other. If they do not, someone
    edited a copy, and that change would be lost. A file that exists only in the copies is a conflict too.
    """
    outdated: list[tuple[Path, Path]] = []
    conflicts: list[tuple[Path, Path]] = []
    for skill in SKILLS:
        source = root / skill
        if not (source / "SKILL.md").is_file():
            raise FileNotFoundError(f"missing source file: {skill}/SKILL.md")
        folders = [base / agent / "skills" / skill for base in (root, source) for agent in AGENTS]
        names = files_in(source, "SKILL.md", "skills/**/*").union(*(files_in(f, "**/*") for f in folders))
        for name in sorted(names):
            wanted = read(source / name)
            current = {folder / name: read(folder / name) for folder in folders}
            different = [copy for copy, content in current.items() if content != wanted]
            edited = {current[copy] for copy in different} - {None}
            conflict = wanted is None or len(edited) > 1 or (edited and wanted in current.values())
            for copy in different:
                target = conflicts if conflict and current[copy] is not None else outdated
                target.append((source / name, copy))
    return outdated, conflicts


def main(argv: list[str] | None = None, root: Path = ROOT) -> int:
    parser = argparse.ArgumentParser(description="Keep every copy of the skills identical to its source.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="report differences without writing anything")
    mode.add_argument("--force", action="store_true", help="discard changes made in the copies")
    args = parser.parse_args(argv)

    try:
        outdated, conflicts = compare(root)
    except FileNotFoundError as ex:
        print(f"ERROR: {ex}")
        return 1

    def show(path: Path) -> str:
        return path.relative_to(root).as_posix()

    if args.check:
        for source, copy in outdated + conflicts:
            print(f"DIFFERENT  {show(copy)}  (source: {show(source)})")
        if outdated or conflicts:
            print("\nEdit the source files and run: python scripts/sync_skills.py")
            return 1
        print("All the skill copies are identical to their source.")
        return 0

    if conflicts and not args.force:
        for source, copy in conflicts:
            print(f"CONFLICT  {show(copy)}  (source: {show(source)})")
        print(
            "\nNothing was written. These copies differ from each other or have no source file, so a change may "
            "have been made in a copy.\nMove the change you want to keep to the source file and run this again "
            "with --force, which overwrites\nthe copies and deletes the files that have no source."
        )
        return 1

    for source, copy in outdated + conflicts:
        if source.is_file():
            copy.parent.mkdir(parents=True, exist_ok=True)
            copy.write_bytes(source.read_bytes())
            print(f"updated  {show(copy)}")
        else:
            copy.unlink()
            print(f"deleted  {show(copy)}")
    if not outdated and not conflicts:
        print("Nothing to do: all the skill copies are identical to their source.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
