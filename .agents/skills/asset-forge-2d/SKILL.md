---
name: asset-forge-2d
description: Gera assets 2D de jogo (sprites pixel art, UI 9-slice, botões, barras, slots, ícones, partículas, texturas tileable, personagens com equipamento que muda o visual e personagens desenhados que viram sprite sheets animadas) por código JavaScript com o Asset Forge 2D e exporta PNG para importar na engine. Use quando precisar criar ou ajustar sprites, interface, ícones, partículas/VFX 2D, texturas de chão/parede ou um personagem 2D customizável (armadura, capacete, botas, luvas, armas em camadas), quando precisar animar um personagem a partir de um desenho ou de uma folha de concept art (andar, correr, atacar, morrer, com efeitos), ou quando o usuário pedir para usar o Asset Forge 2D ou o laboratório de parâmetros.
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
6. Para ajuste fino de textura, use o laboratório lab/index.html: o usuário mexe nos parâmetros e exporta o **JSON do preset**, que gera a mesma imagem no Node com forge.fromPreset(preset). Para personagens, lab/character.html exporta a **receita JSON**: forge.character.create(receita).render(receita.items).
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

## Personagem com equipamento

Para personagem que troca de roupa, armadura ou arma, use forge.character. Não desenhe cada combinação nem cada peça quadro a quadro: uma peça é um conjunto de formas presas ao corpo e sai alinhada em todas as poses, direções e corpos.

~~~js
const heroi = forge.character.create({ body: 'average', height: 48, view: 'rpg', directions: 4 });   // view: 'side' para idle/plataforma
const folhas = heroi.render(['hair_short', 'plate_helmet', 'plate_chest', 'plate_boots', 'sword',
  { item: 'plate_chest', name: 'gold_chest', colors: { metal: '#d9a53a' } }]);
folhas.save(ctx, 'personagens/heroi');                                                  // body.png, items/*.png, character.json
ctx.save('personagens/previa', folhas.dress(['hair_short', 'gold_chest', 'sword']));    // para revisar
~~~

1. Combine com o usuário corpo, altura, câmera e direções **antes** de criar peças: mudar depois obriga a gerar todas as folhas de novo.
2. Veja o que já existe com node bin/asset-forge-2d.js presets; recolorir uma peça pronta vem antes de criar outra.
3. Peça nova: copie a mais parecida de src/generators/wardrobe.js para o script do projeto. Roupa e armadura usam shell (casca da parte do corpo); enfeites e armas usam on. Saias e robes precisam de over: ['thigh', 'shin', 'foot'].
4. Revise a prévia ampliada (scaleNearest(4)) de frente, de lado e de costas, parado e atacando, antes de gerar o conjunto inteiro.
5. Na engine: um sprite por camada, na ordem de draw do character.json, todos no mesmo quadro. Trocar equipamento é trocar a textura da camada. Respeite hides (o elmo esconde o cabelo).
6. Cada corpo precisa do seu próprio conjunto de folhas.

O formato das peças, o character.json e os limites estão no README, em "Personagem com equipamento".

## Personagem desenhado (concept art, anime, pintura)

Quando o personagem tem de ter a aparência de um **desenho**, use forge.figure: uma folha de quatro vistas vira sprites de todos os movimentos e direções. **Nunca peça quadros de animação a um gerador de imagens**: cada quadro sai com outro rosto e outra armadura. Peça só as folhas; o movimento é do forge.

