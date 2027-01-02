# Asset Forge 2D

Biblioteca **JavaScript / Node.js** para gerar assets 2D de jogo **por código** e exportar **PNG**: sprites pixel art, UI (painéis 9-slice, botões, barras, slots), ícones, partículas, texturas tileable, **personagens com equipamento que muda o visual** e **personagens desenhados que viram sprites animados**. Inclui um **laboratório** em HTML para ajustar texturas e vestir personagens ao vivo.

> **Filosofia.** O Asset Forge 2D segue a ideia de *arte como código*: uma biblioteca JavaScript desenha ilustrações, UI, ícones, partículas e sprites por código e renderiza tudo em PNG para importar no jogo. Um laboratório no navegador permite ajustar cores, preset, intensidade das rampas, recorte do papel, densidade do ruído, quantidade de tábuas/riscos e resolução (pixel art vs detalhado), e exportar os parâmetros como JSON.

## Características

- **Zero dependências.** Encoder/decoder PNG próprio sobre o zlib do Node. Roda igual em Windows, macOS e Linux, sem compilação nativa. Requer Node >= 18.
- **Determinístico.** Mesma seed = mesmos pixels = mesmo PNG, em qualquer sistema.
- **Dois modos de render:** smooth (bordas suavizadas por distância assinada, UI/ícones em alta resolução) e pixel (bordas duras, alpha binário, pixel art nítido).
- **Mesmos fontes no Node e no navegador:** o laboratório carrega os mesmos arquivos de src/ e a mesma função forge.fromPreset (os testes comparam todos os presets pixel a pixel).

## Início rápido

~~~bash
cd forge-suite/asset-forge-2d
npm test                                   # testes automatizados (node --test)
npm run demo                               # gera projects/rpg_demo -> out/ + out/showcase.png
npm run build-asset -- projects/rpg_demo/generate_ui_kit.js --out out
node bin/asset-forge-2d.js sheet out --out out/contact_sheet.png --columns 8
npm run lab                                # mostra o caminho das páginas do laboratório (abra no navegador)
~~~

## CLI

| Comando | O que faz |
|---|---|
| node bin/asset-forge-2d.js build <script.js> [--out <dir>] | Executa um script de asset. Padrão de saída: out/ ao lado do script. |
| node bin/asset-forge-2d.js sheet <dir> --out <sheet.png> [--columns N] [--cell N] [--title T] | Monta uma folha de contato rotulada com todos os PNG da pasta (recursivo). |
| node bin/asset-forge-2d.js presets | Lista presets de tiles, temas de UI, ícones, partículas, sprites, peças/corpos/animações de personagem, animações de forge.figure, efeitos, cores de efeito e paletas. |
| node bin/asset-forge-2d.js prompt <etapa> [--character, --clothes, --equipment, --items, --style "..."] | Escreve o pedido da folha para um gerador de imagens. Etapas: character, body, equipment, diagonal, items. |
| node bin/asset-forge-2d.js check-sheet <folha.png...> [--kind turnaround, diagonal ou items] [--count N] | Diz se a folha serve e, se não, o que pedir. Sai com erro quando alguma não serve. |
| node bin/asset-forge-2d.js figure <personagem.json> [--out <dir>] | Sprites animados de um personagem desenhado. |
| node bin/asset-forge-2d.js effect <nome...> [--size N, --colors nome ou lista, --angle graus, --frames N, --seed N, --out <dir>] | Efeitos de habilidade animados: folha, JSON e prévia de cada um. all gera todos. |
| node bin/asset-forge-2d.js lab | Imprime o caminho das duas páginas do laboratório (texturas/UI e personagem). |

Um erro aparece em poucas linhas, com a linha do seu script que o causou. Acrescente --traceback ao comando para ver o erro completo.

### Formato de um script de asset

~~~js
// projects/meu_jogo/generate_painel.js
module.exports = function build(forge, ctx) {
  const p = forge.ui.panel(96, 64, { theme: 'parchment', seed: 3 });
  ctx.save('ui/painel', p);          // -> <out>/ui/painel.png
  ctx.saveJSON('ui/painel.meta', { ok: true });
  // ou: return { 'ui/painel.png': p };
};
~~~

ctx.outDir, ctx.scriptDir, ctx.save(nome, canvas), ctx.saveJSON(nome, obj), ctx.log(...).

## API (resumo)

~~~js
const forge = require('./src');           // ou caminho até asset-forge-2d/src

// Canvas
const c = forge.createCanvas(64, 64, { mode: 'smooth', seed: 1 });
c.rect(x, y, w, h, cor)            c.strokeRect(...)        c.roundedRect(x, y, w, h, r, cor, { strokeWidth })
c.circle(cx, cy, r, cor, opts)     c.ellipse(cx, cy, rx, ry, cor)   c.polygon([[x,y],...], cor)
c.line(x0, y0, x1, y1, cor, largura)                          c.bezier([x,y],[x,y],[x,y],[x,y], cor, largura)
c.gradient({ type: 'linear'|'radial', colors: [...], direction, rect, mask: 'alpha', steps })
c.outline('#1a1410', { width: 1, inside: false })            c.dropShadow({ dx, dy, blur, color, opacity })
c.glow(cor, raio, opacidade)       c.nineSlice(src, dx, dy, dw, dh, margens, { scale, mode: 'stretch'|'tile' })
c.quantize(paleta, { dither: 0..1, matrix: 2|4|8 })          c.drawImage(outro, dx, dy, { scale, alpha, tint })
c.scaleNearest(4)  c.mirrorLeftToRight()  c.flipX()  c.crop(x, y, w, h)  c.wrap = true // desenho tileable
forge.savePNG(c, 'arquivo.png');  forge.loadPNG('arquivo.png');
~~~

