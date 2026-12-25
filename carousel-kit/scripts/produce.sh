#!/usr/bin/env bash
# Chaîne complète : contrôle du contenu → images manquantes → rendu + contrôles visuels + planche.
# Usage : bash scripts/produce.sh content/a.json content/b.json   |   bash scripts/produce.sh --all
#         ajouter --theme=jaune pour forcer un thème
set -euo pipefail
cd "$(dirname "$0")/.."
THEME_ARG=""; FILES=()
for a in "$@"; do case "$a" in --theme=*) THEME_ARG="$a";; *) FILES+=("$a");; esac; done
[ ${#FILES[@]} -eq 0 ] && { echo "Usage : bash scripts/produce.sh content/xxx.json [...] | --all [--theme=rouge]"; exit 1; }
set +e; python3 scripts/check_content.py "${FILES[@]}"; rc=$?; set -e
if [ $rc -eq 1 ]; then echo "✗ Erreurs bloquantes dans le contenu : corriger avant de générer."; exit 1; fi
if [ $rc -eq 2 ]; then echo "! Avertissements de contenu : à examiner (la production continue)."; fi
python3 scripts/generate_images.py "${FILES[@]}"
node scripts/render.js "${FILES[@]}" $THEME_ARG
