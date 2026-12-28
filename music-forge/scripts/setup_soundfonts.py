#!/usr/bin/env python3
"""Find or download a real recorded-instrument SoundFont and check FluidSynth.

Works on Windows, macOS and Linux. Standard library only.

    python3 scripts/setup_soundfonts.py            # check, download if missing
    python3 -m music_forge setup-soundfont         # same thing
    python3 scripts/setup_soundfonts.py --check    # only report status
    python3 scripts/setup_soundfonts.py --force    # download again
"""
from __future__ import annotations

import argparse
import hashlib
import platform
import shutil
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from music_forge.soundfont import (find_default_soundfont, fluidsynth_path, soundfont_problem,  # noqa: E402
                                   LOCAL_SOUNDFONTS_DIR)

SOUND_FONT = {
    "name": "MuseScore_General.sf2",
    "url": "https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf2",
    "license_url": "https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General_License.md",
    "sha256": "ee51d2c4b1525e70f19a45909c4fd7a2e26d91d115fa89dbf5a6bc413d8b9bf3",
    "size": 215614036,
    "license": "MIT",
}

FLUIDSYNTH_HELP = {
    "Windows": [
        "Download the win10-x64-cpp11 .zip from https://github.com/FluidSynth/fluidsynth/releases",
        "and extract it into %LOCALAPPDATA%, where Music Forge finds it (or: choco install fluidsynth).",
        "If it is somewhere else, set MUSIC_FORGE_FLUIDSYNTH=C:\\path\\to\\fluidsynth.exe",
    ],
    "Darwin": ["brew install fluid-synth"],
    "Linux": ["sudo apt-get install fluidsynth     (Debian/Ubuntu)",
              "sudo dnf install fluidsynth         (Fedora)",
              "sudo pacman -S fluidsynth           (Arch)"],
}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


class ChecksumError(Exception):
    """The downloaded file is not the expected one."""


def download(url: str, dest: Path, expected_sha256: str | None = None) -> None:
    """Download to a temporary name and only replace dest once the file is complete and verified."""
    tmp = dest.with_suffix(dest.suffix + ".part")
    print(f"downloading {url}")
    with urllib.request.urlopen(url, timeout=60) as r, open(tmp, "wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        done = 0
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
            done += len(chunk)
            if total:
                print(f"\r  {done / 1e6:7.1f} / {total / 1e6:.1f} MB", end="", flush=True)
    print()
    if expected_sha256:
        digest = sha256(tmp)
        if digest != expected_sha256:
            tmp.unlink()
            raise ChecksumError(f"sha256 mismatch: expected {expected_sha256}, got {digest}")
    tmp.replace(dest)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Set up FluidSynth + a real-instrument SoundFont")
    ap.add_argument("--check", action="store_true", help="only report, do not download")
    ap.add_argument("--force", action="store_true", help="download even if a SoundFont is found")
    args = ap.parse_args(argv)

    system = platform.system()
    exe = fluidsynth_path()
    print(f"OS: {system} {platform.release()}")
    if exe:
        print(f"fluidsynth: OK ({exe})")
    else:
        print("fluidsynth: NOT FOUND. Install it with:")
        for line in FLUIDSYNTH_HELP.get(system, FLUIDSYNTH_HELP["Linux"]):
            print("   " + line)

    sf = None if args.force else find_default_soundfont()
    problem = soundfont_problem(sf) if sf else None
    if problem:
        print(f"soundfont: INVALID ({sf}): {problem}")
    if (sf is None or problem) and not args.check:
        LOCAL_SOUNDFONTS_DIR.mkdir(exist_ok=True)
        dest = LOCAL_SOUNDFONTS_DIR / SOUND_FONT["name"]
        try:
            download(SOUND_FONT["url"], dest, SOUND_FONT["sha256"])
        except ChecksumError as ex:
            print(f"ERROR: {ex}")
            print("The download was discarded: it is corrupt or the published file has changed. Try again, or "
                  f"put another General MIDI .sf2 file in {LOCAL_SOUNDFONTS_DIR}")
            print("not ready yet")
            return 1
        try:
            download(SOUND_FONT["license_url"], LOCAL_SOUNDFONTS_DIR / "MuseScore_General_License.md")
        except Exception as ex:  # license file is informative only
            print(f"(could not download license file: {ex})")
        sf = find_default_soundfont()
        problem = soundfont_problem(sf) if sf else None
        if problem:
            print(f"soundfont: INVALID ({sf}): {problem}")
    if sf and not problem:
        print(f"soundfont: OK ({sf})")
        if sf.name != SOUND_FONT["name"]:
            print(f"   The demos and tests use {SOUND_FONT['name']}, so this one sounds different. To download it "
                  "(~216 MB):")
            print("   python -m music_forge setup-soundfont --force")
    elif not sf:
        print("soundfont: NOT FOUND. Run without --check to download "
              f"{SOUND_FONT['name']} ({SOUND_FONT['license']}, ~216 MB) into {LOCAL_SOUNDFONTS_DIR}")
    ok = bool(exe) and bool(sf) and not problem
    print("ready for real:* instruments" if ok else "not ready yet")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