1. Escreva o pedido com node bin/asset-forge-2d.js prompt character --character "..." --style pixel (ou anime, painted, ou um texto seu) e use o texto inteiro, sem cortar. Usar gerador de imagens por IA só quando o usuário pedir; senão, entregue o texto ou peça a folha desenhada.
2. Rode check-sheet na imagem (PNG) **antes de qualquer outra coisa**. Recusada: acrescente ao pedido a frase da linha "->" e gere de novo. Não corrija a imagem à mão nem force uma folha recusada.
3. Mostre a folha aceita ao usuário e espere a aprovação. Só depois faça as outras, sempre com ela como imagem de referência: prompt body, prompt equipment (uma por conjunto), prompt diagonal (para 4 ou 8 direções com bom rosto) e prompt items. Confira cada uma com check-sheet (--kind diagonal, --kind items --count N). Robe, vestido ou saia longa: use --robe em character, body e equipment.
4. Descreva o personagem em um JSON ("look": "pixel" para pixel art com tons chapados e contorno; sem look, pintura em alta resolução) com **height igual à altura do personagem na tela** (padrão: 256 na pintura, 128 no pixel; nunca gere pequeno para ampliar no jogo) e rode node bin/asset-forge-2d.js figure heroi.json --out <saida>. Comece com um conjunto, 2 direções e animations: ["idle", "walk", "attack"].
5. Abra <nome>_preview.png (PNG animado), olhe o rosto, as junções da armadura e os pés, e mostre ao usuário antes de gerar o resto.
6. Movimento com poucos quadros: aumente fps (20 é o padrão; 24 a 30 é mais macio). Pé escorregando no jogo: mova o personagem com a velocidade de move, no JSON (ground_speed() em Godot, groundSpeed() em Phaser), e não com um número seu. Movimento novo: siga "O que dá vida a um golpe" no README. O comando diz quantos MB as folhas ocupam na memória do jogo. Se for demais: "pack": true, depois menos fps, menos direções e, por último, menos altura.
7. Na engine: desenhe cada quadro pelo anchor do JSON e a folha _fx por cima; filtro Linear quando o JSON tem smooth: true, Nearest em pixel art. Em Godot 4 e Phaser, copie o leitor pronto de engines/. event diz o quadro e o ponto em que o golpe acerta ou a magia sai. Leia os avisos do comando (pulso, mão que não fecha, arma no chão) e corrija antes de entregar.
8. Equipamento que o personagem encontra e veste: acrescente "layers" ao JSON (peças, itens e ícones para drop e inventário) e, no jogo, use equip, unequip, icon e add_pieces do leitor de engines/. Não gere uma folha por combinação nem troque texturas à mão. Armadura nova mais tarde: gere só ela, com "body": false e a mesma view, directions, animations e fps. Veja "Trocar equipamento com o jogo rodando" no README.
9. Habilidades: node bin/asset-forge-2d.js effect <nome> --colors <cor> --out <saida> (impact, wave, spin, orb, explosion, flame, ice, lightning, circle, heal, shockwave, dust). Com personagem pintado, acrescente --smooth e --size 192 ou mais. Combine o movimento cast com um efeito no event.points. Não peça efeitos a um gerador de imagens. As opções estão no README, em "Efeitos de habilidade".

Robe e saia longa se movem como tecido, mas as duas botas têm que aparecer embaixo da barra. Escudo é um item (kind: "shield", no braço esquerdo) e o movimento dele é block. Cajado é uma arma com length de 0.8 ou mais: o forge segura com as duas mãos no golpe e o afasta da roupa; não ajuste isso à mão. A mão também é do forge: ela se fecha em volta do cabo com os dedos e o polegar, e o pulso não passa do que um pulso de verdade faz. Se o comando avisar (WARNING) que os dedos não fecham em volta do cabo ou que não há onde segurar, mude grip no item e rode de novo; não entregue com esse aviso. O formato do JSON e os limites estão no README, em "Personagem desenhado que vira sprite animado".

Escolha: forge.character quando tudo é feito por código e o jogo tem muitas peças combináveis; forge.figure quando existe (ou vai existir) um desenho a respeitar.

## Regras de qualidade

- Sempre fixe seed para resultados reproduzíveis.
- Pixel art: mode: 'pixel', outline de 1 px escuro, escala por inteiro (scaleNearest). UI detalhada: mode: 'smooth'.
- Texturas tileable: confira a emenda com forge.tileable.repeat(tile, 2) ou forge.tileable.seamScore(tile) (ratio <= 1.25).
- Outline consistente em sprites e ícones; luz vindo de cima/esquerda.
- Não use gerador de imagem por IA para estes assets, a menos que o usuário peça.
- Liste no final os arquivos PNG gerados e mostre a folha de contato para revisão.