### Ruído e texturas (forge.noise)

- valueNoise, perlin, worley, fbm, ridged — todos aceitam period para repetição perfeita.
- woodPlanks({ seed, resolution, plank_count, grain, scratches, bevel, segments, direction, knots, noise_density, ramp_intensity, colors, mode })
- stoneTiles({ style: 'dungeon'|'brick'|'cobble', rows, cols, cells, mortar, bevel, cracks, ... })
- ground({ kind: 'grass'|'dirt', blades, pebbles, flowers, cracks, ... })
- paper({ seed, resolution, variant: 'light'|'dark', paper_cut: 0..1, cut_style: 'torn'|'deckle'|'notches'|'mixed', stains, fibers, shadow }) — fundo transparente fora do papel.
- remapRamp(canvas, cores, { intensity, steps }), quantizePalette(canvas, paleta, { dither }).
- forge.Ramp, forge.PALETTES, forge.color.{ parseColor, shade, mix, makeRamp, toHex }.

### Geradores (src/generators)

| Módulo | Funções |
|---|---|
| forge.sprite | fromPixelMap(linhas, legenda, { outline, shading, symmetry, scale }), layeredSprite(def) (partes em camadas, simetria, outline), autoShade(canvas), template('hero'/'slime'/'coin'/'heart'), packSheet(itens, { columns, padding }) -> { image, frames }, bobFrames(sprite) |
| forge.ui | panelSource({ theme, size, border }) -> { image, margins } (fonte 9-slice), panel(w, h, opts), button(w, h, { state: 'normal'/'hover'/'pressed'/'disabled', label }), buttonStates(w, h), bar(w, h, { kind: 'health'/'mana'/'xp'/'stamina', value, segments, label }), slot(tamanho, { icon, state, rarity }); temas: parchment, dark, stone, forest. Fonte bitmap 5x7 embutida (forge.font.drawText), com os acentos do português e todos os símbolos do teclado; o texto sai sempre em maiúsculas. |
| forge.icons | potion({ size, liquid, shape: 'round'/'flask'/'tall'/'diamond', fill, glow }), sword, shield, gem, key, scroll, icon(nome, opts) |
| forge.particles | glow, spark, smoke, slash, ring, particle(nome, { size, frames, color, seed }) -> { image, frames, frameSize } (quadros em linha) |
| forge.tileable | tileable({ preset, seed, resolution, noise_density, plank_count, ramp_intensity, mode }), repeat(tile, nx, ny), seamScore(tile); presets: wood, wood_dark, dungeon_stone, brick, cobble, grass, dirt |
| forge.character | create({ body, height, view, directions, animations, ... }).render(peças) -> folhas do corpo e de cada peça; item(nome ou definição); ITEMS, BODIES, VIEWS, SLOTS, ANIMATIONS. Veja a seção abaixo. |
| forge.figure | create({ height, body, sets, items, diagonal, motions }) -> render(opções), layers(opções), still({ animation, time, direction, outfit }); check(imagem, { kind }), prompts. Veja a seção "Personagem desenhado". |
| forge.effects | effect(nome, opções) -> { frames, image, frameSize, ms }; sheet(nome, opções) -> { image, frames, info }. Veja a seção "Efeitos de habilidade". |
| forge.fromPreset | fromPreset(preset): gera a imagem de um JSON exportado pelo laboratório (qualquer preset de tile, paper, paper_dark, panel ou button) |

## Personagem com equipamento (forge.character)

Gera um personagem em pixel art e **uma folha separada para cada peça de equipamento** (cabelo, capacete, peito, luvas, pernas, botas, capa, arma e escudo). Todas as folhas têm os mesmos quadros do corpo: para vestir o personagem, o jogo só desenha uma folha em cima da outra.

O personagem é um boneco com esqueleto e cada peça é presa às partes do corpo. Por isso a mesma peça acompanha todas as poses e direções e serve em qualquer corpo, sem redesenhar nada.

~~~js
module.exports = function build(forge, ctx) {
  const heroi = forge.character.create({
    body: 'average',      // average, slim, brute, chibi ou { base: 'slim', head: 0.35 }
    height: 48,           // altura em pixels; o quadro tem o dobro (frame muda isso)
    view: 'rpg',          // side (idle, plataforma), rpg (2.5D visto de cima), isometric, ou o ângulo da câmera em graus
    directions: 4,        // 1, 2, 4, 8 ou uma lista como ['s', 'e']
    skin: '#e8b48a',      // também: eyes, underwear, outline: false
    // animations: ['idle', 'walk']   padrão: idle, walk, attack, hurt, die
  });
  const folhas = heroi.render([
    'hair_short', 'plate_helmet', 'plate_chest', 'leather_boots', 'sword',
    { item: 'plate_chest', name: 'gold_chest', colors: { metal: '#d9a53a' } },   // a mesma peça em outra cor
  ]);
  folhas.save(ctx, 'personagens/heroi');
  ctx.save('personagens/heroi_vestido', folhas.dress(['hair_short', 'gold_chest', 'sword']));   // prévia já montada
};
~~~

