// Asset Forge 2D in Phaser 3 and 4: plays what the commands "figure" and "effect" make. Use pixelArt: true in a game
// of pixel art; large painted figures ask for smooth pictures by themselves.
//
//   preload() { ForgeSprite.load(this, 'hero', 'assets/hero.json'); }
//   create()  { const hero = new ForgeSprite(this, 200, 300, 'hero'); hero.play('attack', 'se'); hero.on('hit', (x, y) => ...); }
//
// In update, hero.x += hero.groundSpeed().x * delta / 1000 (and y): with this speed the feet do not slide.
// The position is the ground between the feet. Events: hit (the frame where a blow lands or a spell leaves), finished.
// With layers.json the equipment changes while the game runs; the movement goes on:
//   ForgeSprite.load(this, 'hero', 'assets/layers.json', ['leather']);   // the body and what is worn first; the rest is loaded when it is put on
//   hero.equip('iron');         // all the pieces of a set
//   hero.equip('chest_iron');   // one piece; what was in its place is returned, for the inventory
//   hero.equip('sword');        // an item
//   hero.unequip('chest');      // the body shows again
//   this.add.image(x, y, hero.icon('chest_iron'));
//   hero.addPieces('winter');         // pieces of the same character that were made later, from another file that was loaded
/* global Phaser */
class ForgeSprite extends Phaser.GameObjects.Container {
  /** Call it in preload: reads the JSON and then its sheets. pieces: for layers.json, the sets, pieces and items to load now (all of them when it is left out). */
  static load(scene, key, url, pieces) {
    scene.load.json(key, url);
    scene.load.once('filecomplete-json-' + key, () => {
      const json = scene.cache.json.get(key), sheet = ForgeSprite.sheet(scene, key);
      json.folder = url.slice(0, url.lastIndexOf('/') + 1);
      for (const [id, l] of Object.entries(sheet.layers || {})) {
        if (l.icon) { scene.load.once('filecomplete-image-' + key + '/' + l.icon, () => ForgeSprite.ready(scene, key, l.icon)); scene.load.image(key + '/' + l.icon, json.folder + l.icon); }
        if (!pieces || ['body', ...pieces].some((p) => p === id || p === l.piece)) ForgeSprite.fetch(scene, key, Object.values(l.animations).flatMap((a) => [a, a.over, a.effects]));
      }
      ForgeSprite.fetch(scene, key, Object.values(sheet.animations).flatMap((a) => [a, a.effects]));
    });
  }

  /** Ask for the sheets that are not here yet; says how many. */
  static fetch(scene, key, sheets) {
    const json = scene.cache.json.get(key), want = new Map(sheets.filter((a) => a && a.file).flatMap((a) => (a.pages || [a.file]).map((file) => [file, a])).filter(([file]) => !scene.textures.exists(key + '/' + file)));
    for (const [file, a] of want) {
      scene.load.once('filecomplete-' + (a.rects ? 'image' : 'spritesheet') + '-' + key + '/' + file, () => ForgeSprite.ready(scene, key, file, a));
      if (a.rects) scene.load.image(key + '/' + file, json.folder + file); else scene.load.spritesheet(key + '/' + file, json.folder + file, { frameWidth: a.cell[0], frameHeight: a.cell[1] });
    }
    return want.size;
  }

