---
description: Crée et rend un carousel Instagram de motivation sur un sujet donné
argument-hint: <sujet> [thème]
---
Crée un carousel Instagram de motivation sur le sujet : $ARGUMENTS

1. Lis CLAUDE.md, docs/charte-editoriale.md, docs/format-contenu.md et docs/prompts-images.md.
2. Écris `content/<slug>.json` (5 à 7 slides) en respectant strictement la charte : longueurs, mise en valeur,
   sources réelles pour tout chiffre. Si un thème est précisé dans les arguments, mets-le dans `theme`.
3. Lance `bash scripts/produce.sh content/<slug>.json`.
4. Ouvre les slides 1, celle du milieu et la dernière pour les contrôler. Corrige les textes trop longs
   ou les images ratées (supprime l'image et relance).
5. Termine en donnant le chemin du dossier de sortie et la légende.
