# Changelog

The three frameworks are released together, with the same version.

## Unreleased

- **Asset Forge 2D**: characters whose equipment changes how they look (`forge.character`). Each piece (hair, helmet, chest, gloves, legs, boots, cape, weapon, shield) is exported as its own sprite sheet with the same frames as the body, and `character.json` tells the game the order to draw them. The same piece fits four body shapes, follows every animation and works in 1, 2, 4 or 8 directions. Includes 21 ready-made pieces, five animations and a browser page to dress the character (`lab/character.html`).
- **Asset Forge 2D**: animated sprites from a drawn character (`forge.figure`). One turnaround sheet, drawn by a person or an image generator, becomes sprite sheets of ten movements in up to eight directions, with exchangeable armour, weapons, shields, capes and swinging hair, and effects that follow the blade and the feet. The face is the same picture in every frame, while loose hair swings. The steps fit the length of the legs, blows gather, strike and hold, and the manifest gives the speed of the ground, so that feet do not slide in the game. Three commands cover the whole work: `prompt` writes the request for each sheet, `check-sheet` refuses a sheet that cannot work and says what to ask for, and `figure` makes the sheets, the layers and an animated preview.
- **Asset Forge 2D**: a pixel art finish for drawn characters (`"look": "pixel"`): a few flat tones for each material, a dark outline and lines between the parts, from any sheet. `prompt --style` has three ready styles (`painted`, `anime`, `pixel`). New `cast` movement, and the manifest says in which frame and where a blow lands or a spell leaves.
- **Asset Forge 2D**: robes and long skirts in `forge.figure`. They move as cloth that follows the legs and keeps its length; `prompt --robe` asks for a sheet that works. Shields (`"kind": "shield"`) turn with the left arm, and the new `block` movement raises them.
- **Asset Forge 2D**: ready-made readers for Godot 4 and Phaser (`engines/`) that play figures, layers and effects from their JSON, say when a blow lands and how fast to move the figure.
- **Asset Forge 2D**: equipment that changes while the game runs (`"layers"` of a drawn character). Each piece and each item has its own small sheets and an icon for the drop and the inventory; `equip`, `unequip` and `icon` in the Godot and Phaser readers change it in the middle of a step. Armour made later, in another file, fits the same character (`add_pieces`, `addPieces`). Each weapon brings its own trail and its own point of the blow, a cape or a blade passes before and behind the body, and sword and staff work in the same character.
- **Asset Forge 2D**: drawn characters in high resolution. The painted look is now 256 pixels tall by default (up to 512), with all the colours of the drawing, smooth light, soft edges, soft trails and 96-pixel icons; `effect --smooth` makes effects to match. Pixel art keeps its hard edges. `figure` shares the work among the processor cores, sheets that do not fit in 4096 pixels go on in another file, `"pack": true` leaves out the empty space (always in `layers`, up to seven times less memory), and the Godot and Phaser readers understand all of it and choose the filter.
- **Asset Forge 2D**: staffs are held as a person holds them. The staff stands on the ground beside the figure, both hands hold it in a blow, a thrust and a parry, and it stays outside the body, the robe and the armour, however wide they are.
- **Asset Forge 2D**: hands that hold. The hand of a drawn character is built with a palm, four fingers and a thumb, in the size and the colours of the drawing; it closes around the handle of each weapon and is a fist when it is empty, in every direction. `figure` warns when a hand cannot close around a handle. No wrist turns or bends more than that of a person, with a sword or with a staff: the arm follows the blade, the elbow goes where the wrist rests, and a movement of your own that asks for more gets a warning.
- **Asset Forge 2D**: animated effects of skills (`forge.effects` and the command `effect`): slash wave, spin, energy ball, explosion, ice, lightning, magic circle, healing light and more, in 17 colour ramps.

## 0.1.0

First published version.

- **Music Forge**: songs written as JSON and rendered to WAV/OGG with real recorded instruments (`real:*`, through FluidSynth and the MIT-licensed MuseScore_General SoundFont) or built-in synthesizers. Loops have an exact length and a clean seam. `validate` reports clipping, seams and notes that an instrument cannot play. Includes five demo songs.
- **Asset Forge 3D**: models written in Python and exported as `.glb`, with automatic UVs, procedural textures, baked contact shadows, rigs and groups that become nodes in the engine. Every build is validated and rendered from four angles.
- **Asset Forge 2D**: sprites, 9-slice UI, icons, particles and tileable textures written in JavaScript and exported as PNG, with no dependencies. Includes a browser lab to adjust textures, on computers and phones.
- **Skills** for Claude Code and Codex, with an installer for Windows, macOS and Linux.

Every generator is deterministic: the same input gives the same output. Tested on Linux, Windows and macOS. Needs Python 3.10 or newer and, for 2D, Node.js 18 or newer.