  /** A sheet has arrived. Without a grid, its frames are at the places that the JSON says. a: nothing for an icon. */
  static ready(scene, key, file, a) {
    const texture = scene.textures.get(key + '/' + file);
    if (a && a.rects) a.rects.forEach((r, i) => { if (r && (a.pages ? a.pages[r[0]] : a.file) === file) texture.add(i, 0, r[1], r[2], r[3], r[4]); });
    // a large painted figure is drawn smooth, also in a game with pixelArt: true
    if (scene.cache.json.get(key).smooth) texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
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
    this.layers = Object.fromEntries(Object.entries(this.sheet.layers || {}).map(([id, l]) => [id, Object.assign({ key }, l)]));
    this.worn = {}; // the layer in each slot, for example { chest: 'chest_iron' }
    this.shown = {}; // the same, but a piece that is still loading waits
    this.animation = Object.keys(this.sheet.animations)[0];
    this.direction = this.sheet.directions[0];
    this.frame = 0;
    this.time = 0;
    scene.add.existing(this);
    const tick = (now, delta) => this.advance(delta);
    scene.events.on('update', tick);
    this.once('destroy', () => scene.events.off('update', tick));
    for (const [id, l] of Object.entries(this.layers)) if (l.piece === 'body') this.worn[l.slot] = id;
    this.dress();
  }

  /** Start a movement. The same loop goes on when only the direction changes. */
  play(animation, direction = this.direction) {
    if (!this.sheet.animations[animation]) throw new Error(this.key + ' has no animation "' + animation + '"');
    if (!this.sheet.directions.includes(direction)) throw new Error(this.key + ' has no direction "' + direction + '"');
    this.direction = direction;
    const begins = animation !== this.animation || !this.sheet.animations[animation].loop;
    if (begins) { this.animation = animation; this.frame = 0; this.time = 0; }
    this.show();
    if (begins) this.tell();
    return this;
  }

  /** Says "hit" in the frame where a blow lands. */
  tell() {
    const event = this.own('event').value;
    if (event && this.frame === event.frame) { const p = event.points[this.direction]; this.emit('hit', this.x + p[0] * this.scaleX, this.y + p[1] * this.scaleY); }
  }

  /** Put on a set, a piece or an item. A set that has no helmet takes off the one of another set. Returns the pieces that came off. */
  equip(what) {
    const ids = Object.keys(this.layers).filter((id) => id === what || this.layers[id].piece === what), off = [];
    if (!ids.includes(what) && ids.includes('chest_' + what) && !ids.includes('head_' + what) && this.layers.head_body) ids.push('head_body');
    if (!ids.length) throw new Error(this.key + ' has no piece "' + what + '"');
    for (const id of ids) {
      const { slot } = this.layers[id], old = this.worn[slot];
      if (old && old !== id && this.layers[old].piece !== 'body') off.push(old);
      this.worn[slot] = id;
    }
    this.dress();
    return off;
  }

  /** Take off what is in a slot: head, chest, gloves, legs, boots, weapon, shield, hip, cape or hair. Returns its name, or null when there was nothing. */
  unequip(slot) {
    const old = this.worn[slot], body = slot + '_body';
    if (this.layers[body]) this.worn[slot] = body; else delete this.worn[slot];
    this.dress();
    return old && this.layers[old].piece !== 'body' ? old : null;
  }

  /** More pieces for the same character, from another layers.json that was loaded and has the same directions and movements. */
  addPieces(what) {
    const more = ForgeSprite.sheet(this.scene, what), fits = (a, b) => b && a.frames === b.frames && a.ms === b.ms;
    if (['height', 'view', 'smooth'].some((k) => more[k] !== this.sheet[k]) || more.directions.join() !== this.sheet.directions.join() || Object.keys(more.animations).length !== Object.keys(this.sheet.animations).length || !Object.entries(this.sheet.animations).every(([n, a]) => fits(a, more.animations[n]))) throw new Error(what + ' does not fit ' + this.key + ': make both from the same character file, with the same height, view, directions, animations and fps');
    for (const [id, l] of Object.entries(more.layers)) this.layers[id] = Object.assign({ key: what }, l);
    return this;
  }

  /** The name of the texture with a piece alone, for a drop or the inventory. */
  icon(id) { return this.layers[id].key + '/' + this.layers[id].icon; }

