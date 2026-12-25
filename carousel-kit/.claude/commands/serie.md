---
description: Produit une série de carousels de motivation (production de masse)
argument-hint: <nombre> [thème ou angle commun]
---
Produis une série de carousels de motivation : $ARGUMENTS

1. Lis CLAUDE.md et tous les fichiers de docs/ (en particulier controle-qualite.md).
2. Liste les sujets déjà traités dans `content/` pour ne pas les répéter.
3. Propose la liste des sujets (titre et angle en une ligne chacun), choisis-les variés
   (accroches, structures et décors d'image différents), puis écris tous les `content/<slug>.json`.
4. Relis l'ensemble mot par mot : orthographe, grammaire, typographie, chiffres sourcés, longueurs,
   aucune répétition d'accroche ni d'image. Lance `python3 scripts/check_content.py --all` et traite chaque avertissement.
5. Lance `bash scripts/produce.sh --all` (les images déjà générées ne sont pas refaites). Aucun avertissement ne doit rester.
6. Pour CHAQUE carousel : ouvre chaque slide et la planche.png, et applique la checklist complète de docs/controle-qualite.md.
   La qualité ne baisse pas avec le volume. Corrige puis relance jusqu'au zéro défaut.
7. Fais un récapitulatif : un tableau avec le slug, le sujet, le nombre de slides, le thème et les avertissements éventuels.
