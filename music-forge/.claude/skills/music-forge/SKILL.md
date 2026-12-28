---
name: music-forge
description: Compor e ajustar trilhas e loops de música para jogos com INSTRUMENTOS REAIS (SoundFont via FluidSynth, aliases real:*) editando arquivos JSON do Music Forge e renderizando WAV/OGG de forma determinística. Use quando pedirem música, trilha sonora, soundtrack, loop, tema de fase, batalha, vila, taverna, menu ou ambiente para um jogo.
---

# Music Forge

A música é um arquivo JSON. O renderizador transforma o JSON em áudio. Não existe geração de áudio por IA neste fluxo.

Pasta do framework: `music-forge/` (todos os comandos abaixo rodam dentro dela).

## Regras

1. **Use sempre instrumentos reais `real:*`** (SoundFont de gravações reais via FluidSynth): `real:piano`, `real:strings`, `real:cello`, `real:violin`, `real:harp`, `real:flute`, `real:oboe`, `real:french_horn`, `real:nylon_guitar`, `real:acoustic_guitar`, `real:acoustic_bass`, `real:electric_bass`, `real:choir`, `real:timpani`, `real:drums`...
2. Use `synth:*` (incluindo chiptune `synth:chip_*`) **somente se a pessoa pedir explicitamente** som retrô, chiptune ou sintetizado. Samples sintetizados em `samples/` também não são o padrão.
3. Nunca usar gerador de música/áudio por IA.
4. Para mudar a música, editar parâmetros do JSON: `instrument`, `volume`, `pan`, `bpm`, `velocity`, `filter`, `reverb`, `humanize`, notas, patterns e acordes.
5. Trocar instrumento = trocar só o campo `instrument` (ex. `"real:violin"` → `"real:flute"`).
6. O agente não ouve o resultado. Renderizar, entregar o arquivo e pedir para a pessoa ouvir. Ajustar só o que ela descrever. Não afirmar que a música "soa bem".
7. Loops de jogo usam `"loop": true` e terminam em compasso inteiro (`bars`).
8. Depois de cada mudança: `validate`, depois `render`.

## Preparação (uma vez por máquina)

```bash
python3 -m music_forge setup-soundfont --check   # status
python3 -m music_forge setup-soundfont           # baixa MuseScore_General.sf2 (MIT) para soundfonts/ se não houver nenhum
python3 -m music_forge setup-soundfont --force   # baixa mesmo que o sistema já tenha outro (comum no Linux)
```

Se o FluidSynth não estiver instalado:
- Windows: baixar o `.zip` `win10-x64-cpp11` de https://github.com/FluidSynth/fluidsynth/releases e extrair em `%LOCALAPPDATA%` (ou `choco install fluidsynth`); se ficar em outra pasta, definir `MUSIC_FORGE_FLUIDSYNTH` com o caminho do `fluidsynth.exe`. No PowerShell, use `python` no lugar de `python3` se preciso.
- macOS: `brew install fluid-synth`
- Linux: `sudo apt-get install --no-install-recommends fluidsynth`

## Fluxo

1. Entender o pedido: clima, uso (menu, vila, exploração, batalha), estilo, loop ou não.
2. Ver instrumentos: `python3 -m music_forge instruments`
3. Criar ou editar `songs/<nome>.json`. Bons pontos de partida: `songs/dungeon_orchestral.json` (orquestral sombrio) e `songs/tavern_acoustic.json` (acústico, 3/4).
4. Validar: `python3 -m music_forge validate songs/<nome>.json`. Corrigir todo `ERROR`; olhar avisos de clipping, de emenda e de notas sem som (`notes make no sound`: a nota está fora do alcance do instrumento; trocar a oitava, a nota ou o instrumento).
5. Renderizar: `python3 -m music_forge render songs/<nome>.json -o out/<nome>.wav --ogg`
6. Informar caminho, duração e o que mudou, e pedir feedback de escuta.
7. Aplicar o feedback mexendo em poucos parâmetros por vez e repetir 4–6.

## Ajustes comuns

| Feedback | O que mudar |
|---|---|
| "muito alto / baixo" | `master_volume`, `normalize` ou `volume` da trilha |
| "abafado" / "estridente" | `filter` lowpass (subir/baixar `cutoff`) |
| "rápido / lento" | `bpm` |
| "seco" | aumentar `reverb.amount` / `reverb.decay` |
| "muito cheio / poluído" | tirar notas, aumentar pausas `-`, `mute` numa trilha |
| "mecânico" | `humanize` entre 0.5 e 1; variar `velocity` nas notas |
| "parece sintetizador" | conferir se todas as trilhas usam `real:*` |
| "troca o instrumento" | só o campo `instrument` |
| "o loop dá um corte" | conferir `"loop": true` e o campo seam do `validate` |

## Esquema JSON resumido

```json
{
  "title": "nome",
  "bpm": 72,
  "time_signature": [4, 4],
  "bars": 8,
  "loop": true,
  "master_volume": 0.9,
  "normalize": 0.85,
  "reverb": { "amount": 0.3, "decay": 2.6 },
  "seed": 1,
  "tracks": [
    { "name": "cello", "instrument": "real:cello", "volume": 0.8, "pan": 0.2,
      "notes": [{ "pitch": "D3", "bar": 1, "beat": 0, "duration": 3, "velocity": 0.8 }, ["F3", 3, 1]],
      "humanize": { "timing_ms": 12, "velocity": 0.07 } },
    { "name": "strings", "instrument": "real:strings", "volume": 0.6, "chords": ["Dm", "Bb", "Gm", "A"] },
    { "name": "violao", "instrument": "real:nylon_guitar", "volume": 0.7, "step": 0.5,
      "pattern": ["G2", "D3", "G3", "B3", "G3", "D3"] },
    { "name": "perc", "instrument": "real:drums", "volume": 0.4,
      "pattern": ["tambourine", "-", "shaker:0.5", "-"] }
  ]
}
```

- Tempos em beats (semínimas). `step` padrão = 0.5. `bar` começa em 1.
- Notas: `C3`, `Eb4`, `F#2`. Pausa: `"-"`. Velocidade no passo: `"C3:0.6"`.
- Bateria real: `kick`, `snare`, `rim`, `hihat_closed`, `hihat_open`, `ride`, `crash`, `tom_low`, `tom_mid`, `tom_high`, `tambourine`, `shaker`...
- Acordes: `Dm`, `Bb`, `A7`, `Gmaj7`, `F#m7`, `Gsus4`, `Bdim`, `C/E`.
- Referência completa: `README.md`.

## Instalação da skill

Copiar esta pasta como `music-forge/` para:
- Claude Code: `.claude/skills/music-forge/SKILL.md`
- Codex: `.agents/skills/music-forge/SKILL.md` ou `.codex/skills/music-forge/SKILL.md`
