# Carousel Kit : production de carousels Instagram de motivation

Ce projet produit en série des carousels Instagram (PNG 1080×1350, format portrait 4:5)
pour un compte de **motivation / discipline / développement personnel**, en français.

Chaîne : **contenu JSON** → **images IA (Gemini)** → **mise en page HTML** → **PNG (Playwright)** + légende.

## Exigence de qualité (priorité absolue)
Le but est un travail **parfait et bien exécuté** : zéro faute, zéro défaut visuel.
**Toujours se relire** avant de livrer, et appliquer **`docs/controle-qualite.md` en entier** à chaque carousel :
orthographe, grammaire, typographie française, exactitude des faits, rien hors cadre ni coupé,
image sans anomalie, lisibilité sur téléphone. Chercher activement ce qui peut être amélioré
(accroche, rythme, concision, image) au lieu de se contenter de « ça passe ».
Ne jamais déclarer un carousel terminé sans avoir **regardé chaque slide** et la planche-contact.

## Avant toute production
0. Lis `docs/controle-qualite.md` (checklist obligatoire).
1. Lis `docs/charte-editoriale.md` (ton, structure, règles de fond) : elle s'applique à chaque carousel.
2. Lis `docs/format-contenu.md` (schéma JSON et balisage).
3. Lis `docs/prompts-images.md` pour écrire les `image_prompt`.
4. Regarde `content/exemple-discipline-2027.json` et `assets/exemples/` : c'est la référence de qualité.

## Commandes
```bash
npm install                                    # une fois (Playwright ; puis `npx playwright install chromium` si besoin)
pip install pyspellchecker                     # une fois : correcteur d'orthographe du contrôle de contenu
python3 scripts/check_content.py --all         # contrôle du contenu seul (orthographe, typo, longueurs, sources)
bash scripts/produce.sh content/<slug>.json    # contrôle contenu + images manquantes + rendu + contrôles visuels
bash scripts/produce.sh --all                  # tout le dossier content/
node scripts/render.js content/<slug>.json --theme=bleu    # re-rendu seul, autre thème (jaune, rouge, bleu)
python3 scripts/generate_images.py content/<slug>.json --force   # régénérer les images
```
Sortie : `output/<slug>/img/sN.png` (images de fond) et `output/<slug>/<theme>/slide-NN.png` + `planche.png` + `legende.txt`.

Clé Gemini : variable `GEMINI_API_KEY` (ne jamais l'écrire dans un fichier versionné).

## Flux de travail attendu pour un nouveau carousel
1. Choisir un sujet (voir la banque d'idées dans la charte), vérifier qu'il n'existe pas déjà dans `content/`.
2. Écrire `content/<slug>.json` en respectant la charte (5 à 7 slides).
3. **Se relire** (étape 1 de la checklist) puis lancer `python3 scripts/check_content.py content/<slug>.json`.
   Traiter **tous** les avertissements.
4. Lancer `bash scripts/produce.sh content/<slug>.json`. Aucun avertissement de rendu ne doit rester.
5. **Contrôle visuel obligatoire de CHAQUE slide** en taille réelle, puis de `planche.png` (étape 3 de la checklist).
   Si une image est ratée, régénérer seulement celle-là (supprimer `output/<slug>/img/sN.png`, relancer).
6. Si `render.js` signale un texte trop long ou hors cadre, raccourcir le texte : ne jamais réduire la police à la main.
7. Contrôle final (étape 4), puis livraison avec un récapitulatif honnête de ce qui a été vérifié et corrigé.

## Production en série
- Pour N carousels : écrire d'abord les N fichiers JSON, les relire tous (diversité des sujets, des accroches
  et des images), puis lancer `bash scripts/produce.sh --all`.
- Varier les sujets, les structures de slide 1 et les décors d'image d'un carousel à l'autre.
- Le code de sortie 2 de `check_content.py` ou de `render.js` signale des avertissements : les traiter avant de livrer.
- La qualité ne baisse pas avec le volume : chaque carousel de la série passe la checklist complète.

## Règles strictes
- Toute statistique ou étude citée doit être **réelle et vérifiable**, avec la source dans le champ `sources`.
  En cas de doute, reformuler sans chiffre. Ne jamais inventer d'étude ni de citation attribuée.
- Pas de promesses de santé, de revenus ou de résultats garantis.
- Pas de personnes réelles identifiables dans les images, pas de logos ni de marques.
- Ne pas modifier `scripts/render.js` pour un seul carousel : le gabarit doit rester commun.
  Les variations passent par `themes/*.json` et `brand.json`.
