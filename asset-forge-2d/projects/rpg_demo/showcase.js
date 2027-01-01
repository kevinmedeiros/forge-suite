// RPG demo - composed showcase sheet (out/showcase.png) with labelled sections.
'use strict';
const path = require('path');
const forgeDefault = require('../../src/index');

function drawScaled(dst, src, dx, dy, s) {
  dx = Math.round(dx); dy = Math.round(dy);
  if (s >= 1 && Number.isInteger(s)) { dst.drawImage(src, dx, dy, { scale: s }); return; }
  const dw = Math.round(src.width * s), dh = Math.round(src.height * s);
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    // box average in premultiplied alpha
    const x0 = Math.floor(x / s), x1 = Math.max(x0 + 1, Math.floor((x + 1) / s));
    const y0 = Math.floor(y / s), y1 = Math.max(y0 + 1, Math.floor((y + 1) / s));
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = y0; yy < y1 && yy < src.height; yy++) for (let xx = x0; xx < x1 && xx < src.width; xx++) {
      const i = (yy * src.width + xx) * 4, al = src.data[i + 3] / 255;
      r += src.data[i] * al; g += src.data[i + 1] * al; b += src.data[i + 2] * al; a += al; n++;
    }
    if (!n || a <= 0) continue;
    dst.blendPixel(dx + x, dy + y, [r / a, g / a, b / a, (a / n) * 255], 1);
  }
}

