'use strict';
// The readers for game engines (engines/). Phaser is replaced by the few things that the reader uses; Godot is not tested here.
const test = require('node:test');
const assert = require('node:assert/strict');
const { figure, effects } = require('../src/index');
const { sheet, shield } = require('../test-helpers/mannequin');

class Events {
  constructor() { this.calls = {}; }
  on(name, fn) { (this.calls[name] = this.calls[name] || []).push(fn); return this; }
  once(name, fn) { return this.on(name, fn); }
  off(name, fn) { this.calls[name] = (this.calls[name] || []).filter((f) => f !== fn); }
  emit(name, ...args) { for (const fn of this.calls[name] || []) fn(...args); }
}
class Container extends Events {
  constructor(scene, x, y) { super(); Object.assign(this, { scene, x, y, scaleX: 1, scaleY: 1, list: [] }); }
  add(child) { this.list.push(child); }
}
class Image {
  setVisible(v) { this.visible = v; return this; }
  setTexture(key, frame) { Object.assign(this, { key, frame }); return this; }
  setDisplayOrigin(x, y) { this.origin = [x, y]; return this; }
}
global.Phaser = { GameObjects: { Container, Image } };
const ForgeSprite = require('../engines/forge-sprite.phaser.js');
const scene = (json) => ({ cache: { json: { get: (key) => json[key] } }, add: { existing() {} }, events: new Events() });
const hero = figure.create({ height: 40, body: sheet({ height: 400 }), items: { wall: { kind: 'shield', image: shield() } } });

test('the Phaser reader shows the right frame and says when the blow lands', () => {
  const o = { name: 'hero', outfit: { items: ['wall'] }, animations: ['walk', 'block'], directions: ['s', 'e'], fps: 10, maxSize: 200 }, { manifest } = hero.render(o), a = manifest.animations.block;
  assert.ok(a.lines > 1, 'the sheet goes on in the next row');
  const s = new ForgeSprite(scene({ hero: manifest }), 100, 200, 'hero'), log = [];
  s.on('hit', (x, y) => log.push(['hit', s.frame, x, y])); s.on('finished', (name) => log.push(['finished', name, s.frame]));
  s.play('block', 'e');
  for (let i = 0; i < 400; i++) { s.advance(1000 / 60); const [image] = s.list; assert.equal(image.key, 'hero/' + a.file); assert.equal(image.frame, a.columns * a.lines + s.frame); assert.deepEqual(image.origin, a.anchor); }
  const p = a.event.points.e;
  assert.deepEqual(log, [['hit', a.event.frame, 100 + p[0], 200 + p[1]], ['finished', 'block', a.frames - 1]]);
  s.play('walk', 's'); s.advance(a.ms * 2.5); const f = s.frame; assert.ok(f > 0); assert.equal(s.play('walk', 'e').frame, f, 'the same loop goes on'); assert.equal(s.play('block').frame, 0);
  assert.deepEqual(s.groundSpeed(), { x: 0, y: 0 }, 'a block stays in its place'); s.scaleX = 2; s.play('walk', 'e'); assert.deepEqual(s.groundSpeed(), { x: manifest.animations.walk.move.e[0] * 2, y: 0 }); s.play('walk', 's'); assert.ok(s.groundSpeed().y > 5 && s.groundSpeed().x === 0);
});

test('the Phaser reader draws the layers in the order of the direction, and effects', () => {
  const { manifest } = hero.layers({ items: ['wall'], animations: ['walk'], directions: ['s', 'e'], fps: 4 }), orb = effects.sheet('orb', { size: 32 }).info, s = new ForgeSprite(scene({ hero: manifest, orb: Object.assign({ name: 'orb', file: 'orb.png' }, orb) }), 0, 0, 'hero');
  s.layers = Object.keys(manifest.layers);
  for (const d of ['s', 'e']) {
    s.play('walk', d);
    const files = manifest.order[d].map((slot) => Object.values(manifest.layers).find((l) => l.slot === slot).files.walk).filter(Boolean);
    assert.deepEqual(s.list.filter((i) => i.visible).map((i) => i.key), files.map((f) => 'hero/' + f));
  }
  const e = new ForgeSprite(s.scene, 0, 0, 'orb'); e.advance(orb.ms * (orb.frames + 2.5)); assert.equal(e.list[0].key, 'orb/orb.png'); assert.equal(e.list[0].frame, 2, 'an effect that repeats');
});
