---
description: Produit une série de carousels de motivation (production de masse)
argument-hint: <nombre> [thème ou angle commun]
---
Produis une série de carousels de motivation : $ARGUMENTS

1. Lis CLAUDE.md et les 3 fichiers de docs/.
2. Liste les sujets déjà traités dans `content/` pour ne pas les répéter.
3. Propose la liste des sujets (titre et angle en une ligne chacun), choisis-les variés
   (accroches, structures et décors d'image différents), puis écris tous les `content/<slug>.json`.
4. Relis l'ensemble : chiffres sourcés, longueurs respectées, aucune répétition d'accroche ni d'image.
5. Lance `bash scripts/produce.sh --all` (les images déjà générées ne sont pas refaites).
6. Contrôle visuellement au moins la slide 1 de chaque carousel. Corrige puis relance si besoin.
7. Fais un récapitulatif : un tableau avec le slug, le sujet, le nombre de slides, le thème et les avertissements éventuels.
