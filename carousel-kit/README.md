# Carousel Kit

Production en série de carousels Instagram de motivation :
**contenu JSON → images IA (Gemini) → mise en page HTML → PNG 1080×1350 + légende.**

![exemple](assets/exemples/slide-01-rouge.png)

## Installation dans un nouveau projet Claude Code
1. Copie tout ce dossier à la racine d'un nouveau dépôt, ou décompresse `carousel-kit.zip`.
2. Installe les prérequis : Node 18 ou plus, et Python 3.9 ou plus (aucune dépendance Python).
   ```bash
   npm install
   npx playwright install chromium   # inutile si Chromium est déjà fourni par l'environnement
   ```
3. Ajoute ta clé Gemini (Google AI Studio) dans `GEMINI_API_KEY`, en variable d'environnement ou dans les secrets de l'environnement Claude Code.
   Ne la mets jamais dans un fichier versionné.
4. Personnalise `brand.json` : ton pseudo, tes initiales ou ton avatar, et le thème par défaut.

## Utilisation avec Claude Code
- `/carousel la règle des 5 secondes` : crée, rend et contrôle un carousel.
- `/serie 10 thème rentrée` : produit 10 carousels variés d'un coup.
- Ou en langage naturel : « fais-moi 5 carousels sur la procrastination, thème jaune ».

Claude lit `CLAUDE.md` automatiquement : on y trouve la chaîne, les règles et le contrôle qualité.

## Utilisation manuelle
```bash
bash scripts/produce.sh content/exemple-discipline-2027.json
bash scripts/produce.sh --all --theme=jaune
```

## Arborescence
```
CLAUDE.md                 instructions pour Claude Code
brand.json                identité du compte et style des images
themes/                   jaune.json, rouge.json, bleu.json (couleurs et police)
content/                  un JSON par carousel (exemple fourni)
scripts/generate_images.py  images de fond via l'API Gemini (seulement les manquantes)
scripts/render.js           gabarit HTML → PNG via Playwright, ajustement auto du texte
scripts/produce.sh          les deux enchaînés
docs/                     charte éditoriale, format du contenu, guide des prompts d'image
.claude/commands/         commandes /carousel et /serie
assets/exemples/          rendus de référence
output/                   (généré, ignoré par git)
```

## Coût et performance
- Une image coûte un appel au modèle `gemini-3.1-flash-image` (réglable dans `brand.json`, ou par la variable `IMAGE_MODEL`).
  Un carousel de 5 slides fait donc 5 appels. Les images sont générées en parallèle, 4 à la fois.
- Le rendu prend environ 1 seconde par slide.
- Re-rendre dans un autre thème ne régénère pas les images.
