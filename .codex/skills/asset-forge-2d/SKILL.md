---
name: asset-forge-2d
description: Gera assets 2D de jogo (sprites pixel art, UI 9-slice, botões, barras, slots, ícones, partículas e texturas tileable) por código JavaScript com o Asset Forge 2D e exporta PNG para importar na engine. Use quando precisar criar ou ajustar sprites, interface, ícones, partículas/VFX 2D ou texturas de chão/parede, ou quando o usuário pedir para usar o Asset Forge 2D ou o laboratório de parâmetros.
---

# Asset Forge 2D

Biblioteca JavaScript sem dependências que desenha assets 2D por código e exporta PNG. Leia o README.md da pasta asset-forge-2d/ para a API completa.

## Regra principal

**Gere a UI, os sprites, os ícones e as partículas no Asset Forge 2D e importe os PNGs na engine.**
Não desenhe a interface proceduralmente dentro da engine (por exemplo, com _draw(), StyleBox ou polígonos da Godot): isso já deixou a UI serrilhada/pixelizada. Na engine, use os PNGs como TextureRect, NinePatchRect (com as margens do arquivo .9slice.json), Sprite2D, AtlasTexture ou partículas com textura.

## Fluxo

1. Leia a direção de arte do projeto (SPEC.md, paleta, estilo). Se não existir, peça ou proponha uma e registre em .md.
2. Crie um script curto por asset ou família em projects/<familia>/generate_<asset>.js que chama a biblioteca. Não escreva rasterizador próprio.
3. Gere: node <caminho>/asset-forge-2d/bin/asset-forge-2d.js build projects/<familia>/generate_<asset>.js --out <saida>
4. Revise visualmente o PNG (abra a imagem). Para vários assets, monte uma folha: node bin/asset-forge-2d.js sheet <saida> --out <saida>/sheet.png
5. Aprove primeiro **um asset base** da família; variações são cópias modificadas desse script (trocar cor, seed, forma) para manter coesão.
6. Para ajuste fino de textura, use o laboratório lab/index.html: o usuário mexe nos parâmetros e exporta o **JSON do preset**, que entra direto em forge.tileable.tileable(preset) ou forge.noise.paper(preset).
7. Importe os PNGs na engine. Pixel art: filtro **Nearest**; UI detalhada: filtro Linear/mipmaps conforme a engine.

## Receitas rápidas

~~~js
module.exports = function build(forge, ctx) {
  // Painel 9-slice + fonte e margens para NinePatchRect
  const src = forge.ui.panelSource({ theme: 'parchment', size: 48, border: 8, seed: 4 });
  ctx.save('ui/panel_source', src.image);
  ctx.saveJSON('ui/panel_source.9slice', { margins: src.margins });
  ctx.save('ui/panel', forge.ui.panel(192, 128, { source: src }));

  // Botões nos 4 estados
  ctx.save('ui/buttons', forge.ui.buttonStates(112, 36, { theme: 'parchment', label: 'Jogar', vertical: true }).image);

  // Textura tileable (parâmetros iguais aos do laboratório)
  ctx.save('tiles/wood', forge.tileable.tileable({ preset: 'wood', seed: 12, resolution: 128, plank_count: 4, noise_density: 1, ramp_intensity: 1.1 }));

  // Papel rasgado para painéis diegéticos
  ctx.save('ui/paper', forge.noise.paper({ seed: 7, resolution: [220, 160], paper_cut: 0.55, cut_style: 'mixed' }));

  // Ícone, sprite e partículas
  ctx.save('icons/potion_mana', forge.icons.potion({ size: 64, liquid: '#3a6ad8' }));
  ctx.save('sprites/hero', forge.sprite.template('hero'));
  const slash = forge.particles.particle('slash', { size: 96, frames: 6 });
  ctx.save('particles/slash', slash.image);
  ctx.saveJSON('particles/slash.frames', { frameWidth: slash.frameSize, frameHeight: slash.frameSize, frames: slash.frames });
};
~~~

## Regras de qualidade

- Sempre fixe seed para resultados reproduzíveis.
- Pixel art: mode: 'pixel', outline de 1 px escuro, escala por inteiro (scaleNearest). UI detalhada: mode: 'smooth'.
- Texturas tileable: confira a emenda com forge.tileable.repeat(tile, 2) ou forge.tileable.seamScore(tile) (ratio <= 1.25).
- Outline consistente em sprites e ícones; luz vindo de cima/esquerda.
- Não use gerador de imagem por IA para estes assets, a menos que o usuário peça.
- Liste no final os arquivos PNG gerados e mostre a folha de contato para revisão.
