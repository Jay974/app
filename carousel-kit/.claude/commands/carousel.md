---
description: Crée et rend un carousel Instagram de motivation sur un sujet donné
argument-hint: <sujet> [thème]
---
Crée un carousel Instagram de motivation sur le sujet : $ARGUMENTS

1. Lis CLAUDE.md, docs/controle-qualite.md, docs/charte-editoriale.md, docs/format-contenu.md et docs/prompts-images.md.
2. Écris `content/<slug>.json` (5 à 7 slides) en respectant strictement la charte : longueurs, mise en valeur,
   sources réelles pour tout chiffre. Si un thème est précisé dans les arguments, mets-le dans `theme`.
3. Relis-toi mot par mot (orthographe, grammaire, typographie, faits), puis lance
   `python3 scripts/check_content.py content/<slug>.json` et traite chaque avertissement.
4. Lance `bash scripts/produce.sh content/<slug>.json` : aucun avertissement ne doit rester.
5. Ouvre CHAQUE slide en taille réelle, puis planche.png, et applique toute la checklist de docs/controle-qualite.md.
   Corrige, régénère les images ratées et relance jusqu'au zéro défaut.
6. Termine en donnant le chemin du dossier de sortie, la légende, et ce que tu as vérifié ou corrigé.
