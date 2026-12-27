// RPG demo - seamless wood planks tile (+ stone, grass, dirt) with the lab-style parameters.
'use strict';

module.exports = function build(forge, ctx) {
  const { tileable } = forge;
  const woodParams = { preset: 'wood', seed: 12, resolution: 128, plank_count: 4, noise_density: 1, ramp_intensity: 1.1, grain: 0.65, scratches: 0.35 };
  const wood = tileable.tileable(woodParams);
  ctx.save('tiles/wood_planks', wood);
  ctx.save('tiles/wood_planks_tiled_2x2', tileable.repeat(wood, 2));
  ctx.saveJSON('tiles/wood_planks.params', woodParams);

  // pixel-art version of the same tile
  ctx.save('tiles/wood_planks_pixel_32', tileable.tileable(Object.assign({}, woodParams, { resolution: 32, mode: 'pixel' })));
  ctx.save('tiles/wood_dark', tileable.tileable({ preset: 'wood_dark', seed: 5, resolution: 128, plank_count: 6 }));

  for (const preset of ['dungeon_stone', 'brick', 'cobble', 'grass', 'dirt']) {
    const t = tileable.tileable({ preset, seed: 3, resolution: 128 });
    ctx.save('tiles/' + preset, t);
    ctx.save('tiles/' + preset + '_tiled_2x2', tileable.repeat(t, 2));
  }
};
