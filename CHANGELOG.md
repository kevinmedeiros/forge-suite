# Changelog

The three frameworks are released together, with the same version.

## Unreleased

- **Asset Forge 2D**: characters whose equipment changes how they look (`forge.character`). Each piece (hair, helmet, chest, gloves, legs, boots, cape, weapon, shield) is exported as its own sprite sheet with the same frames as the body, and `character.json` tells the game the order to draw them. The same piece fits four body shapes, follows every animation and works in 1, 2, 4 or 8 directions. Includes 21 ready-made pieces, five animations and a browser page to dress the character (`lab/character.html`).

## 0.1.0

First published version.

- **Music Forge**: songs written as JSON and rendered to WAV/OGG with real recorded instruments (`real:*`, through FluidSynth and the MIT-licensed MuseScore_General SoundFont) or built-in synthesizers. Loops have an exact length and a clean seam. `validate` reports clipping, seams and notes that an instrument cannot play. Includes five demo songs.
- **Asset Forge 3D**: models written in Python and exported as `.glb`, with automatic UVs, procedural textures, baked contact shadows, rigs and groups that become nodes in the engine. Every build is validated and rendered from four angles.
- **Asset Forge 2D**: sprites, 9-slice UI, icons, particles and tileable textures written in JavaScript and exported as PNG, with no dependencies. Includes a browser lab to adjust textures, on computers and phones.
- **Skills** for Claude Code and Codex, with an installer for Windows, macOS and Linux.

Every generator is deterministic: the same input gives the same output. Tested on Linux, Windows and macOS. Needs Python 3.10 or newer and, for 2D, Node.js 18 or newer.
