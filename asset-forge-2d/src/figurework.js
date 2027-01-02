// Asset Forge 2D - one of the threads of the command `figure`: it makes one movement at a time. See buildAll in figurefile.js.
'use strict';
const { parentPort, workerData } = require('worker_threads');
const { load, encode } = require('./figurefile');
const figure = require('./generators/figure');

const char = figure.create(load(workerData.file).spec);
parentPort.on('message', ({ id, kind, options }) => {
  try {
    const r = char[kind](options), files = Object.entries(r.files).map(([name, im]) => ({ name, width: im.width, height: im.height, data: im.data, png: encode(im) }));
    parentPort.postMessage({ id, result: Object.assign({}, r, { files }) }, files.map((f) => f.data.buffer));
  } catch (e) { parentPort.postMessage({ id, error: e.message }); }
});