save grava body.png, items/<peça>.back.png e items/<peça>.front.png (só as que têm pixels) e character.json. Uma peça pode ter duas folhas porque parte dela passa por trás do corpo (o braço do outro lado, a capa vista de frente). Os pixels que o corpo esconde já vêm apagados.

### No jogo

character.json tem tudo o que a engine precisa: frame (lado do quadro), pivot (ponto dos pés), directions, animations (row, frames, ms de cada quadro, loop e hit, o quadro em que o golpe acerta), items e **draw, a ordem de desenho das camadas**.

~~~js
// vestido = { helmet: 'plate_helmet', chest: 'gold_chest', weapon: 'sword' }
const linha = anim.row + json.directions.indexOf(direcao);           // linha da folha; a coluna é o quadro
const escondidos = Object.values(vestido).flatMap((n) => json.items[n].hides || []);   // o elmo esconde o cabelo
for (const camada of json.draw) {                                    // 'body', 'cape.back', ..., 'chest.front', ...
  const [slot, lado] = camada.split('.');
  const folha = camada === 'body' ? json.body : !escondidos.includes(slot) && vestido[slot] && json.items[vestido[slot]][lado];
  if (folha) desenhar(folha, coluna * json.frame, linha * json.frame, json.frame, json.frame);
}
~~~

Na prática: um sprite por camada, na ordem de draw, todos no mesmo quadro. Trocar de equipamento é trocar a textura do sprite daquela camada. Use filtro Nearest.

### Peças prontas

| Slot | Peças |
|---|---|
| hair | hair_short, hair_long |
| helmet | leather_hood, plate_helmet, mage_hat |
| chest | leather_tunic, plate_chest, mage_robe |
| gloves | leather_gloves, plate_gloves, mage_gloves |
| legs | trousers, plate_legs |
| boots | leather_boots, plate_boots, mage_shoes |
| cape | cape |
| weapon | sword, axe, staff |
| offhand | shield |

### Criar uma peça

Uma peça é uma lista de formas presas ao corpo:

~~~js
const elmo = {
  name: 'horned_helmet', slot: 'helmet', hides: ['hair'],
  colors: { metal: '#7d7468', chifre: '#e6dcc2' },
  finish: { metal: 'metal' },                                          // cloth (padrão), leather, metal, skin, glow
  parts: [
    { shell: 'head', grow: 0.16, range: [0.05, 1], color: 'metal' },   // casca: copia a cabeça, 16% maior, só a metade de cima
    { on: 'head', shape: 'cone', at: [1.5, 0.8, 0], size: [0.22, 0.6, 0.22], top: 0.1, rotate: [0, 0, -40], mirror: true, color: 'chifre' },
  ],
};
~~~

- **shell** copia a forma de uma parte do corpo; grow engrossa e range corta de baixo (-1) até em cima (1). É o jeito certo para roupa e armadura, porque sempre cobre o corpo.
- **on** prende outra forma (ellipsoid, box, cone ou limb) a uma parte. at e size são em unidades da parte: [1, 1, 1] é a esquerda, o topo e a frente dela. Com units: 'height' são frações da altura do personagem (armas). top é a largura do topo do cone e mirror repete do outro lado.
- **Partes:** head, neck, torso, hips, upperArm, foreArm, hand, thigh, shin, foot. As dos braços e pernas valem para os dois lados; use .L ou .R para um só (hand.R segura a arma, foreArm.L o escudo).
- **over: ['thigh', 'shin', 'foot']** em saias e robes impede que a perna atravesse o pano.
- **weight** acima de 1 preserva detalhes pequenos, como uma fivela.

Todas as peças prontas estão em src/generators/wardrobe.js e servem de modelo. Animação nova também é dado: poses: { acenar: { ms: 120, poses: [{ armL: [150, 20, 20, 0] }, ...] } } (ângulos em graus; veja STANCE e ANIMATIONS em src/generators/character.js).

### Limites

- O estilo é pixel art a partir de formas simples, pensado para personagens de 32 a 96 px. Para arte pintada à mão, use body.png como molde: desenhe por cima dos quadros e o resultado continua alinhado.
- Cada corpo precisa das suas próprias folhas (a mesma peça em average e brute são imagens diferentes). Gere um conjunto por corpo que o jogo usar.
- A ordem das camadas é fixa. Em poucos quadros, peças que se cruzam (a mão na frente da capa, por exemplo) podem ficar na ordem errada por alguns pixels.

## Personagem desenhado que vira sprite animado (forge.figure)

forge.character (acima) desenha o personagem inteiro por código. **forge.figure** parte de um **desenho**: uma folha com quatro vistas do personagem, feita por uma pessoa ou por um gerador de imagens. O forge lê a folha, monta o esqueleto e gera os sprites de todos os movimentos e direções, com o mesmo traço e as mesmas cores do desenho.

O desenho é feito uma vez; **nenhum quadro é desenhado de novo**. Por isso o rosto é a mesma imagem em todos os quadros, a armadura não muda no meio do golpe, e um movimento novo não pede outra imagem. Serve para pintura realista, anime, cabeça grande ou proporção normal.

### Passo a passo

