# Changelog

The three frameworks are released together, with the same version.

## 0.2.0

Characters for 2D games: one drawn sheet becomes animated sprites, with equipment that changes while the game runs and effects that follow the blade. Everything new is in Asset Forge 2D. Music Forge and Asset Forge 3D did not change, and the demo assets of 0.1.0 still come out with the same pixels.

### Drawn characters (`forge.figure`)

- **From a sheet to sprites.** One turnaround sheet, drawn by a person or an image generator, becomes sprite sheets of ten movements in up to eight directions. `prompt` writes the request for each sheet, `check-sheet` refuses a sheet that cannot work and says what to ask for, and `figure` makes the sheets and an animated preview. The face is the same picture in every frame.
- **Two looks.** The painted look is 256 pixels tall (up to 512), with the colours of the drawing and soft edges. `"look": "pixel"` has a few flat tones, a dark outline and hard edges. `prompt --style` has three ready styles: `painted`, `anime` and `pixel`.
- **Movement.** Steps fit the length of the legs, blows gather, strike and hold, and the manifest gives the speed of the ground, so that feet do not slide in the game. It also says in which frame and where a blow lands or a spell leaves. Hair, capes, robes and long skirts swing and keep their length.
- **Hands and wrists.** A hand has a palm, four fingers and a thumb; it closes around each handle, is a fist when it is empty and opens for a spell. No wrist turns or bends more than that of a person, in any movement or direction. Swords stay off the ground, and staffs are held with both hands in a blow, a thrust and a parry.
- **Figures of any build.** The free arm goes around the hips of each body, and weapons stay outside robes and armour. Blows, thrusts and spells have poses of their own in the directions where the body would hide them.
- **Movements of your own**, with keys for the arms, the blade (`blade`), open hands (`open`), the arm with a shield (`shield`) and single directions (`by`).

### Equipment that changes while the game runs

- **Layers of a drawn character** (`"layers"`): each piece and each item has its own small sheets and an icon for the drop and the inventory. Armour made later, in another file, fits the same character. Each weapon brings its own trail and its own point of the blow, and sword and staff work in the same character.
- **Readers for Godot 4 and Phaser** (`engines/`): they play figures, layers and effects from their JSON, change equipment in the middle of a step (`equip`, `unequip`, `icon`), say when a blow lands and how fast to move the figure.
- **Characters without a drawing** (`forge.character`): 21 ready-made pieces that fit four body shapes, with five animations, in 1, 2, 4 or 8 directions, and a browser page to dress the character (`lab/character.html`).

### Effects

- Animated effects of skills (`forge.effects` and the command `effect`): slash wave, spin, energy ball, explosion, ice, lightning, magic circle, healing light and more, in 17 colour ramps. `--smooth` makes effects to match the painted look.

### Mistakes found before the pictures are made

- Refused, with the reason: sheets with a gap in the body, with a repeated view or with views that are not standing figures; poses with unknown parts or wrong values; names that would give two files the same name; two weapons in one hand; broken PNG files.
- Warned about: hands that cannot close around a handle, wrists that cannot do what a movement asks, and weapons that go into the ground.

### Good to know

- Each weapon gives every movement its own version, because the hand closes around it. In high resolution, the layers of one set of equipment in four directions took one to three minutes on four cores, and 73 to 151 MB in the memory of the game with everything loaded. Pixel art needs much less.
- PNG files with one transparent colour are now read as transparent.

## 0.1.0

First published version.

- **Music Forge**: songs written as JSON and rendered to WAV/OGG with real recorded instruments (`real:*`, through FluidSynth and the MIT-licensed MuseScore_General SoundFont) or built-in synthesizers. Loops have an exact length and a clean seam. `validate` reports clipping, seams and notes that an instrument cannot play. Includes five demo songs.
- **Asset Forge 3D**: models written in Python and exported as `.glb`, with automatic UVs, procedural textures, baked contact shadows, rigs and groups that become nodes in the engine. Every build is validated and rendered from four angles.
- **Asset Forge 2D**: sprites, 9-slice UI, icons, particles and tileable textures written in JavaScript and exported as PNG, with no dependencies. Includes a browser lab to adjust textures, on computers and phones.
- **Skills** for Claude Code and Codex, with an installer for Windows, macOS and Linux.

Every generator is deterministic: the same input gives the same output. Tested on Linux, Windows and macOS. Needs Python 3.10 or newer and, for 2D, Node.js 18 or newer.
