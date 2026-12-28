#!/usr/bin/env bash
# Instala as 3 skills do forge-suite (music-forge, asset-forge-3d, asset-forge-2d)
# no Claude Code (~/.claude/skills) e no Codex (~/.agents/skills e ~/.codex/skills).
# Cada copia instalada diz onde esta pasta fica: se ela mudar de lugar, rode este script de novo.
# Uso: bash scripts/install-skills.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="$ROOT/.claude/skills"
SKILLS=(music-forge asset-forge-3d asset-forge-2d)
for t in "$HOME/.claude/skills" "$HOME/.agents/skills" "$HOME/.codex/skills"; do
  mkdir -p "$t"
  for s in "${SKILLS[@]}"; do
    rm -rf "$t/$s"
    cp -R "$SOURCE/$s" "$t/$s"
    {
      printf '\n## Local do framework neste computador\n\n'
      printf 'Pasta do framework: `%s`. Os comandos desta skill partem dessa pasta; ' "$ROOT/$s"
      printf 'para os arquivos do jogo, use caminhos absolutos. '
      printf 'Se existir `%s`, ative esse ambiente Python antes.\n' "$ROOT/.venv"
    } >> "$t/$s/SKILL.md"
    echo "OK  $t/$s"
  done
done
echo
echo "Skills instaladas. Reinicie/abra o Claude Code ou o Codex para carregar."
echo "Os frameworks ficam em: $ROOT"