| | O que fazer | Comando |
|---|---|---|
| 1 | Pedir a folha do personagem (frente, lado, costas, lado) | prompt character --character "..." |
| 2 | Pedir o corpo só com a roupa de baixo, usando a folha 1 como referência | prompt body |
| 3 | Pedir cada conjunto de armadura, usando a folha 1 ou 2 como referência | prompt equipment --equipment "..." |
| 4 | Para 8 direções: pedir as vistas em diagonal de cada folha | prompt diagonal |
| 5 | Pedir armas, bainhas, capas e rabos de cavalo, separados | prompt items --items "uma espada; uma capa" |
| 6 | **Conferir cada folha antes de seguir** | check-sheet folha.png |
| 7 | Gerar os sprites | figure heroi.json |

Só os passos 1, 6 e 7 são obrigatórios: com uma folha já há um personagem animado. Os textos do comando prompt têm todas as condições de que o forge precisa; mude só o personagem, o equipamento e o estilo. **--style** aceita três estilos prontos, painted (padrão), anime e pixel, ou o seu próprio texto ("aquarela, contorno fino"). Com **robe, vestido ou saia longa**, acrescente **--robe** aos passos 1 a 3: o pedido passa a pedir a barra na altura do tornozelo, com as duas botas visíveis. O forge não chama nenhum gerador de imagens: ele escreve o pedido e confere o resultado.

~~~bash
node bin/asset-forge-2d.js prompt character --character "espadachim de jaqueta azul, cabelo curto preto" --style pixel
node bin/asset-forge-2d.js check-sheet heroi.png armadura.png
node bin/asset-forge-2d.js check-sheet --kind diagonal heroi_diagonal.png
node bin/asset-forge-2d.js check-sheet --kind items --count 2 itens.png
node bin/asset-forge-2d.js figure heroi.json --out out/heroi
~~~

check-sheet é o que acaba com o vai e volta. Uma folha que não serve é recusada na hora, com o motivo e **a frase para acrescentar ao pedido**:

~~~text
heroi.png: cannot be used
  ERROR The arms touch the body in the front view, so the forge cannot separate them.
    -> Ask for a relaxed A-pose: arms straight, about 15 degrees away from the body, with green visible between the arm and the waist.
~~~

### O arquivo do personagem

~~~json
{
  "height": 256,
  "body": { "image": "corpo.png", "diagonal": "corpo_diagonal.png" },
  "sets": {
    "ferro": { "image": "ferro.png", "diagonal": "ferro_diagonal.png" },
    "couro": "couro.png"
  },
  "items": {
    "espada": { "kind": "weapon", "image": "itens.png", "index": 0, "length": 0.5 },
    "capa": { "kind": "cape", "image": "itens.png", "index": 1 }
  },
  "render": [
    { "name": "heroi", "outfit": { "set": "ferro", "head": "body", "items": ["espada", "capa"] }, "view": "rpg", "directions": 8, "fps": 20 }
  ]
}
~~~

- **height**: altura do personagem em pixels, de 24 a 512. Sem ela, 256 na pintura e 128 no pixel. Use a altura que o personagem tem **na tela do jogo**: ampliar um sprite pequeno é o que deixa o jogo com cara de baixa resolução. O rosto só tem o detalhe que existe na folha: para 256 pixels ou mais, peça folhas com pelo menos 1000 pixels de altura.
- **look**: o acabamento. painted (padrão) é a pintura em alta resolução: todas as cores do desenho, luz suave e borda limpa, com transparência parcial só no contorno. **pixel** é pixel art: poucos tons chapados por material, sombra em um degrau só, contorno escuro e linha entre as partes. Funciona com qualquer folha, mas fica melhor com uma pedida com --style pixel.
- **outfit**: set veste o conjunto inteiro; head, chest, gloves, legs e boots trocam uma peça (ferro nas botas, couro no peito); "body" é sem a peça.
- **sway**: quanto o cabelo solto balança: 1 é o padrão, 0 deixa parado, até 3. O rosto nunca se mexe com ele, e um capacete não balança.
- **items**: kind é weapon (na mão), shield (no braço esquerdo), hip (na cintura: bainha), cape ou hair (rabo de cavalo ou trança, que balança). index é a posição do objeto na folha, da esquerda para a direita, a partir de 0. length é o tamanho em relação à altura do personagem. O escudo é desenhado de frente e em pé; as costas dele saem em tons escuros, ou de outro desenho da folha com "back": 1 (a posição dele). Uma arma com length de 0.8 ou mais é levada como **cajado**: em pé, ao lado do corpo, com a ponta de baixo no chão; no golpe, na estocada e ao aparar, as duas mãos seguram o cabo. O forge afasta o cajado do tronco, das pernas e da roupa sozinho, com a largura de cada robe ou armadura, e a magia do cast sai da ponta dele. Para decidir você mesmo, use "staff": true ou false. A mão segura a arma logo abaixo da guarda; para outro lugar, use "grip" (0 = ponta, 1 = a outra ponta).
- **view**: side (idle e plataforma), rpg (2.5D visto de cima), isometric ou o ângulo da câmera. **directions**: 1, 2, 4, 8 ou uma lista.
- **animations**: idle, walk, run, attack, thrust, cast (conjurar), parry (aparar com a arma), block (defender com o escudo), hurt e die. Padrão: todas; block só entra sozinho quando o personagem veste um escudo. **fps** (4 a 60): mais quadros por segundo deixam o movimento mais macio e as folhas maiores.
- **pack**: true tira o espaço vazio em volta de cada quadro. As folhas ocupam de 2 a 7 vezes menos memória, mas deixam de ter uma grade: o lugar de cada quadro está no JSON, em rects. Os leitores de engines/ entendem os dois jeitos. Em layers já é o padrão.
- **colors**: cor do rastro da arma (blade), do impacto (hit) e da poeira (ground); os nomes estão no comando presets. **style**: { "colors": 64, "line": [24, 20, 28] } — line: null tira o contorno.