function compose(forge, out) {
  forge = forge || forgeDefault;
  const L = (p) => forge.loadPNG(path.join(out, p));
  const W = 1280, H = 1490;
  const c = forge.createCanvas(W, H, { mode: 'smooth' });
  const bg = (x, y) => {
    const n = forge.noise.fbm(x / 180, y / 180, 9, { octaves: 3 });
    const v = 34 + n * 14;
    return [v * 1.05, v * 0.95, v * 0.85, 255];
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) c.setPixel(x, y, bg(x, y));
  const title = (text, x, y) => forge.font.drawText(c, text, x, y, { scale: 2, color: '#f0dcb0', shadow: '#14100c' });
  const label = (text, x, y, align) => forge.font.drawText(c, text, x, y, { scale: 1, color: '#cdbf9f', align: align || 'left' });

  forge.font.drawText(c, 'ASSET FORGE 2D - RPG DEMO SHOWCASE', 32, 22, { scale: 3, color: '#f4e8c8', shadow: '#14100c' });
  label('SPRITES, UI, ICONES, TILES E PARTICULAS GERADOS POR CODIGO (JAVASCRIPT -> PNG)', 34, 52);

  // --- Sprites
  title('SPRITES PIXEL ART', 32, 84);
  [['hero', 'HERO'], ['guard_symmetric', 'GUARD (SIMETRICO)'], ['slime', 'SLIME'], ['coin', 'COIN'], ['heart', 'HEART']].forEach(([n, lab], i) => {
    const img = L('sprites/' + n + '.png');
    const s = 6, cx = 36 + i * 124;
    drawScaled(c, img, cx + (116 - img.width * s) / 2, 116 + (124 - img.height * s), s);
    label(lab, cx + 58, 246, 'center');
  });
  drawScaled(c, L('sprites/slime_bob_sheet.png'), 36, 266, 3);
  label('SLIME BOB - 4 FRAMES', 270, 290);

  // --- Icons
  title('ICONES', 680, 84);
  drawScaled(c, L('icons/potions_sheet.png'), 690, 116, 1);
  ['sword', 'shield', 'gem', 'key', 'scroll'].forEach((n, i) => drawScaled(c, L('icons/item_' + n + '.png'), 690 + i * 76, 196, 1));
  label('POCOES: VARIACOES DE UMA BASE (COR / FORMATO) + ITENS', 690, 266);

  // --- UI
  title('UI KIT (9-SLICE, BOTOES, BARRAS, SLOTS, PAPEL)', 32, 330);
  drawScaled(c, L('ui/panel_parchment.png'), 40, 364, 1);
  drawScaled(c, L('ui/panel_dark.png'), 246, 364, 1);
  drawScaled(c, L('ui/panel_stone.png'), 40, 506, 1);
  drawScaled(c, L('ui/panel_forest.png'), 246, 506, 1);
  label('PAINEIS 9-SLICE: PERGAMINHO / ESCURO / PEDRA / FLORESTA', 40, 642);

  drawScaled(c, L('ui/buttons_parchment.png'), 470, 364, 1);
  drawScaled(c, L('ui/buttons_dark.png'), 596, 364, 1);
  label('BOTOES: NORMAL / HOVER / PRESSIONADO / DESATIVADO', 470, 516);
  drawScaled(c, L('ui/bars.png'), 470, 538, 1);
  drawScaled(c, L('ui/bar_health_segmented.png'), 470, 634, 1);
  label('BARRAS: VIDA / MANA / STAMINA / XP (+ SEGMENTADA)', 470, 660);
  drawScaled(c, L('ui/inventory_slots.png'), 466, 680, 1);
  label('SLOTS DE INVENTARIO (SELECIONADO, RARIDADE, HOVER)', 470, 740);

  drawScaled(c, L('ui/paper_light.png'), 790, 364, 1);
  drawScaled(c, L('ui/paper_dark.png'), 1030, 364, 1);
  label('PAPEL: RECORTE RASGADO, CLARO E ESCURO', 790, 532);
  drawScaled(c, L('ui/panel_source_parchment.png'), 790, 556, 2);
  drawScaled(c, L('ui/panel_source_dark.png'), 900, 556, 2);
  drawScaled(c, L('ui/panel_source_stone.png'), 1010, 556, 2);
  drawScaled(c, L('tiles/wood_planks_pixel_32.png'), 1120, 556, 3);
  label('FONTES 9-SLICE 48PX (+ MARGENS JSON)', 790, 660);
  label('MADEIRA PIXEL 32PX', 1120, 660);

  // --- Tiles
  title('TEXTURAS TILEABLE (2X2 PARA CONFERIR EMENDA)', 32, 858);
  ['wood_planks', 'wood_dark', 'dungeon_stone', 'brick', 'cobble', 'grass', 'dirt'].forEach((n, i) => {
    const img = n === 'wood_dark' ? forge.tileable.repeat(L('tiles/wood_dark.png'), 2) : L('tiles/' + n + '_tiled_2x2.png');
    const x = 40 + i * 176;
    drawScaled(c, img, x, 890, 150 / img.width);
    label(n.replace(/_/g, ' ').toUpperCase(), x + 75, 1046, 'center');
  });

  // --- Particles (right side column under paper)
  title('PARTICULAS', 32, 772);
  const groups = [];
  for (const n of ['glow', 'spark', 'smoke', 'slash', 'ring']) {
    const img = L('particles/' + n + '.png');
    const fs = img.height, frames = img.width / fs;
    const show = Math.min(frames, n === 'glow' ? 1 : 5);
    groups.push({ n, img, fs, frames, show, w: show * 58 });
  }
  const total = groups.reduce((a, g) => a + g.w, 0);
  const gap = (W - 80 - total) / (groups.length - 1);
  let px = 40;
  for (const g of groups) {
    label(g.n.toUpperCase(), px + g.w / 2, 790, 'center');
    for (let f = 0; f < g.show; f++) {
      const idx = g.frames <= g.show ? f : Math.round((f * (g.frames - 1)) / (g.show - 1));
      drawScaled(c, g.img.crop(idx * g.fs, 0, g.fs, g.fs), px + f * 58 + 1, 800, 56 / g.fs);
    }
    px += g.w + gap;
  }

  // --- Characters
  title('PERSONAGEM COM EQUIPAMENTO (UMA FOLHA POR PEÇA)', 32, 1082);
  drawScaled(c, L('characters/equipment.png'), 64, 1106, 2);
  ['CORPO', '+ CABELO', '+ PERNAS', '+ BOTAS', '+ PEITO', '+ LUVAS', '+ CAPACETE', '+ CAPA E ARMAS'].forEach((t, i) => label(t, 136 + i * 144, 1258, 'center'));
  drawScaled(c, L('characters/bodies.png'), 64, 1284, 2);
  ['MÉDIO', 'MAGRO', 'FORTE', 'CHIBI', 'COURO', 'MAGO', 'OUTRAS CORES', 'PEÇA NOVA'].forEach((t, i) => label(t, 136 + i * 144, 1446, 'center'));
  label('A MESMA ARMADURA EM QUATRO CORPOS, E OUTROS CONJUNTOS', 64, 1466);

  const file = path.join(out, 'showcase.png');
  forge.savePNG(c, file);
  return file;
}

module.exports = { compose };
if (require.main === module) compose(forgeDefault, path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'out')));
