# forge-suite

**Deterministic, code-first game asset frameworks for Claude Code and Codex.**

Music, 3D models and 2D art are written as plain JSON or scripts. A deterministic tool renders them, so every result can be reviewed, diffed, versioned and regenerated exactly, with no generative AI audio, image or 3D models involved.

[![CI](https://github.com/kevinmedeiros/forge-suite/actions/workflows/ci.yml/badge.svg)](https://github.com/kevinmedeiros/forge-suite/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776AB.svg?logo=python&logoColor=white)](https://www.python.org/)
[![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-339933.svg?logo=node.js&logoColor=white)](https://nodejs.org/)

> **Português (BR):** o forge-suite reúne três frameworks procedurais para criar trilha, modelos 3D e arte 2D de jogos por código, feitos para o Claude Code e o Codex. O guia de instalação está logo abaixo; a documentação de cada framework está no README da sua pasta.

---

## What's inside

| Framework | Stack | What it does |
|---|---|---|
| [**Music Forge**](music-forge/README.md) | Python + FluidSynth | Turns a JSON score (`songs/*.json`) into WAV/OGG game loops with click-free seams, played by **real recorded instruments** (`real:*` aliases on a General MIDI SoundFont). Optional `synth:*` presets for chiptune/retro. |
| [**Asset Forge 3D**](asset-forge-3d/README.md) | Python + trimesh | Procedural 3D modeling (primitives, hierarchy/pivots, rig metadata), automatic 6-direction box UVs, procedural mesh texturing with all-direction contact AO, `.glb` export, validation and 4-angle turnaround review sheets. No Blender required. |
| [**Asset Forge 2D**](asset-forge-2d/README.md) | Node.js, zero dependencies | Pixel-art sprites, 9-slice UI panels, buttons, bars, slots, icons, particles and seamless tileable textures exported as PNG, plus an interactive browser **parameter lab** that shares the exact same sources as Node (0-pixel difference). |

The three skills ship in `.claude/skills/` (Claude Code), `.agents/skills/` and `.codex/skills/` (Codex), so opening this folder in either agent discovers all three automatically.

## Previews

### Asset Forge 3D: 4-angle turnaround sheets

| Slime Knight v2 | Dungeon treasure chest |
|---|---|
| ![Slime Knight v2 turnaround](asset-forge-3d/out/slime_knight_v2_turnaround.png) | ![Dungeon treasure chest turnaround](asset-forge-3d/out/dungeon_treasure_chest_turnaround.png) |

More examples: [stone pillar](asset-forge-3d/out/dungeon_stone_pillar_turnaround.png), [Slime Knight v1](asset-forge-3d/out/slime_knight_v1_turnaround.png).

### Asset Forge 2D: RPG demo showcase

![Asset Forge 2D showcase: sprites, icons, UI kit, particles and tileable textures](asset-forge-2d/out/showcase.png)

### Music Forge: looping demos with real instruments

| Demo | Style | Listen |
|---|---|---|
| Dungeon orchestral | Cello, strings, choir, harp, flute, French horn, timpani, contrabass. D minor, 72 BPM | [dungeon_orchestral.ogg](music-forge/out/dungeon_orchestral.ogg) |
| Tavern acoustic | Nylon guitar, flute, harp, strings, acoustic bass, tambourine. G major, 3/4, 108 BPM | [tavern_acoustic.ogg](music-forge/out/tavern_acoustic.ogg) |
| Crowns of Twilight | Harp, flute, English horn, French horns, solo violin, strings, choir, timpani. Melancholic fantasy with a full orchestral climax. D minor, 70 BPM | [crowns_of_twilight.ogg](music-forge/out/crowns_of_twilight.ogg) |
| Battle theme | Older chiptune/synth reference | [battle_theme.ogg](music-forge/out/battle_theme.ogg) |

GitHub does not play `.ogg` inline in the README; open the file or download it to listen.

## Quick start

Requirements: [Git](https://git-scm.com), **Python 3.10+**, **Node.js 18+**, and **FluidSynth** (only for Music Forge's real instruments).

### Windows (PowerShell)

```powershell
git clone https://github.com/kevinmedeiros/forge-suite.git
cd forge-suite

python -m pip install -r music-forge/requirements.txt trimesh pillow numpy scipy soundfile pytest

winget install fluidsynth
cd music-forge
python -m music_forge setup-soundfont      # downloads MuseScore_General.sf2 (~216 MB, MIT)
python -m music_forge setup-soundfont --check
cd ..

node --version                              # Asset Forge 2D needs no npm install
```

If `fluidsynth` is not on PATH after `winget`, set `$env:MUSIC_FORGE_FLUIDSYNTH = "C:\path\to\fluidsynth.exe"`.

### macOS

```bash
git clone https://github.com/kevinmedeiros/forge-suite.git
cd forge-suite

python3 -m pip install -r music-forge/requirements.txt trimesh pillow numpy scipy soundfile pytest

brew install fluid-synth
(cd music-forge && python3 -m music_forge setup-soundfont)
```

### Linux (Debian/Ubuntu)

```bash
git clone https://github.com/kevinmedeiros/forge-suite.git
cd forge-suite

python3 -m pip install -r music-forge/requirements.txt trimesh pillow numpy scipy soundfile pytest

sudo apt-get install -y fluidsynth ffmpeg
(cd music-forge && python3 -m music_forge setup-soundfont)
```

On Fedora use `sudo dnf install fluidsynth`; on Arch use `sudo pacman -S fluidsynth`. If you already have a General MIDI SoundFont such as `FluidR3_GM.sf2` from the `fluid-soundfont-gm` package, Music Forge finds it automatically, but MuseScore_General is the reference SoundFont used by the demos and tests.

## Try each framework

```bash
# Music Forge
cd music-forge
python -m music_forge instruments
python -m music_forge render songs/dungeon_orchestral.json -o out/dungeon_orchestral.wav --ogg
python -m pytest -q
cd ..

# Asset Forge 3D
cd asset-forge-3d
python -m asset_forge_3d build projects/dungeon_kit/generate_treasure_chest.py --out-dir out --tex-size 512
python -m asset_forge_3d validate out/dungeon_treasure_chest.glb
python -m pytest -q
cd ..

# Asset Forge 2D
cd asset-forge-2d
node bin/asset-forge-2d.js build projects/rpg_demo/build_all.js --out out
npm test
cd ..
```

Use `python3` instead of `python` on macOS/Linux if needed. To tweak 2D textures interactively, open `asset-forge-2d/lab/index.html` in a browser.

## Using with Claude Code and Codex

Install the three skills globally with one command. They are copied to `~/.claude/skills/` (Claude Code), `~/.agents/skills/` and `~/.codex/skills/` (Codex):

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File .\scripts\install-skills.ps1
```

```bash
# macOS / Linux
bash scripts/install-skills.sh
```

Restart the agent, then invoke a skill explicitly or just describe what you want:

| Skill | Claude Code | Codex |
|---|---|---|
| Music Forge | `/music-forge` | `$music-forge` |
| Asset Forge 3D | `/asset-forge-3d` | `$asset-forge-3d` |
| Asset Forge 2D | `/asset-forge-2d` | `$asset-forge-2d` |

Example prompts:

- *"Use Music Forge to compose a 32-second orchestral village loop with real instruments (`real:*`) and save the .ogg to assets/audio/."*
- *"Use Asset Forge 3D to model a medieval stone pillar, export the .glb and show me the turnaround sheet before making variants."*
- *"Use Asset Forge 2D to generate a parchment 9-slice UI kit and potion icons as PNG."*

The skills refer to the `music-forge/`, `asset-forge-3d/` and `asset-forge-2d/` folders of this repository. If your game lives in another folder, tell the agent where you cloned `forge-suite`. Working inside the cloned repository also works without installing anything: Claude Code reads [`CLAUDE.md`](CLAUDE.md) and Codex reads [`AGENTS.md`](AGENTS.md).

A few workflow rules the skills enforce:

- **Music:** the agent cannot hear audio. It renders, hands you the file, and adjusts only what you describe.
- **3D:** approve a base asset (`v1`) and review its `*_turnaround.png` before creating variants (`v2`, skins, tiers) that extend it.
- **2D:** generate UI as PNG files and import them into the engine instead of drawing UI procedurally inside the engine.

## Repository layout

```
forge-suite/
  music-forge/        JSON scores, renderer, real-instrument samples (CC0), demo .ogg files
  asset-forge-3d/     Python package, dungeon kit examples, .glb + turnaround outputs
  asset-forge-2d/     Node library, browser lab, RPG demo project, PNG outputs
  .claude/skills/     skills for Claude Code (generated by sync_skills.py)
  .agents/skills/     skills for Codex (generated)
  .codex/skills/      skills for Codex (generated)
  scripts/            install-skills.ps1 / install-skills.sh, sync_skills.py
  tests/              tests for the repository scripts
  docs/               related open-source projects
```

## What is not in Git

- `music-forge/soundfonts/*.sf2`: MuseScore_General.sf2 is ~216 MB, above GitHub's 100 MB file limit. Download it with `python -m music_forge setup-soundfont`. Its license file is committed.
- `music-forge/out/*.wav`: the `.ogg` previews are committed; WAV files are regenerated by `render`.

## Third-party licenses and credits

- **FluidSynth** ([LGPL-2.1-or-later](https://github.com/FluidSynth/fluidsynth)) is an external command-line dependency of Music Forge. It is not bundled or redistributed here.
- **MuseScore_General.sf2** ([MIT](music-forge/soundfonts/MuseScore_General_License.md)) is downloaded on demand by `setup-soundfont` and is not committed.
- **Sample pack** in [`music-forge/samples/`](music-forge/samples/LICENSE.md): synthesized procedurally and released as CC0 1.0.
- Python dependencies (numpy, scipy, pillow, trimesh, soundfile) and their licenses belong to their respective authors.

## Related projects

See [`docs/ALTERNATIVAS-OPENSOURCE.md`](docs/ALTERNATIVAS-OPENSOURCE.md) (in Portuguese) for a survey of other open-source, agent-friendly tools for procedural music, 3D and 2D game assets.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests and pull request guidelines, and [SECURITY.md](SECURITY.md) to report vulnerabilities privately.

## License

[MIT](LICENSE) © 2026 Kevin Medeiros