  /** Show what is worn, as soon as its sheets are here. */
  dress() {
    let wait = 0;
    for (const id of Object.values(this.worn)) { const l = this.layers[id]; wait += ForgeSprite.fetch(this.scene, l.key, Object.values(l.animations).flatMap((a) => [a, a.over, a.effects])); }
    const ready = () => { this.shown = Object.assign({}, this.worn); if (this.scene) this.show(); };
    if (wait) { this.scene.load.once('complete', ready); this.scene.load.start(); } else ready();
  }

  /** The name of the movement with these things in the hands: "walk@weapon+shield", "walk@weapon", "walk@shield" or "walk", the first that exists. */
  pose() {
    const held = ['weapon', 'shield'].filter((slot) => this.shown[slot]).map((slot) => this.layers[this.shown[slot]].stance);
    return [held.join('+'), ...held].map((stance) => this.animation + '@' + stance).find((n) => this.sheet.animations[n]) || this.animation;
  }

  /** The effects or the event of this movement: a weapon or a shield can bring its own. */
  own(what) {
    const pose = this.pose(), l = Object.values(this.shown).map((id) => this.layers[id]).find((e) => e.animations[pose] && e.animations[pose][what]);
    return l ? { key: l.key, value: l.animations[pose][what] } : { key: this.key, value: this.sheet.animations[pose][what] };
  }

  /** Pixels that the ground goes in a second in this movement and direction; zero when the figure stays in its place. */
  groundSpeed() {
    const { move } = this.sheet.animations[this.animation], [x, y] = (move && move[this.direction]) || [0, 0];
    return { x: x * this.scaleX, y: y * this.scaleY };
  }

  advance(delta) {
    const a = this.sheet.animations[this.animation];
    this.time += delta;
    while (a.ms > 0 && this.time >= a.ms) {
      this.time -= a.ms;
      if (this.frame + 1 >= a.frames && !a.loop) { this.time = -Infinity; this.emit('finished', this.animation); return; } // it stays in the last frame
      this.frame = (this.frame + 1) % a.frames;
      this.show();
      this.tell();
    }
  }

  /** What is drawn now, from back to front: [{ key, a }], a: what the JSON says of the sheet. */
  pictures() {
    const s = this.sheet, glow = this.own('effects'), list = [];
    if (!s.order) { const a = s.animations[this.animation]; return [{ key: this.key, a }].concat(a.effects ? { key: this.key, a: a.effects } : []); }
    const pose = this.pose();
    for (const entry of s.order[this.direction]) { // "cape" is behind the body, "cape+" is the part of it before the body
      const l = this.layers[this.shown[entry.replace('+', '')]], a = l && l.animations[pose];
      if (a) list.push({ key: l.key, a: entry.endsWith('+') ? a.over : a });
    }
    return list.concat({ key: glow.key, a: glow.value }).filter((e) => e.a && e.a.file);
  }

  show() {
    const list = this.pictures(), turn = this.sheet.directions.indexOf(this.direction);
    while (this.list.length < list.length) this.add(new Phaser.GameObjects.Image(this.scene, 0, 0, list[0].key + '/' + list[0].a.file));
    this.list.forEach((image, i) => {
      const { key, a } = list[i] || {}, count = a && a.rects ? a.rects.length / this.sheet.directions.length : 0, r = count && a.rects[turn * count + this.frame];
      image.setVisible(!!a && (!count || !!r));
      if (r) image.setTexture(key + '/' + (a.pages ? a.pages[r[0]] : a.file), turn * count + this.frame).setDisplayOrigin(-r[5], -r[6]);
      else if (a && !count) {
        const turns = a.turns || this.sheet.directions.length, file = a.pages ? a.pages[Math.floor(turn / turns)] : a.file;
        image.setTexture(key + '/' + file, ((turn % turns) * a.lines + Math.floor(this.frame / a.columns)) * a.columns + (this.frame % a.columns)).setDisplayOrigin(a.anchor[0], a.anchor[1]);
      }
    });
    return this;
  }
}
if (typeof module === 'object' && module.exports) module.exports = ForgeSprite;
