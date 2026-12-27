#!/usr/bin/env bash
# Instala as 3 skills do forge-suite (music-forge, asset-forge-3d, asset-forge-2d)
# no Claude Code (~/.claude/skills) e no Codex (~/.agents/skills e ~/.codex/skills).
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
    echo "OK  $t/$s"
  done
done
echo
echo "Skills instaladas. Reinicie/abra o Claude Code ou o Codex para carregar."
echo "Os frameworks ficam em: $ROOT"
