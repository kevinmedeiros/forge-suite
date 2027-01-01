#!/usr/bin/env node
// Builds every RPG demo script and composes showcase.png.
//   npm run demo                                                            -> out/
//   node bin/asset-forge-2d.js build projects/rpg_demo/build_all.js --out out
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPTS = ['generate_ui_kit.js', 'generate_potion_icons.js', 'generate_wood_tile.js', 'generate_particles.js', 'generate_sprites.js', 'generate_characters.js'];

module.exports = function build(forge, ctx) {
  for (const s of SCRIPTS) require('./' + s)(forge, ctx);
  ctx.log('wrote ' + path.relative(process.cwd(), require('./showcase').compose(forge, ctx.outDir)));
};

if (require.main === module) {
  const root = path.resolve(__dirname, '..', '..');
  const out = path.resolve(process.argv[2] || path.join(root, 'out'));
  const r = spawnSync(process.execPath, [path.join(root, 'bin', 'asset-forge-2d.js'), 'build', __filename, '--out', out], { stdio: 'inherit' });
  process.exit(r.status == null ? 1 : r.status);
}
