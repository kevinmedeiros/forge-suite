'use strict';
// The readers for game engines (engines/). Phaser is replaced by the few things that the reader uses; Godot is not tested here.
const test = require('node:test');
const assert = require('node:assert/strict');
const { figure, effects } = require('../src/index');
const { sheet, objects, shield, STEEL } = require('../test-helpers/mannequin');

class Events {
  constructor() { this.calls = {}; }
  on(name, fn) { (this.calls[name] = this.calls[name] || []).push(fn); return this; }
  once(name, fn) { const one = (...args) => { this.off(name, one); fn(...args); }; return this.on(name, one); }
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

test('the Phaser reader shows an effect', () => {
  const orb = effects.sheet('orb', { size: 32 }).info, e = new ForgeSprite(scene({ orb: Object.assign({ name: 'orb', file: 'orb.png' }, orb) }), 0, 0, 'orb');
  e.advance(orb.ms * (orb.frames + 2.5)); assert.equal(e.list[0].key, 'orb/orb.png'); assert.equal(e.list[0].frame, 2, 'an effect that repeats');
});

test('equipment is changed in the middle of a movement with the Phaser reader', () => {
  const body = sheet({ height: 400 }), steel = sheet({ height: 400, colors: STEEL }), items = { wall: { kind: 'shield', image: shield() }, sword: { kind: 'weapon', image: objects(), index: 0 }, staff: { kind: 'weapon', image: objects(), index: 0, length: 0.95 } };
  const c = figure.create({ height: 40, body, sets: { steel }, items }), o = { animations: ['walk', 'attack'], directions: ['s', 'n'], fps: 4, icons: 24 }, first = c.layers(Object.assign({ sets: [], items: ['sword', 'staff'] }, o)).manifest, later = c.layers(Object.assign({ body: false, sets: ['steel'], items: ['wall'] }, o)).manifest;
  // a loader that has only some of the sheets
  const have = new Set(), asked = [], S = scene({ hero: first, drop: later }), load = new Events();
  const files = (m, want) => Object.entries(m.layers).filter(([id, l]) => want(id, l)).flatMap(([, l]) => Object.values(l.animations)).concat(Object.values(m.animations)).flatMap((a) => [a, a.over, a.effects]).filter((a) => a && a.file).map((a) => a.file);
  for (const f of files(first, () => true)) have.add('hero/' + f);
  S.textures = { exists: (k) => have.has(k) }; S.load = Object.assign(load, { spritesheet: (k, url, cell) => asked.push([k, url, cell.frameWidth]), start() {} }); first.folder = 'art/'; later.folder = 'art/later/';
  const s = new ForgeSprite(S, 0, 0, 'hero'), seen = () => s.list.filter((i) => i.visible).map((i) => i.key), has = (word) => seen().some((k) => k.includes(word));
  assert.deepEqual(s.worn, Object.fromEntries(figure.SLOTS.map((k) => [k, k + '_body'])), 'it starts with the body'); s.play('walk', 's'); assert.ok(has('hero/chest_body_walk.png') && has('hero/head_body_walk.png') && !has('sword'));
  s.advance(first.animations.walk.ms * 1.5); assert.deepEqual(s.equip('sword'), []); assert.equal(s.frame, 1, 'the walk goes on'); assert.ok(has('hero/item_sword_walk_weapon') && has('hero/chest_body_walk_weapon.png'), 'the arm with a weapon swings less');
  // the blow lands where the blade of this weapon is, and the movements of a staff are others
  const hit = (d) => { const log = []; s.once('hit', (x, y) => log.push([x, y])); s.play('attack', d); for (let i = 0; i < 200; i++) s.advance(20); s.play('walk'); s.calls.hit = []; return log[0]; };
  assert.deepEqual(hit('s'), first.layers.item_sword.animations.attack.event.points.s); assert.deepEqual(s.equip('item_staff'), ['item_sword']); assert.deepEqual(hit('n'), first.layers.item_staff.animations['attack@staff'].event.points.n);
  s.play('walk', 's'); assert.ok(has('hero/chest_body_walk_staff.png') && has('hero/item_staff_walk_staff')); assert.equal(s.unequip('weapon'), 'item_staff'); assert.equal(s.unequip('weapon'), null); assert.ok(has('hero/chest_body_walk.png') && !has('staff'));
  // pieces of another file: they are loaded when they are put on, and the old ones stay until then
  assert.throws(() => s.equip('steel'), /hero has no piece "steel"/); s.addPieces('drop'); assert.equal(s.icon('chest_steel'), 'drop/chest_steel_icon.png');
  assert.deepEqual(s.equip('chest_steel'), []); assert.ok(has('hero/chest_body_walk.png') && !has('steel')); assert.ok(asked.some(([k, url, w]) => k === 'drop/chest_steel_walk.png' && url === 'art/later/chest_steel_walk.png' && w === later.layers.chest_steel.animations.walk.cell[0])); assert.ok(asked.every(([k]) => k.startsWith('drop/chest_steel')));
  asked.forEach(([k]) => have.add(k)); load.emit('complete'); assert.ok(has('drop/chest_steel_walk.png') && !has('hero/chest_body')); assert.equal(s.worn.head, 'head_body');
  for (const f of files(later, () => true)) have.add('drop/' + f);
  s.equip('steel'); assert.deepEqual(Object.values(s.worn), figure.SLOTS.map((k) => k + '_steel')); s.equip('wall'); assert.equal(s.pose(), 'walk@shield'); s.equip('sword'); assert.equal(s.pose(), 'walk@weapon+shield'); s.unequip('weapon'); const order = first.order.s.filter((e) => s.worn[e.replace('+', '')]);
  assert.ok(seen().findIndex((k) => k.includes('legs')) < seen().findIndex((k) => k.includes('chest')) && order.length >= seen().length - 1); assert.equal(s.unequip('chest'), 'chest_steel'); assert.ok(has('hero/chest_body_walk_shield.png'));
  const other = c.layers(Object.assign({}, o, { body: false, sets: ['steel'], items: [], fps: 8 })).manifest; S.cache.json.get = (k) => ({ hero: first, other })[k]; assert.throws(() => s.addPieces('other'), /other does not fit hero: make both from the same character file/);
});
