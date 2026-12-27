// RPG demo - pixel-art sprites: templates, a layered symmetric character, auto-shading, outlines, bob animation sheet.
'use strict';

module.exports = function build(forge, ctx) {
  const { sprite } = forge;
  const items = [];
  for (const n of ['hero', 'slime', 'coin', 'heart']) {
    const s = sprite.template(n);
    ctx.save('sprites/' + n, s);
    ctx.save('sprites/' + n + '_x4', s.scaleNearest(4));
    items.push({ name: n, image: s });
  }

  // Layered sprite authored on the LEFT half and mirrored (symmetry), with outline.
  const guard = sprite.layeredSprite({
    width: 16, height: 20, symmetry: true, outline: true, outlineColor: '#14100c',
    palette: { h: '#8a8f9a', H: '#c0c6d0', s: '#e8b88a', S: '#b8825a', t: '#7a2a2a', T: '#a83a32', b: '#4a3020', p: '#3a3f55', e: '#1a1410', g: '#d8a83a' },
    parts: [
      { offset: [0, 1], map: [
        '.....hhh',
        '....hhHH',
        '...hhHHh',
        '...hhsss',
        '...hssss',
        '...hsess',
        '....ssss',
        '....sSss',
        '.....sSS',
      ] },
      { offset: [0, 10], map: [
        '...ttttt',
        '..sttTtt',
        '..sttttt',
        '..Ssttgg',
        '...bbbbb',
        '....pppp',
        '....pppp',
        '....pppp',
        '...bbbbb',
      ] },
    ],
  });
  ctx.save('sprites/guard_symmetric', guard);
  ctx.save('sprites/guard_symmetric_x4', guard.scaleNearest(4));
  items.push({ name: 'guard', image: guard });

  const sheet = sprite.packSheet(items, { columns: items.length, padding: 1 });
  ctx.save('sprites/characters_sheet', sheet.image);
  ctx.saveJSON('sprites/characters_sheet.frames', sheet.frames);

  const bob = sprite.packSheet(sprite.bobFrames(sprite.template('slime')).map((image, i) => ({ name: 'bob_' + i, image })), { columns: 4, padding: 0 });
  ctx.save('sprites/slime_bob_sheet', bob.image);
  ctx.saveJSON('sprites/slime_bob_sheet.frames', bob.frames);
};
