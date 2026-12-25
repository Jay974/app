#!/usr/bin/env bash
# Chaîne complète : images manquantes puis rendu.
# Usage : bash scripts/produce.sh content/a.json content/b.json   |   bash scripts/produce.sh --all
#         ajouter --theme=jaune pour forcer un thème
set -euo pipefail
cd "$(dirname "$0")/.."
THEME_ARG=""; FILES=()
for a in "$@"; do case "$a" in --theme=*) THEME_ARG="$a";; *) FILES+=("$a");; esac; done
[ ${#FILES[@]} -eq 0 ] && { echo "Usage : bash scripts/produce.sh content/xxx.json [...] | --all [--theme=rouge]"; exit 1; }
python3 scripts/generate_images.py "${FILES[@]}"
node scripts/render.js "${FILES[@]}" $THEME_ARG
