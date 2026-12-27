# Alternativas open-source: ferramentas parecidas com o Music Forge, o Asset Forge 3D e o Asset Forge 2D

Levantamento de 27/12/2026: projetos **open-source** parecidos com o **Music Forge**, o **Asset Forge 3D** e o **Asset Forge 2D**, que sirvam tanto no **Claude Code** quanto no **Codex**.

Fontes: busca no X (API de busca completa, consultas em inglês, português, japonês, coreano e chinês), busca de repositórios no GitHub e leitura dos READMEs. Estrelas, licença, linguagem e data do último push vêm da API do GitHub/Codeberg em 27/12/2026. **Todos os links desta página foram checados e responderam HTTP 200.**

> O fio comum destas ferramentas: **o agente escreve código/dados e uma ferramenta determinística renderiza**, em vez de um gerador de IA produzir o arquivo final.

---

## 0. Resumo: melhores escolhas verificadas

| Categoria | 1ª escolha | Alternativas fortes |
|---|---|---|
| **Música / trilha procedural** | **music-skill** (owoevan-dev): partitura em JSON, instrumentos sampleados via SoundFont/SFZ, loops de jogo, plugin oficial para Claude Code **e** Codex | **chirp** (uilianks): DSL em JS, síntese, chiptune em loop, espectrograma para o agente "ver" o som; **Strudel** + live-coding-music-mcp; ZzFXM; vaxicy/procedural-music |
| **Malha 3D + textura procedural** | **Greenware** (instruktlabs, Python, sucessor do Kiln) + **Forgeron MCP** (pintura procedural na malha: ruído, rampas, bordas iluminadas, sombras de contato) | **kiln** (uilianks, low-poly/voxel, AO assado, materiais PBR do loom); **Kiln** (instruktlabs, JS); **blender-asset-forge** (Python + Blender headless, desgaste/ferrugem/sujeira assados); Blockbench MCP |
| **Sprites / UI / ícones / partículas 2D** | **pxl** + **vex** (uilianks): pixel art e arte vetorial como código, com skill | **pixelfx** (244 efeitos pixel art em código + skill); **spritefx** (VFX pixel art a partir de JSON); **SpriteKiln** (sprites animados a partir de modelos 3D procedurais em YAML, setup para Claude e Codex); **Pixel Art Studio** (Gamezxz) |
| **Tudo-em-um** | **Família uilianks**: chirp (áudio) + kiln (3D) + loom (texturas/PBR) + pxl (pixel art) + vex (vetor), todos MIT, TypeScript/Node, mesma arquitetura e mesmo formato de skill | **Dullahan Artisan** (Rust, um binário: 3D PBR, texturas procedurais, terreno, SFX e música por DSLs de texto; só 5★) |