Para cada personagem saem <nome>_<movimento>.png, <nome>_<movimento>_fx.png (rastro, impacto e poeira, para desenhar por cima), <nome>.json e **<nome>_preview.png**, um PNG animado com todos os movimentos: abra no navegador para aprovar antes de ir para a engine.

**Tempo e memória.** O dobro da altura são quatro vezes mais pixels. O comando reparte os movimentos entre os núcleos do computador (--threads 1 usa um só; o resultado é o mesmo, byte a byte) e diz no fim quantos MB as folhas ocupam na memória do jogo. Se for demais, nesta ordem: "pack": true, menos fps, menos direções, menos altura.

### No jogo

Cada movimento tem a sua folha e o seu tamanho de quadro. No JSON, cell é o tamanho do quadro, anchor é o ponto do chão entre os pés, e ms é a duração de cada quadro:

~~~js
const a = json.animations.attack, d = json.directions.indexOf('se');
const coluna = quadro % a.columns, linha = d * a.lines + Math.floor(quadro / a.columns);
desenhar(a.file, coluna * a.cell[0], linha * a.cell[1], a.cell[0], a.cell[1], heroi.x - a.anchor[0], heroi.y - a.anchor[1]);
// se a.effects existir, faça a mesma conta com ela e desenhe por cima
~~~

Desenhe sempre pelo anchor: assim o personagem não pula ao trocar de movimento. O **filtro** depende do acabamento: Linear quando o JSON tem smooth: true (pintura), Nearest em pixel art. Os leitores de engines/ escolhem sozinhos.

As folhas têm até 4096 pixels de largura e de altura, para abrir também em celulares; "maxSize" muda esse limite. Quando as direções não cabem em uma folha, a entrada traz também **pages** (os arquivos: o segundo termina em _p2, o terceiro em _p3) e **turns** (quantas direções há em cada um): a direção d está em pages[Math.floor(d / turns)], e na conta acima d vira d % turns. a.effects é uma entrada igual, com a célula e a âncora dela.

Com "pack": true não há cell, columns nem lines. rects tem um item para cada quadro, uma direção depois da outra; null é um quadro vazio:

~~~js
const r = a.rects[d * a.frames + quadro];                     // [página, x, y, largura, altura, esquerda, topo]
if (r) desenhar(a.pages ? a.pages[r[0]] : a.file, r[1], r[2], r[3], r[4], heroi.x + r[5], heroi.y + r[6]);
~~~

attack, thrust, cast, parry e block têm também **event**: o quadro em que o golpe acerta ou a magia sai (frame) e o lugar, em pixels a partir do anchor, em cada direção (points). É ali que o jogo causa o dano e solta o seu efeito:

~~~js
if (quadro === a.event.frame) soltar('orb', heroi.x + a.event.points.se[0], heroi.y + a.event.points.se[1]);
~~~

walk e run têm **move**: quantos pixels por segundo o chão anda em cada direção, [x, y]. Mova o personagem com essa velocidade e **o pé não escorrega**. Para andar mais rápido, acelere a animação na mesma proporção:

~~~js
const [vx, vy] = json.animations.run.move[direcao];
heroi.x += vx * segundos; heroi.y += vy * segundos;
~~~

### Godot e Phaser

