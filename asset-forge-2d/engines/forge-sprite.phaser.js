// Asset Forge 2D in Phaser 3 and 4: plays what the commands "figure" and "effect" make. Use pixelArt: true in the game.
//
//   preload() { ForgeSprite.load(this, 'hero', 'assets/hero.json'); }
//   create()  { const hero = new ForgeSprite(this, 200, 300, 'hero'); hero.play('attack', 'se'); hero.on('hit', (x, y) => ...); }
//
// In update, hero.x += hero.groundSpeed().x * delta / 1000 (and y): with this speed the feet do not slide.
// The position is the ground between the feet. Events: hit (the frame where a blow lands or a spell leaves), finished.
// For layers.json, choose one layer for each slot: hero.layers = ['head_body', 'chest_iron', 'item_sword'].
/* global Phaser */
class ForgeSprite extends Phaser.GameObjects.Container {
  /** Call it in preload: reads the JSON and then its sheets. */
  static load(scene, key, url) {
    const folder = url.slice(0, url.lastIndexOf('/') + 1);
    scene.load.json(key, url);
    scene.load.once('filecomplete-json-' + key, () => {
      const sheet = ForgeSprite.sheet(scene, key);
      for (const [name, a] of Object.entries(sheet.animations)) {
        const files = sheet.layers ? Object.values(sheet.layers).map((l) => l.files[name]) : [a.file, a.effects];
        for (const f of files) if (f) scene.load.spritesheet(key + '/' + f, folder + f, { frameWidth: a.cell[0], frameHeight: a.cell[1] });
      }
    });
  }

  /** An effect is one movement without directions. */
  static sheet(scene, key) {
    const j = scene.cache.json.get(key);
    return j.animations ? j : { animations: { [j.name]: j }, directions: [''] };
  }

  constructor(scene, x, y, key) {
    super(scene, x, y);
    this.key = key;
    this.sheet = ForgeSprite.sheet(scene, key);
    this.animation = Object.keys(this.sheet.animations)[0];
    this.direction = this.sheet.directions[0];
    this.layers = [];
    this.frame = 0;
    this.time = 0;
    scene.add.existing(this);
    const tick = (now, delta) => this.advance(delta);
    scene.events.on('update', tick);
    this.once('destroy', () => scene.events.off('update', tick));
    this.show();
  }

  /** Start a movement. The same loop goes on when only the direction changes. */
  play(animation, direction = this.direction) {
    this.direction = direction;
    if (animation !== this.animation || !this.sheet.animations[animation].loop) { this.animation = animation; this.frame = 0; this.time = 0; }
    return this.show();
  }

  /** Pixels that the ground goes in a second in this movement and direction; zero when the figure stays in its place. */
  groundSpeed() {
    const { move } = this.sheet.animations[this.animation], [x, y] = (move && move[this.direction]) || [0, 0];
    return { x: x * this.scaleX, y: y * this.scaleY };
  }

  advance(delta) {
    const a = this.sheet.animations[this.animation];
    this.time += delta;
    while (this.time >= a.ms) {
      this.time -= a.ms;
      if (this.frame + 1 >= a.frames && !a.loop) { this.time = -Infinity; this.emit('finished', this.animation); return; } // it stays in the last frame
      this.frame = (this.frame + 1) % a.frames;
      this.show();
      if (a.event && this.frame === a.event.frame) { const p = a.event.points[this.direction]; this.emit('hit', this.x + p[0] * this.scaleX, this.y + p[1] * this.scaleY); }
    }
  }

  show() {
    const s = this.sheet, a = s.animations[this.animation], files = s.order
      ? s.order[this.direction].flatMap((slot) => this.layers.filter((l) => s.layers[l].slot === slot).map((l) => s.layers[l].files[this.animation]))
      : [a.file, a.effects];
    const row = s.directions.indexOf(this.direction) * a.lines + Math.floor(this.frame / a.columns), number = row * a.columns + (this.frame % a.columns);
    const shown = files.filter(Boolean);
    while (this.list.length < shown.length) this.add(new Phaser.GameObjects.Image(this.scene, 0, 0, this.key + '/' + shown[0], 0));
    this.list.forEach((image, i) => { image.setVisible(i < shown.length); if (i < shown.length) image.setTexture(this.key + '/' + shown[i], number).setDisplayOrigin(a.anchor[0], a.anchor[1]); });
    return this;
  }
}
if (typeof module === 'object' && module.exports) module.exports = ForgeSprite;
