# Music Forge

Renderizador determinístico de música para jogos. Cada música é um arquivo **JSON** (andamento, compassos, trilhas, instrumentos, notas) e o Music Forge transforma esse JSON em **WAV/OGG**, com loop sem clique.

**Padrão: instrumentos reais.** As trilhas `real:*` (piano, cordas, cello, harpa, flauta, violão de nylon, tímpanos, bateria...) são tocadas pelo **FluidSynth** com um SoundFont General MIDI feito de **gravações reais multi-sampleadas**: **MuseScore_General.sf2** (licença MIT). Os presets `synth:*` continuam disponíveis, mas só como opção para quando alguém pedir som retrô/chiptune.

A música é código/dados, não áudio gerado por IA. O agente (Claude Code ou Codex) edita o JSON; quem ouve e julga é uma pessoa.

## Instalação

O passo a passo completo para Windows, macOS e Linux está no [README principal](../README.md#quick-start). Em resumo, dentro de um ambiente virtual (o Homebrew e o Debian/Ubuntu recentes bloqueiam o `pip` no Python do sistema):

```bash
python3 -m venv .venv
source .venv/bin/activate      # Windows: .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m pip install soundfile # opcional: exportação OGG (ou use o ffmpeg)
python -m music_forge setup-soundfont
```

`setup-soundfont` (ou `python3 scripts/setup_soundfonts.py`) confere se o FluidSynth existe, procura um SoundFont e, se não achar, baixa o `MuseScore_General.sf2` (~216 MB, MIT) para `soundfonts/` e verifica o SHA-256 (se não bater, o arquivo é descartado e o comando falha). Funciona no Windows, macOS e Linux. Use `--check` para só ver o status e `--force` para baixar o MuseScore_General mesmo que já exista outro SoundFont, o que é comum no Linux: o pacote do FluidSynth traz um próprio, com som diferente do das demos.

Instalar o FluidSynth:

| Sistema | Comando |
|---|---|
| Windows | Baixe o `.zip` `win10-x64-cpp11` das [versões oficiais](https://github.com/FluidSynth/fluidsynth/releases) e extraia em `%LOCALAPPDATA%`, onde o Music Forge o encontra (ou `choco install fluidsynth`). Se ficar em outra pasta, defina `MUSIC_FORGE_FLUIDSYNTH=C:\caminho\fluidsynth.exe` |
| macOS | `brew install fluid-synth` |
| Linux (Debian/Ubuntu) | `sudo apt-get install --no-install-recommends fluidsynth` |

Onde o SoundFont é procurado, nesta ordem: campo `"soundfont"` da música, variável `MUSIC_FORGE_SOUNDFONT`, `soundfonts/` do projeto, `/usr/share/sounds/sf2`, `/usr/share/sounds/sf3`, `~/.music-forge/soundfonts/`. Entre vários, a preferência é MuseScore_General, depois GeneralUser GS, depois FluidR3_GM.

Licença do SoundFont: MuseScore_General.sf2 é MIT (baseado no FluidR3, também MIT, com partes em domínio público/CC0). Pode ser usado em jogos comerciais mantendo os avisos de copyright.

## Uso rápido

```bash
python3 -m music_forge instruments                                          # real:*, nomes de bateria, synths, samples
python3 -m music_forge validate songs/dungeon_orchestral.json               # schema, SoundFont, notas sem som, clipping, loop, emenda
python3 -m music_forge render songs/dungeon_orchestral.json -o out/dungeon_orchestral.wav --ogg
python3 -m music_forge render songs/tavern_acoustic.json -o out/tavern_acoustic.wav --ogg
python3 -m pytest -q
```

## Formato da música (JSON)

```json
{
  "title": "dungeon_theme",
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
      "notes": [["D3", 0, 3], ["F3", 3, 1]], "humanize": { "timing_ms": 12, "velocity": 0.07 } },
    { "name": "strings", "instrument": "real:strings", "volume": 0.6, "chords": ["Dm", "Bb", "Gm", "A"] },
    { "name": "harp", "instrument": "real:harp", "volume": 0.5, "pan": -0.35,
      "pattern": ["D3", "A3", "D4", "F4", "A4", "F4", "D4", "A3"] },
    { "name": "perc", "instrument": "real:drums", "volume": 0.4,
      "pattern": ["tambourine", "-", "shaker:0.5", "-"] }
  ]
}
```

### Campos da música

| Campo | Padrão | Descrição |
|---|---|---|
| `bpm` | 120 | Andamento (semínimas por minuto) |
| `time_signature` | [4, 4] | [numerador, denominador], ex. [3, 4] |
| `bars` | obrigatório | Número de compassos; define a duração exata do loop |
| `loop` | true | `true`: duração exata, com a cauda (release/sustain + reverb) somada de volta no início. `false`: mantém a cauda |
| `master_volume` | 0.9 | Ganho final |
| `normalize` | — | `true` = pico 0.89, ou o pico desejado (ex. 0.85) |
| `reverb` | 0 | Número 0..1 ou `{"amount", "decay", "damping", "predelay"}` |
| `soundfont` | auto | SoundFont usado pelas trilhas `real:*` |
| `seed` | 0 | Semente global (humanize, reverb) |
| `sample_rate` | 44100 | 22050, 32000, 44100 ou 48000 |

Tempos em **semínimas (beats)**. `bar` começa em 1; `beat` dentro do compasso começa em 0.

### Campos da trilha

| Campo | Descrição |
|---|---|
| `instrument` | `"real:<nome>"` (recomendado), `"soundfont:/caminho.sf2"` (+ `program`, `bank`, `drum`), `"samples/<nome>.wav"`, ou `"synth:<preset>"` (retrô) |
| `pattern` | Sequenciador de passos: nota (`"C3"`, `"Eb4"`, `"F#2"`), acorde (`"Cm"`), pausa `"-"`, lista simultânea (`["C3","G3"]`), `"C3:0.6"` para velocidade. Em `real:drums`: nomes de batida (`"kick"`, `"snare"`, `"hihat_closed"`...) |
| `step` | Beats por passo (padrão 0.5) |
| `chords` | `["Dm", "Bb", "Gm", "A"]` distribuídos pela música (ou `bars_per_chord`), ou objetos `{"chord": ..., "start": ..., "duration": ...}` |
| `notes` | `{"pitch": "C4", "start": 0, "duration": 1.5, "velocity": 0.8}`, `{"pitch": "E5", "bar": 2, "beat": 1.5, ...}` ou compacto `["C4", start, duration, velocity?]` |
| `volume`, `pan` | volume 0..2; pan -1 (esquerda) a 1 (direita). Em `real:*` o pan vira CC10 no FluidSynth |
| `velocity` | Velocidade padrão 0..1 (vira MIDI velocity 1..127) |
| `humanize` | Número 0..1, `true` ou `{"timing_ms", "velocity", "seed"}` |
| `filter` | `{"type": "lowpass"\|"highpass", "cutoff": Hz}` |
| `envelope` | ADSR (synths e samples) |
| `transpose`, `gate`, `spread`, `reverb_send`, `mute` | extras |

### Instrumentos reais (`real:*`)

piano, grand_piano, bright_piano, electric_piano, harpsichord, celesta, music_box, marimba, xylophone, tubular_bells, organ, church_organ, accordion, harmonica, nylon_guitar, acoustic_guitar, jazz_guitar, electric_guitar, acoustic_bass, electric_bass, fretless_bass, violin, viola, cello, contrabass, tremolo_strings, pizzicato_strings, harp, timpani, strings, strings_slow, choir, voice_oohs, trumpet, trombone, tuba, french_horn, brass, oboe, english_horn, bassoon, clarinet, piccolo, flute, recorder, pan_flute, sitar, banjo, koto, kalimba, fiddle, dulcimer, drums, orchestra_drums... (`python3 -m music_forge instruments` lista tudo). `gm:<n>` ou `real:<n>` escolhe o programa GM pelo número.

Bateria (`real:drums`, canal 10; `real:orchestra_drums` = kit orquestral): kick, snare, rim, clap, hihat_closed, hihat_pedal, hihat_open, tom_low, tom_floor, tom_mid, tom_high, crash, ride, ride_bell, tambourine, cowbell, bongo_high, bongo_low, conga, shaker, maracas, cabasa, triangle, woodblock... Um `"x"` solto toca o bumbo.

Synths opcionais (retrô/chiptune, só quando pedido): `synth:pad`, `pluck`, `bass`, `lead`, `bell`, `strings`, `chip_square`, `chip_triangle`, `kick`, `snare`, `hihat`, `tom`, `clap`.
Samples sintetizados CC0: `samples/piano.wav`, `harp`, `strings_pizz`, `organ`, `choir`, `flute`, `guitar`, `kick`, `snare`, `hihat`, `crash`.

## Loop sem clique

Com `loop: true`, cada trilha (inclusive as do FluidSynth) é renderizada além do fim da música, com até 8 s de cauda. Essa cauda, com releases, sustains e reverb, é somada de volta no início. O arquivo final tem exatamente `bars × beats_por_compasso × 60 / bpm × sample_rate` amostras.

## Demos

| Música | Instrumentos | Duração |
|---|---|---|
| `songs/dungeon_orchestral.json` | reais: cello, strings, choir, harp, flute, french_horn, timpani, contrabass; Ré menor, 72 BPM | 26.667 s |
| `songs/tavern_acoustic.json` | reais: nylon_guitar, flute, harp, strings, acoustic_bass, tambourine/shaker; Sol maior, 3/4, 108 BPM | 26.667 s |
| `songs/crowns_of_twilight.json` | reais: harp, flute, english_horn, french_horn, violin, strings, cello, contrabass, choir, timpani, tubular_bells, orchestra_drums; fantasia melancólica em Ré menor, 70 BPM | 109.714 s |
| `songs/dungeon_loop.json`, `songs/battle_theme.json` | versões antigas com samples sintetizados e chiptune (referência) | 25.263 s / 12.800 s |

## Estrutura

```
music-forge/
  music_forge/        # cli, renderer, soundfont (real:* + FluidSynth), synth, samples, theory
  soundfonts/         # MuseScore_General.sf2 (MIT) + licença
  samples/            # samples CC0 sintetizados
  songs/
  out/
  scripts/setup_soundfonts.py, scripts/build_samples.py
  tests/
  README.md  SKILL.md
```
