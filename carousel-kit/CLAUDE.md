# Carousel Kit : production de carousels Instagram de motivation

Ce projet produit en série des carousels Instagram (PNG 1080×1350, format portrait 4:5)
pour un compte de **motivation / discipline / développement personnel**, en français.

Chaîne : **contenu JSON** → **images IA (Gemini)** → **mise en page HTML** → **PNG (Playwright)** + légende.

## Avant toute production
1. Lis `docs/charte-editoriale.md` (ton, structure, règles de fond) : elle s'applique à chaque carousel.
2. Lis `docs/format-contenu.md` (schéma JSON et balisage).
3. Lis `docs/prompts-images.md` pour écrire les `image_prompt`.
4. Regarde `content/exemple-discipline-2027.json` et `assets/exemples/` : c'est la référence de qualité.

## Commandes
```bash
npm install                                    # une fois (Playwright ; puis `npx playwright install chromium` si besoin)
bash scripts/produce.sh content/<slug>.json    # images manquantes + rendu
bash scripts/produce.sh --all                  # tout le dossier content/
node scripts/render.js content/<slug>.json --theme=bleu    # re-rendu seul, autre thème (jaune, rouge, bleu)
python3 scripts/generate_images.py content/<slug>.json --force   # régénérer les images
```
Sortie : `output/<slug>/img/sN.png` (images de fond) et `output/<slug>/<theme>/slide-NN.png` + `legende.txt`.

Clé Gemini : variable `GEMINI_API_KEY` (ne jamais l'écrire dans un fichier versionné).

## Flux de travail attendu pour un nouveau carousel
1. Choisir un sujet (voir la banque d'idées dans la charte), vérifier qu'il n'existe pas déjà dans `content/`.
2. Écrire `content/<slug>.json` en respectant la charte (5 à 7 slides).
3. Lancer `bash scripts/produce.sh content/<slug>.json`.
4. **Contrôle visuel obligatoire** : ouvrir au moins la slide 1, une slide du milieu et la dernière.
   Vérifier : texte lisible, aucun débordement, image cohérente et sans texte parasite, pas de main ou visage déformé.
   Si une image est ratée, régénérer seulement celle-là (supprimer `output/<slug>/img/sN.png`, relancer).
5. Si `render.js` affiche « texte trop long », raccourcir le texte : ne jamais réduire la police à la main.

## Production en série
- Pour N carousels : écrire d'abord les N fichiers JSON, les relire tous (diversité des sujets, des accroches
  et des images), puis lancer `bash scripts/produce.sh --all`.
- Varier les sujets, les structures de slide 1 et les décors d'image d'un carousel à l'autre.
- Le code de sortie 2 de `render.js` signale des avertissements : les traiter avant de livrer.

## Règles strictes
- Toute statistique ou étude citée doit être **réelle et vérifiable**, avec la source dans le champ `sources`.
  En cas de doute, reformuler sans chiffre. Ne jamais inventer d'étude ni de citation attribuée.
- Pas de promesses de santé, de revenus ou de résultats garantis.
- Pas de personnes réelles identifiables dans les images, pas de logos ni de marques.
- Ne pas modifier `scripts/render.js` pour un seul carousel : le gabarit doit rester commun.
  Les variations passent par `themes/*.json` et `brand.json`.
