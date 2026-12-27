// RPG demo - particle sprite sheets (glow, spark, smoke, slash, ring) + frame metadata.
'use strict';

module.exports = function build(forge, ctx) {
  const { particles } = forge;
  const defs = [
    ['glow', { size: 64, frames: 1, color: '#ffd27a' }],
    ['glow', { size: 64, frames: 4, color: '#8ad0ff' }, 'glow_blue_pulse'],
    ['spark', { size: 48, frames: 6 }],
    ['smoke', { size: 64, frames: 8, seed: 2 }],
    ['slash', { size: 96, frames: 6 }],
    ['ring', { size: 64, frames: 6, color: '#fff0c0' }],
  ];
  for (const [name, opts, alias] of defs) {
    const p = particles.particle(name, opts);
    const id = alias || name;
    ctx.save('particles/' + id, p.image);
    ctx.saveJSON('particles/' + id + '.frames', { frameWidth: p.frameSize, frameHeight: p.frameSize, frames: p.frames, layout: 'row' });
  }
};
