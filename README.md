# forge-suite

**Deterministic, code-first game asset frameworks for Claude Code and Codex.**

Music, 3D models and 2D art are written as plain JSON or scripts. A deterministic tool renders them, so every result can be reviewed, diffed, versioned and regenerated exactly, with no generative AI audio, image or 3D models involved. The one thing that can come from outside is a drawn character: Asset Forge 2D checks and animates a sheet made by an artist or by an image generator.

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
| [**Asset Forge 2D**](asset-forge-2d/README.md) | Node.js, zero dependencies | Pixel-art sprites, 9-slice UI panels, buttons, bars, slots, icons, particles and seamless tileable textures exported as PNG, and **characters whose equipment changes how they look** (one sheet per piece, aligned in every pose and direction). Also turns **one drawn character sheet into animated sprites**, painted or pixel art: it checks the drawing, then makes ten movements in up to eight directions with the same face in every frame. Armour, weapons and capes can be **changed while the game runs**, with ready-made readers for **Godot 4 and Phaser**, and skills have **animated effects**. Includes an interactive browser **lab** that shares the exact same sources as Node (0-pixel difference). |

The three skills ship in `.claude/skills/` (Claude Code), `.agents/skills/` and `.codex/skills/` (Codex), so opening this folder in either agent discovers all three automatically.

## Previews

### Asset Forge 3D: 4-angle turnaround sheets

| Slime Knight v2 | Dungeon treasure chest |
|---|---|
| ![Slime Knight v2 turnaround](asset-forge-3d/out/slime_knight_v2_turnaround.png) | ![Dungeon treasure chest turnaround](asset-forge-3d/out/dungeon_treasure_chest_turnaround.png) |

More examples: [stone pillar](asset-forge-3d/out/dungeon_stone_pillar_turnaround.png), [Slime Knight v1](asset-forge-3d/out/slime_knight_v1_turnaround.png).

### Asset Forge 2D: RPG demo showcase

![Asset Forge 2D showcase: sprites, icons, UI kit, particles, tileable textures and characters with equipment](asset-forge-2d/out/showcase.png)

### Asset Forge 2D: animated effects

| Slash wave | Energy ball | Explosion | Ice | Lightning | Magic circle |
|---|---|---|---|---|---|
| ![Slash wave](asset-forge-2d/out/effects/wave_preview.png) | ![Energy ball](asset-forge-2d/out/effects/orb_preview.png) | ![Explosion](asset-forge-2d/out/effects/explosion_preview.png) | ![Ice](asset-forge-2d/out/effects/ice_preview.png) | ![Lightning](asset-forge-2d/out/effects/lightning_preview.png) | ![Magic circle](asset-forge-2d/out/effects/circle_preview.png) |

Drawn by code, like everything in the showcase. Each one also comes as a sprite sheet with transparency and a JSON for the game.

### Music Forge: looping demos with real instruments

| Demo | Style | Listen |
|---|---|---|
| Dungeon orchestral | Cello, strings, choir, harp, flute, French horn, timpani, contrabass. D minor, 72 BPM | [dungeon_orchestral.ogg](music-forge/out/dungeon_orchestral.ogg) |
| Tavern acoustic | Nylon guitar, flute, harp, strings, acoustic bass, tambourine. G major, 3/4, 108 BPM | [tavern_acoustic.ogg](music-forge/out/tavern_acoustic.ogg) |
| Crowns of Twilight | Harp, flute, English horn, French horns, solo violin, strings, choir, timpani. Melancholic fantasy with a full orchestral climax. D minor, 70 BPM | [crowns_of_twilight.ogg](music-forge/out/crowns_of_twilight.ogg) |
| Battle theme | Older chiptune/synth reference | [battle_theme.ogg](music-forge/out/battle_theme.ogg) |

GitHub does not play `.ogg` inline in the README; open the file or download it to listen.

## Quick start

