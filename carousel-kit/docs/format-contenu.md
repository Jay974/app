# Format d'un fichier de contenu (`content/<slug>.json`)

```json
{
  "slug": "regle-2-minutes",           // nom de dossier : minuscules, sans accents, tirets
  "theme": "rouge",                    // optionnel : nom d'un fichier de themes/ (sinon brand.default_theme)
  "slides": [
    {
      "image_prompt": "description EN ANGLAIS de l'image de fond",   // voir prompts-images.md
      "image": "assets/photo-perso.jpg",                            // optionnel : image fournie, remplace la génération
      "title": ["Ligne 1 du **titre**", "ligne 2."],                 // chaque élément = un bloc surligné
      "body": ["Paragraphe 1 avec ==accent==.", "//Phrase en italique accent.//", "👉 Action **concrète**."]
    }
  ],
  "caption": "Texte de la légende Instagram (\\n pour les retours à la ligne)",
  "hashtags": ["motivation", "discipline"],   // sans #
  "sources": ["Auteur, année, publication"]    // obligatoire si un chiffre est cité
}
```

## Balisage
| Syntaxe | Rendu |
|---|---|
| `**mot**` | gras |
| `==mot==` | gras et couleur d'accent (sur le corps de texte ; dans un titre, il reste dans la couleur du titre) |
| `//texte//` | italique ; un paragraphe entier entre `//` devient une phrase entièrement en couleur d'accent |
| `1^er^` | exposant |

Le HTML est échappé : on ne peut pas glisser de balises.

## Gabarit graphique (dans render.js)
- Canevas de 1080×1350. Photo en haut (760 px, 820 px sur la dernière slide), avec un dégradé vers la couleur de fond.
- Numéro de slide en haut à gauche, plus un grand numéro en filigrane en haut à droite.
- Bloc de titre à partir de y = 560 (600 sur la dernière slide), police Poppins 62 px, alternance de graisses 400 et 800.
- Corps de texte en Poppins 38 px, interligne de 1,3.
- Avatar (initiales ou image `brand.avatar`) et pseudo en bas à gauche. Icône « swipe » en bas à droite, sauf sur la dernière slide.
- Ajustement automatique : 4 niveaux de réduction si le texte dépasse y = 1235, puis un avertissement.

## Thèmes (`themes/*.json`)
`background`, `text`, `title_bg`, `title_text`, `accent`, `avatar_gradient` [2 couleurs], `avatar_text`,
`font_family`, `font_url` (Google Fonts). Pour créer un thème, copie `rouge.json`.
Thèmes fournis : `jaune`, `rouge`, `bleu`.
Règle de contraste : texte blanc sur un titre foncé (rouge, bleu), texte noir sur un titre clair (jaune, vert fluo).

## Marque (`brand.json`)
`handle`, `initials`, `avatar` (chemin vers une image carrée, ou null), `default_theme`,
`image_style` (ajouté à chaque prompt d'image), `image_model`, `image_aspect_ratio`.
