# Changelog

The three frameworks are released together, with the same version.

## 0.1.0

First published version.

- **Music Forge**: songs written as JSON and rendered to WAV/OGG with real recorded instruments (`real:*`, through FluidSynth and the MIT-licensed MuseScore_General SoundFont) or built-in synthesizers. Loops have an exact length and a clean seam. `validate` reports clipping, seams and notes that an instrument cannot play. Includes five demo songs.
- **Asset Forge 3D**: models written in Python and exported as `.glb`, with automatic UVs, procedural textures, baked contact shadows, rigs and groups that become nodes in the engine. Every build is validated and rendered from four angles.
- **Asset Forge 2D**: sprites, 9-slice UI, icons, particles and tileable textures written in JavaScript and exported as PNG, with no dependencies. Includes a browser lab to adjust textures, on computers and phones.
- **Skills** for Claude Code and Codex, with an installer for Windows, macOS and Linux.

Every generator is deterministic: the same input gives the same output. Tested on Linux, Windows and macOS. Needs Python 3.10 or newer and, for 2D, Node.js 18 or newer.
