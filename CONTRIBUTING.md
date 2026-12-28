# Contributing to forge-suite

Thanks for your interest in improving forge-suite. Bug reports, fixes, new generators, instruments and documentation improvements are welcome.

## Development setup

Requirements: Git, Python 3.10+, Node.js 18+, and FluidSynth for Music Forge's real instruments.

```bash
git clone https://github.com/kevinmedeiros/forge-suite.git
cd forge-suite
python -m pip install -r music-forge/requirements.txt trimesh pillow numpy scipy soundfile pytest
```

Install FluidSynth:

| OS | Command |
|---|---|
| Windows | `winget install fluidsynth` |
| macOS | `brew install fluid-synth` |
| Debian/Ubuntu | `sudo apt-get install -y fluidsynth ffmpeg` |

Then download the reference SoundFont (MuseScore_General.sf2, MIT, ~216 MB, not committed):

```bash
cd music-forge
python -m music_forge setup-soundfont
cd ..
```

Asset Forge 2D has no npm dependencies; Node.js 18+ is enough.

## Running the tests

```bash
python -m pytest -q tests                     # 9 tests (repository scripts)
(cd music-forge && python -m pytest -q)       # 73 tests
(cd asset-forge-3d && python -m pytest -q)    # 22 tests
(cd asset-forge-2d && npm test)               # 23 tests
```

The same suites run in GitHub Actions on every push to `main` and on every pull request. Music Forge tests that render `real:*` instruments need FluidSynth and a SoundFont. The suite is validated against MuseScore_General.sf2; some assertions (for example stereo panning) depend on how a SoundFont's samples are recorded, so use `setup-soundfont` rather than another GM bank when checking results.

## Code style

- Keep generators **deterministic**: same inputs and seed must produce byte-identical output on every platform.
- Prefer small, readable functions and the standard library. Asset Forge 2D must stay **zero-dependency**.
- Do not commit large binaries: SoundFonts (`.sf2`/`.sf3`) and rendered `.wav` files are git-ignored. Small preview `.ogg`, `.png` and `.glb` outputs are fine.
- Never commit secrets, personal paths or private project data.
- Skills are duplicated for discovery (`.claude/skills/`, `.agents/skills/`, `.codex/skills/` at the root and inside each framework, plus each framework's `SKILL.md`). Edit only the source, `<framework>/SKILL.md` and `<framework>/skills/`, then run `python scripts/sync_skills.py` to update the copies. CI fails if a copy differs.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Make focused changes and add or update tests for behavior changes.
3. Run all the test suites locally.
4. For visual changes (3D or 2D), include the generated turnaround sheet or PNG in the PR description. For music changes, describe what changed and attach the `.ogg`.
5. Open the pull request with a clear description of the problem and the solution.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
