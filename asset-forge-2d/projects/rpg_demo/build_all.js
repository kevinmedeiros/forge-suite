#!/usr/bin/env node
// Builds every RPG demo script into out/ and composes out/showcase.png.
'use strict';
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const forge = require('../../src/index');

const root = path.resolve(__dirname, '..', '..');
const out = path.resolve(process.argv[2] || path.join(root, 'out'));
const cli = path.join(root, 'bin', 'asset-forge-2d.js');
for (const s of ['generate_ui_kit.js', 'generate_potion_icons.js', 'generate_wood_tile.js', 'generate_particles.js', 'generate_sprites.js']) {
  const r = spawnSync(process.execPath, [cli, 'build', path.join(__dirname, s), '--out', out], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
require('./showcase').compose(forge, out);
