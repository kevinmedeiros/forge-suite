# forge-suite — instruções para o Codex (e outros agentes)

Repositório com três frameworks procedurais para assets e trilha de jogos. Leia o `README.md` da pasta de cada framework antes de usar.

## Skills

As 3 skills estão em `.agents/skills/` (e também em `.codex/skills/`) e são carregadas ao abrir esta pasta:

- `music-forge`: trilhas e loops de música para jogos com **instrumentos reais** (`real:*`, SoundFont via FluidSynth). JSON em `music-forge/songs/`.
- `asset-forge-3d`: assets 3D procedurais em Python (`.glb`, textura procedural, AO de contato, folha de 4 vistas).
- `asset-forge-2d`: sprites, UI, ícones, partículas, texturas tileable, efeitos animados e personagens com equipamento, feitos por código ou animados a partir de um desenho, em JavaScript (PNG).

Guias extras do 3D: `.claude/skills/asset-forge-3d/skills/*.md`.

## Regras

1. **Música:** use sempre instrumentos reais `real:*`. `synth:*` só se o usuário pedir som retrô/chiptune/sintetizado. O agente não ouve: renderize, entregue o arquivo e peça feedback de escuta.
2. **3D:** modele por código Python, nunca monte peça por peça via Blender MCP. Não projete imagem 2D de frente na malha. Sempre valide e revise o `*_turnaround.png`.
3. **2D:** gere PNGs no Asset Forge 2D e importe na engine; não desenhe a UI proceduralmente dentro da engine.
4. **Famílias de assets:** aprove um asset base antes de criar variações copiando e alterando o script base.
5. Não use geradores de IA (imagem/áudio/3D) a menos que o usuário peça.
6. Direção de arte do projeto fica em `SPEC.md` / `.md` versionado; leia antes de criar assets.
7. **Editar uma skill:** altere só a fonte, `<framework>/SKILL.md` e `<framework>/skills/`, e rode `python scripts/sync_skills.py` na raiz. As pastas `.claude/skills`, `.agents/skills` e `.codex/skills` são geradas; não edite nelas.

## Comandos

```bash
# music-forge (rodar dentro de music-forge/)
python -m music_forge setup-soundfont --check
python -m music_forge instruments
python -m music_forge validate songs/<nome>.json
python -m music_forge render songs/<nome>.json -o out/<nome>.wav --ogg

# asset-forge-3d (rodar dentro de asset-forge-3d/)
python -m asset_forge_3d build projects/<kit>/generate_<asset>.py --out-dir out --tex-size 512
python -m asset_forge_3d validate out/<asset>.glb

# asset-forge-2d (rodar dentro de asset-forge-2d/)
node bin/asset-forge-2d.js build projects/<familia>/generate_<asset>.js --out out
node bin/asset-forge-2d.js sheet out --out out/sheet.png
node bin/asset-forge-2d.js check-sheet personagem.png      # a folha desenhada serve?
node bin/asset-forge-2d.js figure personagem.json --out out   # sprites animados do personagem desenhado
node bin/asset-forge-2d.js effect ice orb --out out           # efeitos de habilidade animados
```

No Windows use `python`; no macOS/Linux pode ser `python3`.

## Testes

- raiz (scripts do repositório): `python -m pytest -q tests`
- `music-forge`: `python -m pytest -q`
- `asset-forge-3d`: `python -m pytest -q`
- `asset-forge-2d`: `npm test`

## Setup

Veja "Quick start" no `README.md`. O SoundFont (`music-forge/soundfonts/*.sf2`) não está no Git; rode `python -m music_forge setup-soundfont`.