**Como usar qualquer skill nos dois agentes:** o formato `SKILL.md` (Agent Skills) é lido pelos dois.
- Claude Code: `~/.claude/skills/<nome>/` ou `.claude/skills/<nome>/` no projeto ([docs](https://code.claude.com/docs/en/skills)).
- Codex: `$HOME/.agents/skills/` ou `.agents/skills/` no projeto/repositório ([docs](https://developers.openai.com/codex/skills)).
- `npx skills add <dono>/<repo>` instala escolhendo o agente de destino.
- Quando o projeto traz plugin próprio, os comandos de cada agente estão na ficha.

---

## 1. Música / trilha procedural por código

### 1.1 music-skill — owoevan-dev ⭐ escolha principal
- **URL:** https://github.com/owoevan-dev/music-skill
- **O que faz:** Agent Skill com um sistema completo de produção musical. O agente **escreve cada nota** (sem modelo gerador de áudio), confere a partitura (`review`), "toca" com pequenas variações humanas, renderiza, mixa e masteriza. Sai WAV/MP3/FLAC, MIDI, stems e o arquivo de projeto.
- **Formato:** o projeto é um **JSON** (`song.json`, schema `music-production/v1`, com `sections`, `tracks`, `mix`, `harmony`...). Conferi um exemplo do repositório: cada faixa tem `engine` (ex.: `"soundfont"`) e lista de notas com `on`, `duration`, `pitch`.
- **Sons:** 32 bancos de instrumentos sampleados (CC0 ou livres para qualquer uso) tocados pelo **FluidSynth** a partir de SoundFonts, sintetizadores e baterias embutidos, Surge XT (3.008 presets), e ainda VST3 e SFZ próprios.
- **Jogos:** projeto pode ser loop; o render dobra a cauda do reverb para o início e grava os pontos de loop em WAV/Ogg nos formatos que Godot e RPG Maker leem; dá para separar em camadas para música adaptativa.
- **Proximidade com o Music Forge:** **muito alta**. É a mesma ideia: música = arquivo editável, instrumentos = gravações/samples, trocar uma nota ou instrumento = mudar o arquivo e renderizar de novo. O próprio README diz que quem julga o som é a pessoa, porque o agente não ouve.
- **Licença / runtime:** MIT · Python 3.10+ · FluidSynth + FFmpeg · ~4 GB de download dos bancos · sem GPU.
- **Claude Code:** `/plugin marketplace add owoevan-dev/music-skill` e `/plugin install music-skill@music-skill`.
- **Codex:** `codex plugin marketplace add owoevan-dev/music-skill` e `codex plugin add music-skill@music-skill`. Outros agentes: `npx skills add owoevan-dev/music-skill`.
- **No X:** muito divulgado em japonês, chinês, coreano e inglês. Ex.: [@DidoofficialM, 520 curtidas](https://x.com/i/status/2132539862020665388), [@Codestudiopjbk (Codex)](https://x.com/i/status/2133104598382780895), [@aladagberk](https://x.com/i/status/2132728279110967744), [@shaojiu1212](https://x.com/i/status/2127417920640655693), [@JoLenCollective](https://x.com/i/status/2126886600424436202).
- **Estrelas / atividade:** ★521 · último push 26/12/2026.

### 1.2 chirp — uilianks
- **URL:** https://github.com/uilianks/chirp
- **O que faz:** "efeitos sonoros e música de jogo como código". Um arquivo `.cx.js` com tons, ruído, envelopes e padrões gera WAV/OGG, **músicas chiptune que repetem sem emenda** e bancos de audio-sprites com JSON para Howler.js/Phaser. Player ao vivo reconstrói ao salvar.
- **Para agentes:** como o agente não ouve, cada build gera **prévia de forma de onda + espectrograma**, e `chirp info` mostra níveis, clipping e altura ao longo do tempo.
- **Proximidade:** alta na parte "código → áudio → loop", mas é **síntese pura** ("No samples, no recordings"), diferente do Music Forge, que manipula gravações de instrumentos.
- **Licença / runtime:** MIT · TypeScript/Node.
- **Claude Code:** `git clone https://github.com/uilianks/chirp && cd chirp && npm install && ln -s "$PWD" ~/.claude/skills/chirp-game-audio`.
- **Codex:** clonar e ligar/copiar a pasta para `~/.agents/skills/chirp-game-audio` (tem `SKILL.md` na raiz), ou citar o `SKILL.md` no `AGENTS.md`.
- **No X:** aparece na lista de áudio para jogos com Godot/Claude Code/Codex de [@vizca75](https://x.com/i/status/2130382176906785043).
- **Estrelas / atividade:** ★48 · último push 07/11/2026.

### 1.3 Outras opções de música

| Projeto | URL | O que é | Licença / runtime | Claude Code + Codex | ★ / push |
|---|---|---|---|---|---|
| Strudel | https://codeberg.org/uzu/strudel | Live coding de padrões (porte do TidalCycles em JS), samples e síntese. O espelho no GitHub está arquivado ("MOVED TO CODEBERG"). Bom como motor, mas não traz skill própria nem render offline pronto. | AGPL-3.0 · JavaScript | Via MCP abaixo ou como biblioteca | 1.330 no Codeberg · atualizado 26/12/2026 |
| live-coding-music-mcp | https://github.com/williamzujkowski/live-coding-music-mcp | MCP não oficial que controla o strudel.cc (compor, tocar, analisar). Foco em tocar ao vivo no navegador, não em exportar trilha. | AGPL-3.0 · TypeScript | MCP funciona nos dois | ★263 · 23/12/2026 |
| procedural-music — vaxicy | https://github.com/vaxicy/procedural-music | Agent Skill de BGM procedural em Python puro (síntese aditiva), loops sem emenda, teste de emenda. Instalador cobre Claude Code e Codex. | MIT · Python | `python install.py` liga em `~/.claude/skills` e `~/.codex/skills` | ★0 · 15/10/2026 |
| bytecode-soundtrack | https://github.com/Bytecode-Studio/bytecode-soundtrack | Skill que compõe loops de jogo com teoria musical; música como objeto de dados (uma linha de texto por compasso); sintetizador JS de ~350 linhas. README em português. | MIT · JavaScript | Formato Agent Skills; README cita Claude Code, Cursor e Kiro. No Codex, copiar para `.agents/skills/` | ★0 · 08/12/2026 |
| ZzFXM | https://github.com/keithclark/ZzFXM | Gerador de música minúsculo para JS, formato de tracker em arrays. | MIT · JavaScript | Biblioteca; o agente escreve os arrays | ★477 · 25/12/2023 |
| ZzFX | https://github.com/KilledByAPixel/ZzFX | Efeitos sonoros minúsculos em JS (não é música). | MIT · JavaScript | Biblioteca | ★862 · 18/12/2026 |
| Alda | https://github.com/alda-lang/alda | Linguagem de música em texto, exporta MIDI. | EPL-2.0 · Go | CLI | ★5.975 · 23/10/2026 |
| Sonic Pi | https://github.com/sonic-pi-net/sonic-pi | Live coding musical com samples e synths (app). | licença própria (NOASSERTION) · C++/Ruby | App; controle por CLI de terceiros | ★12.357 · 26/12/2026 |
| Tone.js | https://github.com/Tonejs/Tone.js | Framework Web Audio para música interativa no navegador. | MIT · TypeScript | Biblioteca | ★15.184 · 27/12/2026 |
| sfx-skill — owoevan-dev | https://github.com/owoevan-dev/sfx-skill | Mesmo autor do music-skill, para **efeitos sonoros**: camadas editáveis de síntese + gravações CC0, variantes, export para engines. | MIT · Python | Agent Skill | ★118 · 26/12/2026 |

---

## 2. Malha 3D + textura procedural por código

### 2.1 Greenware — instruktlabs ⭐ escolha principal (Python)
- **URL:** https://github.com/instruktlabs/greenware · galeria: https://greenware.dev
- **O que faz:** "construa assets 3D de jogo em Python". Um programa Python (`.gw.py`) gera o modelo, uma **folha de vistas** e um relatório; exporta GLB com materiais, juntas, colisão e pontos de encaixe. Paramétrico: mudar `arches = 6` para `3` refaz o modelo inteiro. Tem modo "clay" para conferir a forma antes de pintar, UV automático (xatlas), comparação entre revisões e orçamento de triângulos.
- **Proximidade com o Asset Forge 3D:** **alta** no lado da modelagem procedural em Python para agentes, com revisão por imagens renderizadas. A pintura procedural de sujeira/sombra de contato não aparece como destaque no README; materiais e "paint" aparecem como parâmetros.
- **Licença / runtime:** núcleo Apache-2.0 + add-on Blender GPL-3.0+ · Python 3.11+ · `pip install greenware` · Windows, macOS, Linux.
- **Claude Code e Codex:** o wheel traz CLI, **servidor MCP e agent skills**. `greenware init --path workshop --skills` para CLI + skills; `greenware init --path workshop --harness codex` configura o MCP para o Codex; a doc de workspaces cita o setup do Claude Code.
- **Estrelas / atividade:** ★38 · último push 26/12/2026. É novo.

### 2.2 Kiln — instruktlabs (JS, antecessor do Greenware)
- **URL:** https://github.com/instruktlabs/kiln · site: https://kilnstudio.tools/
- **O que faz:** o agente escreve **JavaScript** com helpers de geometria e material; o Kiln roda, devolve vistas renderizadas e checagens estruturais, e exporta GLB. MCP local, CLI e SDK. O README avisa que o Greenware é o sucessor, mas o Kiln continua recebendo atualizações.
- **Proximidade:** alta (asset = código editável, revisão por render).
- **Licença / runtime:** MIT · JavaScript · Node 22 ou 24.
- **Claude Code e Codex:** `npm install @instruktlabs/kiln` e `npx --offline --no -- kiln-init ../my-assets --harness codex` (ou `--harness claude`). Cria instruções, skills e MCP locais; há plugins locais para Claude Code e Codex.
- **No X:** [@cutetoxicguy](https://x.com/i/status/2126934185956782405), [@makersWIS](https://x.com/i/status/2131108781748634079).
- **Estrelas / atividade:** ★381 · 21/12/2026.

### 2.3 Forgeron MCP — jsellam ⭐ melhor para a parte de pintura
- **URL:** https://github.com/jsellam/forgeron-mcp
- **O que faz:** MCP local para assets **low-poly**. O agente modela, **pinta** e exporta GLB; prévia ao vivo no navegador; vistas de quatro ângulos.
- **Caixa de textura (do README):** cores por face, **gradientes**, **grão e ruído**, rampas orgânicas (pedra, terra, musgo, madeira), padrões (tijolo, telha, tábua), materiais prontos, **"acabamento pintado à mão": bordas iluminadas, vincos sombreados, sombras de contato, pequenas variações de cor**, decalques e **UV automático**.
- **Proximidade:** **muito alta na textura**. É o que mais se parece com o "ruído de textura procedural" e a "sombra de contato" do Asset Forge 3D.
- **Licença / runtime:** MIT · Rust · binário único, sem GPU.
- **Claude Code:** `claude mcp add forgeron-mcp -- forgeron-mcp mcp --project "$PWD"`.
- **Codex:** o README documenta o Claude Code; como é servidor MCP stdio, registra-se no Codex com `codex mcp add forgeron-mcp -- forgeron-mcp mcp --project "$PWD"` (MCP padrão; não testei).
- **Estrelas / atividade:** ★11 · 23/12/2026.

### 2.4 kiln — uilianks (low-poly e voxel) + loom (texturas PBR)
- **URLs:** https://github.com/uilianks/kiln · https://github.com/uilianks/loom
- **kiln:** arquivo `.kx.js` com primitivas, camadas de voxel, luzes e dispersão; malhas flat-shaded ou suaves com **ambient occlusion assado**; exporta **GLB**; prévias legíveis pelo agente; passagem para o Blender (turntable, vídeos). Partes viram nós com pivô e animações glTF.
- **loom:** arquivo `.tx.js` com campos (ruído, células, tijolos, tábuas, escamas) e desgaste; gera albedo, normal, altura 16 bits, roughness, metallic, AO, ORM e emissivo, **sem emenda por construção**, com checagem de emenda e folha de prévia. O kiln aplica materiais do loom com UV projetado por caixa e embute tudo no GLB.
- **Proximidade:** alta. Juntos cobrem malha procedural + textura procedural, com AO.
- **Licença / runtime:** MIT · TypeScript/Node.
- **Claude Code:** `git clone https://github.com/uilianks/kiln ~/.claude/skills/kiln-3d-assets`; loom por link simbólico em `~/.claude/skills/loom-textures`.
- **Codex:** ligar/copiar para `~/.agents/skills/` ou apontar o `AGENTS.md` para o `SKILL.md` da raiz.
- **Estrelas / atividade:** kiln ★106 · loom ★46 · novembro/2026.

### 2.5 blender-asset-forge — ahmetcakr
- **URL:** https://github.com/ahmetcakr/blender-asset-forge
- **O que faz:** receitas em **Python** viram GLB com **Blender headless**; prévia com seis vistas numa PNG; inspeção e checagem de orçamento; base humana com rig (21 ossos). **`part.wear(...)` assa arranhões, metal escovado, ferrugem, sujeira, bordas gastas e veios de madeira** nas texturas dentro do GLB (Cycles).
- **Proximidade:** alta para textura procedural de desgaste sobre a malha; depende do Blender instalado.
- **Licença / runtime:** MIT · Python + Blender.
- **Claude Code:** `forge skill` copia para `.claude/skills/blender-asset-forge/`.
- **Codex:** `forge skill <pasta>` e apontar o `AGENTS.md` para o `SKILL.md` copiado (instrução do próprio README).
- **Estrelas / atividade:** ★2 · 23/12/2026.

### 2.6 Outras opções 3D

| Projeto | URL | O que é | Licença / runtime | Claude Code + Codex | ★ / push |
|---|---|---|---|---|---|
| Blockbench MCP plugin | https://github.com/jasonjgardner/blockbench-mcp-plugin | MCP para o Blockbench; tem servidor **headless** que edita, valida e renderiza `.bbmodel` sem abrir o Blockbench. Segue o caminho de dirigir o Blockbench por MCP (o Asset Forge 3D modela direto em Python), mas é útil para abrir/ajustar os `.bbmodel`. | GPL-3.0 · TypeScript | `claude mcp add ...`; README traz seção Codex via `codex plugin marketplace add jasonjgardner/blockbench-mcp-project --ref codex` | ★697 · 26/12/2026 |
| Blockbench LowPoly | https://github.com/vpnkkpo-lgtm/opencode-blockbench-lowpoly | "asset forge" low-poly procedural em Python puro, sem MCP: gera `.bbmodel`, `.glb`, atlas de textura, rig e prévias. Empacotado como plugin do OpenCode. | MIT · Python | CLI Python chamável pelos dois | ★1 · 01/12/2026 |
| img2threejs | https://github.com/img2threejs/img2threejs | Skill: reconstrói o objeto de uma imagem como modelo **Three.js procedural em código**, com etapas de qualidade. Hyper3D/Tripo opcionais. | Apache-2.0 · Python/TS | Skill para Claude Code e Codex (citado assim no X) | ★23.876 · 27/12/2026 |
| blender-skills — EL4CTEO | https://github.com/EL4CTEO/blender-skills | Skills + ferramentas headless de Blender 5.2/5.3: modelagem, UV, PBR, bake, rig, export, QA. | MIT · Python | `/plugin marketplace add EL4CTEO/blender-skills`; `codex plugin marketplace add EL4CTEO/blender-skills` + `codex plugin add blender-agent-skills@blender-agent-skills` | ★7.809 · 26/12/2026 |
| blender-skills — arjun988 | https://github.com/arjun988/blender-skills | ~95 skills de Blender para agentes, com Blender MCP. | MIT | Instalador com `--agent claude` / `--agent codex` | ★9.882 · 27/12/2026 |
| mcp-for-blender | https://github.com/ahujasid/mcp-for-blender | MCP que controla o Blender (o "Blender MCP" citado nos vídeos). | GPL-3.0 · Python | MCP nos dois | ★41.834 · 21/12/2026 |
| procgen-kit | https://github.com/wrong-nebula/procgen-kit | Modelador procedural de kits 3D em Python (`kitlib`) com checagens de malha e diagnóstico visual para qualquer LLM. | MIT · Python | CLI | ★30 · 23/11/2026 |
| Procedura | https://github.com/SpatiaOS/Procedura | Texto/imagem → programa paramétrico 3D editável, via MCP. | MIT · TypeScript | MCP para Codex ou Claude Code | ★514 · 20/10/2026 |
| Tideforge | https://github.com/satoshiutano-svg/tideforge | Construtor 3D procedural em TypeScript sem dependências; receitas → GLB texturizado, prévias em CPU. | MIT | CLI | ★1 · 26/12/2026 |
| kiln — tonis2 | https://github.com/tonis2/kiln | Modelador headless em CPU + **bake procedural de PBR** (albedo, ORM, normal) + MCP, scripts `.kiln`. | AGPL-3.0 · C3 | MCP/CLI | ★6 · 27/12/2026 |
| Asset Forge Factory — ReactorcoreGames | https://github.com/ReactorcoreGames/Asset-Forge-Workspace | Workspace Claude Code que monta assets com os blocos do **Kenney Asset Forge** (app pago/fechado da Kenney). Reimplementa leitura/escrita de `.model`, exporta GLB e renderiza prévias. **Não é procedural por pintura**; é montagem de blocos. Só Windows. | MIT (o código) · Python | Skill em `.claude/skills/asset-forge/`; no Codex, apontar o AGENTS.md | ★11 · 07/11/2026 |
| AssetForge — HErkanuzun | https://github.com/HErkanuzun/AssetForge | Estúdio de produção com IA para Windows (Electron). Orquestra geradores (Meshy, ComfyUI, ElevenLabs) e tem estúdios internos (Pixel Studio, Texture Lab de PBR sem emenda, VFX Lab). MCP para dirigir pelo Claude Code. **Mais "estúdio com geradores" do que framework procedural.** | AGPL-3.0 · TypeScript | MCP | ★13 · 22/12/2026 |

---

## 3. Sprites / UI / ícones / partículas 2D por código

### 3.1 pxl — uilianks (e o original claude-pxl) ⭐ pixel art
- **URLs:** https://github.com/uilianks/pxl · original: https://github.com/crsolver/claude-pxl
- **O que faz:** "pixel art como código". Arquivo `.px.js` → PNG, sprite sheets com JSON, GIFs animados e viewer ao vivo que reproduz a pintura passo a passo. O fork do uilianks acrescenta rampas com hue shift (`shades`), contorno seletivo (`selout`), **`pxl lint`** (pixels órfãos, serrilhado, pillow shading, cores demais) e modo de anotação com "send to Claude".
- **Proximidade com o Asset Forge 2D:** alta para sprites em pixel art; é JS como o Forge 2D.
- **Licença / runtime:** MIT · TypeScript/Node ≥ 22.18, sem dependências.
- **Claude Code:** `git clone https://github.com/uilianks/pxl.git ~/.claude/skills/pxl-pixel-art`.
- **Codex:** o README diz: "Other agents (Codex, Cursor, …): point them at SKILL.md". Copiar para `.agents/skills/` também serve.
- **Estrelas / atividade:** pxl ★120 (10/11/2026) · claude-pxl ★794 (15/10/2026).

### 3.2 vex — uilianks ⭐ UI, ícones, ilustração vetorial
- **URL:** https://github.com/uilianks/vex
- **O que faz:** "arte vetorial 2D de jogo como código". `.vx.js` com formas, partes e variantes → SVG + PNG, tiras de animação e atlas com JSON estilo TexturePacker/Aseprite; gradientes, brilho, granulado, modos de mesclagem, animação procedural.
- **Proximidade:** alta para UI, ícones e ilustrações (o Forge 2D faz "ilustrações, UI, ícones").
- **Licença / runtime:** MIT · TypeScript/Node.
- **Claude Code:** link em `~/.claude/skills/vex-vector-art`. **Codex:** `.agents/skills/` ou AGENTS.md → `SKILL.md`.
- **Estrelas / atividade:** ★79 · 07/11/2026.

### 3.3 pixelfx — patch-gg ⭐ partículas / efeitos
- **URL:** https://github.com/patch-gg/pixelfx
- **O que faz:** **244 efeitos e animações pixel art, cada um um pequeno código**: fogo, explosões, magia, clima, UI, coletas etc. Exporta sprite sheets para qualquer engine. Traz skill que ensina a criar efeitos novos (rascunhar, renderizar, olhar, refinar).
- **Proximidade:** alta para partículas/VFX 2D.
- **Licença / runtime:** MIT · JavaScript.
- **Claude Code:** `/plugin marketplace add patch-gg/pixelfx` + `/plugin install pixelfx@pixelfx`, ou copiar `skills/pixelfx` para `~/.claude/skills/`.
- **Codex:** copiar `skills/pixelfx` para `.agents/skills/pixelfx`.
- **No X:** [@meng_shengyu](https://x.com/i/status/2130575174218952821), [@McCoyyux](https://x.com/i/status/2136494076274852103).
- **Estrelas / atividade:** ★14.299 · 13/11/2026.

### 3.4 Outras opções 2D

| Projeto | URL | O que é | Licença / runtime | Claude Code + Codex | ★ / push |
|---|---|---|---|---|---|
| spritefx | https://github.com/HoangLong256/spritefx | VFX pixel art **a partir de um JSON**: explosões, cortes, fumaça, fogo, água, magia; paleta travada, 22 checagens de acabamento, strip + JSON com tempos e eventos. | MIT · Python 3.11+ | `git clone ... ~/.claude/skills/spritefx`; Codex via `.agents/skills/` | ★43 · 03/11/2026 |
| SpriteKiln | https://github.com/LucasJRamos/spritekiln | Sprites pixel art animados a partir de **modelos 3D procedurais descritos em YAML** (esqueleto, formas, materiais, animações), 8 direções ou perfil; normal map e emissivo. README em português. | MIT · Python (numpy, Pillow) | `init --ai claude,codex` escreve as instruções de cada assistente; MCP que devolve imagens | ★239 · 12/11/2026 |
| Pixel Art Studio — Gamezxz | https://github.com/Gamezxz/pixel-art-studio | Skill: o agente desenha pixel a pixel com Python/Pillow, olha o render, critica e repete. Sem gerador de imagem. | MIT · Python | `cp -r pixel-art-studio ~/.claude/skills/`; Codex via `.agents/skills/` | ★155 · 11/07/2026 |
| pixelcore | https://github.com/xikhar/pixelcore | Skill de pixel art iluminada e em camadas (cenas, loops, UI, personagens) sobre um motor WebGL2 próprio. Mais "cena/ilustração" do que sprites de jogo. | MIT · JavaScript | `npx skills add xikhar/pixelcore` | ★3.774 · 27/12/2026 |
| Codixel | https://github.com/mankidev/codixel | Skill de pixel art: referência → código → ossos → animação. | MIT · JavaScript | `git clone ... ~/.claude/skills/codixel` | ★575 · 02/11/2026 |
| loom | https://github.com/uilianks/loom | Texturas **sem emenda** e materiais PBR como código (ver 2.4). Serve também para tiles 2D. | MIT · TypeScript | skill | ★46 · 07/11/2026 |

---

## 4. Tudo-em-um

### 4.1 Família uilianks ⭐
Cinco repositórios MIT em TypeScript/Node, mesma arquitetura (arquivos de arte em sandbox, builds com cache, erros com localização, viewer ao vivo, modo de anotação "send to Claude") e `SKILL.md` em cada um:

| Ferramenta | Cobre | Mais próximo no forge-suite |
|---|---|---|
| [chirp](https://github.com/uilianks/chirp) | SFX e música chiptune como código | Music Forge (mas síntese, sem samples) |
| [kiln](https://github.com/uilianks/kiln) | 3D low-poly/voxel → GLB, AO assado | Asset Forge 3D (modelagem) |
| [loom](https://github.com/uilianks/loom) | Texturas sem emenda e PBR como código | Asset Forge 3D (textura) / laboratório de texturas do 2D |
| [pxl](https://github.com/uilianks/pxl) | Pixel art, sprite sheets | Asset Forge 2D |
| [vex](https://github.com/uilianks/vex) | Vetor: ilustração, UI, ícones | Asset Forge 2D |

Limitação: a família documenta a instalação como skill do Claude Code; para o Codex basta colocar as mesmas pastas em `.agents/skills/` ou citar os `SKILL.md` no `AGENTS.md`. Último push em novembro/2026.

### 4.2 Dullahan Artisan — jayzone80
- **URL:** https://github.com/jayzone80/DullahanArtisan
- **O que faz:** binário Rust (~2,8 MB) "compilador de assets para LLMs": DSLs de texto para modelos 3D PBR, rigs e animações (`.mdl`), texturas procedurais sem emenda (`.ptex`), terrenos, **SFX e música** (`.sfx`, `.kit`), SVG. O demo do README diz que 100% dos modelos, texturas, trilha de piano e efeitos foram compilados pelo `artisan`.
- **Licença:** Apache-2.0 · Rust. ★5 · 13/12/2026. Pouco adotado; vale olhar como referência de design.

### 4.3 Combinação recomendada
- Música com samples: **music-skill**.
- 3D + pintura: **Greenware** (ou kiln do uilianks) para modelar + **Forgeron MCP** ou **loom** para textura/pintura procedural.
- 2D: **pxl** + **vex** + **pixelfx**.
- Essas ferramentas também servem de referência de API e de fluxo de revisão para quem quiser estender o forge-suite.

---

## 5. O que foi visto no X
- 19 buscas no arquivo completo do X. Muitos resultados eram listas genéricas de "20 repositórios para Claude Code/Codex"; delas saíram pistas como pixelfx, sprite-gen, img2threejs, chirp e Kiln.
- **music-skill** é o projeto mais comentado que bate com o Music Forge (posts em japonês, chinês, coreano, turco e inglês).
- **Kiln** (instruktlabs) aparece como "procedural 3D creation toolkit" para agentes, com o asset ficando como código editável.
- Em português, as buscas não trouxeram ferramenta aberta equivalente.
- Posts longos foram lidos pelo texto completo (`note_tweet`).

## 6. Limites
- Não instalei nem rodei nenhuma das ferramentas; a descrição vem dos READMEs, da árvore de arquivos e de um exemplo (`song.json` do music-skill).
- Onde o README só documenta o Claude Code, a instalação no Codex segue a convenção oficial de skills do Codex (`.agents/skills/`) ou o `AGENTS.md`; isso não foi testado aqui.
- Estrelas mudam rápido; valem para 27/12/2026.
