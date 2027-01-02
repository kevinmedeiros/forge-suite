# Contributing to forge-suite

Thanks for your interest in improving forge-suite. Bug reports, fixes, new generators, instruments and documentation improvements are welcome.

## Development setup

Follow the [Quick start](README.md#quick-start) for your system: it creates the virtual environment, installs the Python packages (including pytest) and FluidSynth, and downloads the reference SoundFont (MuseScore_General.sf2, MIT, ~216 MB, not committed).

Asset Forge 2D has no npm dependencies; Node.js 18+ is enough.

## Running the tests

```bash
python -m pytest -q tests                     # 12 tests (repository scripts)
(cd music-forge && python -m pytest -q)       # 87 tests
(cd asset-forge-3d && python -m pytest -q)    # 36 tests
(cd asset-forge-2d && npm test)               # 100 tests
```

The same suites run in GitHub Actions on Linux, Windows and macOS, on every push to `main` and on every pull request. The Linux job uses the oldest supported Python and Node.js. The workflow installs everything with the same steps as the README, so change both together. Music Forge tests that render `real:*` instruments need FluidSynth and a SoundFont. The suite is validated against MuseScore_General.sf2; some assertions (for example stereo panning) depend on how a SoundFont's samples are recorded, so use the one from `setup-soundfont --force` rather than another GM bank when checking results.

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

## Releases

The three frameworks share one version. To publish a new one:

1. In [`CHANGELOG.md`](CHANGELOG.md), rename the `Unreleased` section to the new version (or add one to the top) and set the same version in `music-forge/music_forge/__init__.py`, `asset-forge-3d/asset_forge_3d/__init__.py`, `asset-forge-3d/pyproject.toml` and `asset-forge-2d/package.json`. A test checks that they match.
2. Merge it to `main` and wait for CI.
3. Create a GitHub release with the tag `vX.Y.Z` on that commit, with the changelog section as its text.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