A pasta **engines/** tem um leitor pronto para cada uma. Copie o arquivo para o jogo, com os PNGs e o JSON: ele escolhe a folha, o quadro e a âncora, e avisa quando o golpe acerta. Serve para os personagens (figure), para as camadas (layers.json) e para os efeitos (effect).

**Godot 4** (engines/forge_sprite.gd). A posição do nó é o chão entre os pés:

~~~gdscript
var heroi := ForgeSprite.new()
heroi.file = "res://arte/heroi.json"
heroi.position = Vector2(200, 300)
add_child(heroi)
heroi.hit.connect(func(ponto): soltar_efeito(ponto))
heroi.play("attack", "se")
# ao andar ou correr, em _process:
heroi.position += heroi.ground_speed() * delta
~~~

**Phaser 3 e 4** (engines/forge-sprite.phaser.js). Em um jogo de pixel art, use pixelArt: true na configuração; um personagem pintado fica suave mesmo assim:

~~~js
preload() { ForgeSprite.load(this, 'heroi', 'arte/heroi.json'); }
create() {
  const heroi = new ForgeSprite(this, 200, 300, 'heroi');
  heroi.on('hit', (x, y) => soltarEfeito(x, y));
  heroi.play('attack', 'se');
  // ao andar ou correr, em update: const v = heroi.groundSpeed(); heroi.x += v.x * delta / 1000; heroi.y += v.y * delta / 1000;
}
~~~

### Trocar equipamento com o jogo rodando

O personagem começa com a roupa do corpo, encontra uma peça e a veste no meio do passo. Para isso, acrescente "layers" ao arquivo: cada peça de cada conjunto e cada item sai em folhas próprias, com um **ícone** para o drop e para o inventário.

~~~json
"layers": { "sets": ["ferro", "couro"], "items": ["espada", "capa"], "view": "rpg", "directions": 4, "icons": 96 }
~~~

O nome de cada peça é <slot>_<conjunto> ou item_<nome>: chest_ferro, boots_couro, item_espada. No jogo, o leitor de **engines/** faz o resto:

~~~gdscript
heroi.file = "res://arte/layers.json"          # começa com o corpo
heroi.equip("ferro")                            # o conjunto inteiro
var saiu := heroi.equip("chest_couro")          # uma peça; devolve a que saiu, para o inventário
heroi.equip("espada")                           # um item
heroi.unequip("chest")                          # tira: volta a roupa do corpo
drop.texture = heroi.icon("chest_ferro")        # o ícone, no chão ou no inventário
~~~

Em Phaser os nomes são os mesmos. ForgeSprite.load(this, 'heroi', 'arte/layers.json', ['couro']) carrega só o corpo e o que já está vestido; o resto é carregado quando a peça é usada, e a antiga fica até a nova chegar.

**Armadura nova depois que o jogo já existe.** Acrescente o conjunto em "sets" e gere só ele, com a mesma view, directions, animations e fps:

~~~json
"layers": { "name": "inverno", "sets": ["inverno"], "items": [], "body": false, "view": "rpg", "directions": 4 }
~~~

No jogo, heroi.add_pieces("res://arte/inverno.json") junta as peças novas às antigas (em Phaser, heroi.addPieces('inverno')). "layers" também aceita uma lista, para gerar vários arquivos de uma vez.

- **O corpo muda com o que está nas mãos**: de mãos livres, com arma, com escudo ou com cajado, o personagem anda de outro jeito. O forge gera só os movimentos que mudam de verdade, e o leitor troca sozinho. Uma arma muda todos, porque a mão se fecha em volta do cabo, e um cajado muda todos outra vez: se ninguém usa, deixe-o fora do arquivo. A primeira arma, o primeiro escudo ou o primeiro cajado do personagem, ou um robe mais largo do que os conjuntos que já existem quando há cajado, pede todas as camadas de novo.
- **Conjunto sem elmo**: o personagem continua com a própria cabeça e o próprio rosto.
- **Exatidão**: cada peça é desenhada sobre o corpo, não sobre as outras. Perto de onde duas peças se encontram, de 1% a 3% dos pixels podem ter outra cor em relação ao personagem gerado inteiro. Com poucas combinações, prefira um render por combinação.
- **Tempo**: cada peça é desenhada em todos os quadros. Comece com 2 direções e poucos movimentos, e gere tudo quando o visual estiver aprovado.

Em outra engine: animations[movimento] tem frames, ms, loop, move, event e effects. layers[peça] tem slot, piece (o conjunto ou o item), icon e animations[movimento], com file e rects **próprios de cada peça**: as folhas só têm o que a peça mostra (com "pack": false, voltam a ter grade). Escolha uma camada por slot e desenhe na ordem de order[direção], todas a partir do mesmo ponto do chão. Um nome com + no fim (cape+) é a folha over da mesma camada: a parte do item que passa na frente do corpo. Uma arma ou um escudo traz o próprio event e os próprios effects, que valem no lugar dos gerais. Uma arma ou um escudo tem também stance (weapon, staff ou shield): com espada e escudo, use o primeiro movimento que existir entre walk@weapon+shield, walk@weapon, walk@shield e walk.

### Em um script

~~~js
const { spec } = forge.figureFile.load('heroi.json');             // ou monte o objeto com forge.loadPNG
const heroi = forge.figure.create(spec);
const r = heroi.render({ name: 'heroi', outfit: { set: 'ferro' }, animations: ['walk', 'attack'], directions: 4 });
for (const [nome, imagem] of Object.entries(r.files)) ctx.save('herois/' + nome, imagem);
ctx.saveJSON('herois/heroi', r.manifest);
~~~

Movimento novo também é dado: "motions": { "acenar": { "duration": 600, "loop": true, "keys": [[0, {}], [0.5, { "armL": [150, 20, 20, 0] }]] } }. Ângulos em graus; os movimentos prontos estão em src/generators/motions.js. O que dá vida a um golpe:

- **blade**: para onde a arma aponta, [para cima, para a esquerda, giro]: 0 é para a frente, 90 é para cima, 160 é por cima do ombro. A mão se ajusta sozinha, e a lâmina faz um arco só. O pulso nunca vai além do que um pulso de verdade faz: se a lâmina pedir mais, ela para antes, e o comando avisa em que instante. Mova o braço (armR) para o antebraço acompanhar a lâmina.
- **open**: [direita, esquerda], de 0 (punho) a 1 (mão aberta, com os dedos separados). O cast já abre a mão que lança; em um movimento seu, use open com handL: [0, 80, -50] vira a palma para o alvo.
- **shield**: o que armL passa a ser quando esse braço segura um escudo, para o escudo não balançar como uma mão vazia.
- **by**: outras poses para algumas direções, quando a pose boa de lado esconde a arma de costas: { "yaws": [180], "keys": [...] }, ou uma lista disso (0 = s, 45 = se, 90 = e, 180 = n, 270 = w).
- **event**: { "time": 0.5, "at": "weapon", "along": 1 } diz quando o golpe acerta e onde: along é o lugar na arma, 0 = a mão, 1 = a ponta. at também pode ser "shield" ou "hand.L".

**O que o comando confere por você.** Uma pose com um nome errado, com números a menos ou com um valor impossível é recusada, com o nome do movimento. Ele avisa quando o pulso não alcança a lâmina, quando a mão não fecha no cabo e quando a ponta da arma arrasta no chão em um movimento que anda, ou entra no chão em um golpe seu. Nomes de movimentos, conjuntos e itens usam letras, números, "-" e "_", e dois nomes que dariam o mesmo arquivo são recusados.
- **stretch**: o tronco encolhe antes do golpe (0.92), estica nele (1.08) e encolhe de novo quando acerta.
- **root**, **footL** e **footR**: o quadril vai para trás e depois para a frente, e um pé dá o passo. As medidas são de uma perna normal; em um personagem de perna curta, o forge diminui o passo sozinho.
- **Tempo**: prepare devagar, segure um instante lá atrás, solte o golpe em um ou dois quadros e segure onde ele acertou.

### Limites

- Uma folha errada é recusada, mas uma folha aceita ainda precisa do seu olho: o forge confere pose, tamanho e posição, não se o rosto ficou bonito.
- **Robe e saia longa** se movem como tecido, da cintura até a barra. A barra pode ficar entre o joelho e o tornozelo, e as duas botas têm que aparecer embaixo dela: um robe que arrasta no chão é recusado. O tecido é uma peça fechada, sem fenda. Uma saia acima do joelho fica presa às coxas.
- **A mão é montada pelo forge**: palma, quatro dedos e polegar, com o tamanho e as cores da mão desenhada (luva sem dedos mostra a ponta dos dedos). Ela se fecha em volta do cabo de cada arma e vira um punho quando está vazia, em todas as direções. No pixel art pequeno são três dedos, porque quatro virariam uma mancha. Se o cabo for grosso demais, ou se não houver cabo onde a mão fecha, o comando avisa antes de gerar: ajuste com grip no item (0 = ponta, 1 = a outra ponta).
- O **escudo** fica sempre no braço esquerdo e a arma na mão direita. Nas camadas, ele fica inteiro na frente ou atrás do corpo, conforme a direção.
- O cabelo solto balança um pouco nas pontas. Um rabo de cavalo ou uma trança, que balança muito, peça como item hair. Cabelo da mesma cor da roupa não dá para separar.
- Sem a folha em diagonal, as direções se, sw, ne e nw usam o rosto do perfil ou da frente, com menos qualidade.
- As folhas de um personagem têm que ter a mesma pose e o mesmo corpo: por isso os passos 2 a 4 usam a primeira folha como referência.

## Efeitos de habilidade (forge.effects)

Efeitos animados em dois acabamentos. O padrão é pixel art, no mesmo traço do acabamento pixel: áreas chapadas, poucos tons, borda limpa e nenhum pixel meio transparente. Com **--smooth** (smooth: true em um script) saem em alta resolução, com luz suave que deixa o cenário aparecer: use com personagens pintados e com size maior, como 192 ou 256.

| Efeito | O que é | Opções próprias |
|---|---|---|
| impact | batida com faíscas | angle, spread, sparks, tilt, ring |
| wave | onda de corte que voa | angle |
| spin | giro da lâmina em volta do personagem | pitch, turns, part: all, back ou front |
| orb | bola de energia que voa (repete) | angle |
| explosion | bola de fogo que vira fumaça | puffs, sparks |
| flame | chama (repete) | width |
| ice | cristais que saem do chão e quebram | spikes |
| lightning | raio que cai | forks |
| circle | círculo mágico no chão (repete) | pitch, open: 0 a 1, para abrir aos poucos |
| heal | luz que sobe em volta do personagem (repete) | pitch, rays, sparks |
| shockwave | onda no chão | pitch |
| dust | poeira | way, puffs |

Todos aceitam size, frames, ms, seed e **colors**: steel, ember, gold, arcane, poison, blood, dust, snow, fire, blast, ice, storm, holy, shadow, nature, water, rose ou a sua lista, do tom mais fraco para o mais forte. Trocar a cor faz outra habilidade: explosion com shadow é uma explosão sombria.

~~~bash
node bin/asset-forge-2d.js effect all --out out/efeitos
node bin/asset-forge-2d.js effect orb --size 96 --colors ice --angle 180 --out out/efeitos
node bin/asset-forge-2d.js effect explosion --size 256 --smooth --out out/efeitos
~~~

Cada efeito sai como <nome>.png, <nome>.json e <nome>_preview.png (PNG animado). No JSON, cell, columns, lines, frames e ms são como nos personagens, loop diz se o efeito repete e **anchor** é o ponto que vai no lugar do efeito: o chão em ice, lightning, heal, flame e dust, e o centro nos outros. Para um efeito em volta do personagem, desenhe circle antes dele; spin tem as metades back (antes do personagem) e front (depois).

~~~js
const { image, info } = forge.effects.sheet('ice', { size: 128, colors: 'ice', spikes: 9 });
ctx.save('efeitos/gelo', image);
ctx.saveJSON('efeitos/gelo', info);
~~~

## Laboratório de parâmetros (lab/index.html)

Abra lab/index.html no navegador (não precisa de servidor nem build). Controles:

- **Preset:** madeira, madeira escura, pedra de masmorra, tijolo, pedras de rua, grama, terra, papel claro, papel escuro, painel 9-slice, botão.
- **Cores** da rampa (do escuro ao claro), **seed**, **intensidade da rampa**, **densidade do ruído**, **quantidade de tábuas/linhas**, veios, riscos, chanfro.
- **Recorte do papel** (0 = chapado, 1 = bem rasgado) e **estilo do recorte** (misturado, rasgado, fibroso, entalhes).
- **Resolução** e **modo** pixel art vs detalhado, número de cores e dithering no pixel art.
- Visualização **2x2** para conferir emenda e visualização em **tamanho real**.
- **Exportar PNG** (o asset em tamanho real) e **Exportar preset JSON** com os parâmetros exatos. O JSON pode ser usado direto:

~~~js
const preset = require('./wood.preset.json');
const img = forge.fromPreset(preset);   // tiles, papel, painel e botão
~~~

Fluxo sugerido: você ajusta no laboratório, exporta o JSON e entrega ao agente para produzir os assets finais.

### Personagem (lab/character.html)

A segunda página veste o personagem ao vivo: escolha corpo, câmera, direções, animação, uma peça por slot e as cores de cada uma. Exporta o **PNG** já vestido e a **receita JSON**, que gera o mesmo personagem no Node:

~~~js
const receita = require('./personagem.json');
forge.character.create(receita).render(receita.items).save(ctx, 'personagens/heroi');
~~~

## Demo RPG

projects/rpg_demo/ contém SPEC.md (direção de arte), generate_ui_kit.js, generate_potion_icons.js, generate_wood_tile.js, generate_particles.js, generate_sprites.js, generate_characters.js, showcase.js e build_all.js. npm run demo gera tudo em out/, incluindo out/showcase.png.

## Usar com Claude Code e Codex

A skill está em SKILL.md e copiada para:

- .claude/skills/asset-forge-2d/SKILL.md (Claude Code)
- .agents/skills/asset-forge-2d/SKILL.md e .codex/skills/asset-forge-2d/SKILL.md (Codex)

Para usar em outro projeto, copie a pasta asset-forge-2d/ para o projeto e copie a skill para a pasta de skills correspondente.

## Estrutura

~~~
asset-forge-2d/
  bin/asset-forge-2d.js        CLI (build, sheet, presets, prompt, check-sheet, figure, lab)
  src/core.js                  PRNG com seed, cores, rampas, paletas (UMD: Node + navegador)
  src/canvas.js                Canvas de pixels, primitivas, outline, sombra, 9-slice, dithering (UMD)
  src/noise.js                 Ruídos tileable, madeira, pedra, chão, papel, remapeamento de rampa (UMD)
  src/png.js                   Encoder/decoder PNG RGBA e PNG animado (zlib nativo do Node)
  src/font.js                  Fonte bitmap 5x7 (UMD)
  src/preset.js                forge.fromPreset: JSON do laboratório -> imagem (UMD)
  src/sheet.js                 Folha de contato
  src/solids.js                Formas 3D simples desenhadas por raios, base dos personagens (UMD)
  src/generators/              sprite.js, icons.js, particles.js; ui.js, tileable.js, character.js e wardrobe.js (UMD)
                               figure.js, sheetread.js, turnaround.js, hand.js, motions.js, figureprompts.js: personagem desenhado
                               effects.js, skills.js: efeitos de golpe e de habilidade
  src/figurefile.js            Personagem desenhado descrito em JSON (comando figure)
  src/figurework.js            Um dos núcleos do comando figure
  engines/                     Leitores para Godot 4 e Phaser
  src/index.js                 API pública
  lab/index.html               Laboratório de parâmetros (texturas e UI)
  lab/character.html           Laboratório de personagem e equipamento
  projects/rpg_demo/           Demo
  test/                        Testes (node --test)
  test-helpers/                Folha de personagem desenhada por código, usada nos testes
  out/                         PNGs gerados
~~~

## Testes

npm test verifica: determinismo por seed, texturas tileable sem emenda (e detecção de emenda quebrada), dimensões/tipo de cor RGBA/canal alpha do PNG, modo pixel vs suavizado, outline e simetria, cantos do 9-slice, execução da CLI, reprodutibilidade byte a byte e igualdade pixel a pixel entre o laboratório e o Node. Nos personagens: a armadura cobre os quatro corpos em todos os quadros, a pilha de folhas corresponde à profundidade real das peças e os arquivos exportados bastam para montar o personagem. No personagem desenhado: folhas boas são aceitas e as ruins recusadas com a frase de correção, a figura na pose da folha é o desenho, trocar uma peça muda só o lugar dela, os movimentos não dão saltos, os pés no chão não deslizam, o rosto é igual em todos os quadros, as camadas juntas formam o personagem inteiro, o acabamento pixel tem tons chapados, o pintado tem borda suave e é sólido por dentro, folhas em grade, em páginas e recortadas têm os mesmos quadros, um núcleo ou vários dão os mesmos arquivos, o robe mantém o comprimento e cobre as pernas em todos os movimentos, o escudo acompanha o braço e o ponto do golpe cai na mão, na lâmina ou no escudo. Nos efeitos: só as cores pedidas, nenhum pixel meio transparente sem smooth, repetição sem salto e fim vazio.

## Licença

MIT. Veja [LICENSE](LICENSE).