Requirements: [Git](https://git-scm.com), **Python 3.10+**, **Node.js 18+**, and **FluidSynth** (only for Music Forge's real instruments). Pick your system, then [check the installation](#check-the-installation).

The Python packages go into a virtual environment (`.venv`), because Homebrew and recent Debian/Ubuntu versions refuse to `pip install` into the system Python. **Activate it again in every new terminal**, and start Claude Code or Codex from a terminal where it is active.

### Windows (PowerShell)

Skip the tools you already have, and open a new terminal after installing them:

```powershell
winget install --id Git.Git -e
winget install --id Python.Python.3.13 -e
winget install --id OpenJS.NodeJS.LTS -e
```

```powershell
git clone https://github.com/kevinmedeiros/forge-suite.git
cd forge-suite

python -m venv .venv
Set-ExecutionPolicy -Scope Process Bypass -Force   # Windows blocks scripts by default; this terminal only
.\.venv\Scripts\Activate.ps1
python -m pip install -r music-forge/requirements.txt trimesh pillow soundfile pytest

# FluidSynth: official build, extracted where Music Forge looks for it
$zip = "$env:TEMP\fluidsynth.zip"
Invoke-WebRequest https://github.com/FluidSynth/fluidsynth/releases/download/v2.6.4/fluidsynth-v2.6.4-win10-x64-cpp11.zip -OutFile $zip
Expand-Archive $zip -DestinationPath $env:LOCALAPPDATA

# MuseScore_General.sf2 (~216 MB, MIT)
cd music-forge
python -m music_forge setup-soundfont
cd ..
```

In a new terminal, from the `forge-suite` folder:

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
.\.venv\Scripts\Activate.ps1
```

### macOS

With [Homebrew](https://brew.sh):

```bash
brew install git python node fluid-synth

git clone https://github.com/kevinmedeiros/forge-suite.git
cd forge-suite

python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r music-forge/requirements.txt trimesh pillow soundfile pytest

# MuseScore_General.sf2 (~216 MB, MIT)
(cd music-forge && python -m music_forge setup-soundfont)
```

In a new terminal, from the `forge-suite` folder: `source .venv/bin/activate`

### Linux (Debian/Ubuntu)

```bash
sudo apt-get update
sudo apt-get install -y --no-install-recommends git python3-venv nodejs npm fluidsynth

git clone https://github.com/kevinmedeiros/forge-suite.git
cd forge-suite

python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r music-forge/requirements.txt trimesh pillow soundfile pytest

# MuseScore_General.sf2 (~216 MB, MIT)
(cd music-forge && python -m music_forge setup-soundfont --force)
```

In a new terminal, from the `forge-suite` folder: `source .venv/bin/activate`

`--force` matters here: the `fluidsynth` package brings a small SoundFont of its own, and without `--force` Music Forge would use that one instead of downloading the reference used by the demos and tests.

For other distributions, only the first two commands change: `sudo dnf install git python3 nodejs npm fluidsynth` on Fedora, `sudo pacman -S git python nodejs npm fluidsynth` on Arch. If your distribution has an older Node.js, get one from [nodejs.org](https://nodejs.org).

### Check the installation

From the repository folder, with the virtual environment active:

```bash
python --version                            # 3.10 or newer
node --version                              # v18 or newer; Asset Forge 2D needs no npm install
cd music-forge
python -m music_forge setup-soundfont --check
cd ..
```

The last command must end with `ready for real:* instruments` and show `MuseScore_General.sf2`.

| Problem | Solution |
|---|---|
| `externally-managed-environment` | The virtual environment is not active. Activate it and repeat the `pip` command. |
| `No module named numpy` (or `trimesh`, `pytest`...) | Same cause: activate the virtual environment in this terminal. |
| `ensurepip is not available` (Debian/Ubuntu) | `sudo apt-get install python3-venv`, then delete `.venv` and create it again. |
| PowerShell: "running scripts is disabled on this system" | `Set-ExecutionPolicy -Scope Process Bypass -Force`, then activate again. It only affects the current terminal. |
| `fluidsynth: NOT FOUND` | Repeat the FluidSynth step. If it is installed somewhere else, set `MUSIC_FORGE_FLUIDSYNTH` to the full path of the executable. |
| `soundfont: OK`, but not with `MuseScore_General.sf2` | Run `python -m music_forge setup-soundfont --force` in `music-forge/`. |
| The SoundFont download fails | Run it again: an incomplete file is never used. To use another General MIDI `.sf2`, put it in `music-forge/soundfonts/`. |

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
node bin/asset-forge-2d.js effect wave orb explosion ice lightning circle --smooth --size 144 --out out/effects
npm test
cd ..
```

To animate a character of your own, ask for the text of the drawing, check the sheet you get, and make the sprites. `hero.json` says which sheet to use, its armour and its weapons:

```bash
cd asset-forge-2d
node bin/asset-forge-2d.js prompt character --character "a young knight with red hair"
node bin/asset-forge-2d.js check-sheet hero.png
node bin/asset-forge-2d.js figure hero.json --out out/hero
cd ..
```

The [step by step](asset-forge-2d/README.md#personagem-desenhado-que-vira-sprite-animado-forgefigure) (in Portuguese) explains that file, the equipment that changes in the game and the readers for Godot and Phaser.

Run these with the virtual environment active. To tweak 2D textures interactively, open `asset-forge-2d/lab/index.html` in a browser; to dress a character, open `asset-forge-2d/lab/character.html`.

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
- *"Use Asset Forge 2D to create a 48 px hero in 4 directions with leather and plate armor as separate layers I can swap in the game."*
- *"Use Asset Forge 2D to animate the character in hero.png (walk, run, attack, block) and export the armor and the sword as layers for Godot."*

The installer writes the location of this repository into each installed skill, so the agent also finds the frameworks when it is opened in your game's folder. If you move `forge-suite`, run the installer again. Working inside the cloned repository also works without installing anything: Claude Code reads [`CLAUDE.md`](CLAUDE.md) and Codex reads [`AGENTS.md`](AGENTS.md).

A few workflow rules the skills enforce:

- **Music:** the agent cannot hear audio. It renders, hands you the file, and adjusts only what you describe.
- **3D:** approve a base asset (`v1`) and review its `*_turnaround.png` before creating variants (`v2`, skins, tiers) that extend it.
- **2D:** generate UI as PNG files and import them into the engine instead of drawing UI procedurally inside the engine. Check a drawn sheet with `check-sheet` before animating it.

## Repository layout

```
forge-suite/
  music-forge/        JSON scores, renderer, real-instrument samples (CC0), demo .ogg files
  asset-forge-3d/     Python package, dungeon kit examples, .glb + turnaround outputs
  asset-forge-2d/     Node library, browser lab, readers for Godot and Phaser, RPG demo project, PNG outputs
  .claude/skills/     skills for Claude Code (generated by sync_skills.py)
  .agents/skills/     skills for Codex (generated)
  .codex/skills/      skills for Codex (generated)
  scripts/            install-skills.ps1 / install-skills.sh, sync_skills.py
  tests/              tests for the repository scripts
  docs/               related open-source projects
  CHANGELOG.md        what each published version brings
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
