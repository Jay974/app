# Direction artistique des contenus

**L'idée :** un jour tenu, une pierre posée. Chaque contenu montre le même muret face au même paysage. Ce qui change : la lumière, et le nombre de pierres.
Le nom n'apparaît nulle part tant qu'il n'est pas choisi.

## Ce qui ne bouge jamais
| Élément | Règle |
|---|---|
| Décor | Un seul cadrage, 4 lumières alignées au pixel : **aube** (on commence), **orage** (on rate), **soleil** (on repart), **nuit** (on fait le bilan) |
| Pierres | 12 pierres, toujours dans le même ordre, de la plus large à la plus petite |
| Police | Archivo, large et grasse pour les titres |
| Couleurs | Blanc cassé `#F8F5EE`, or `#F3D27A` (le mot qui compte), corail `#F2A48E` (le raté, et rien d'autre), nuit `#11191F` |
| Verre | Les écrans et cartes de l'app sont en verre dépoli : fond flouté, reflet clair sur le bord haut, paysage visible derrière |
| Son | Choc de pierre à chaque pose, vent, nappe grave. Créé par le studio, donc sans droits à payer |
| Voix | « Charon » : grave, proche, sans ton de coach |

## La voix de la marque
- On tutoie. Phrases courtes. On parle du lendemain, jamais de la honte.
- Un fait vérifiable ou rien : pas de chiffre inventé, pas de faux témoignage.
- Interdits : guerrier, Sparte, « discipline ou rien », « 1 % meilleur », marbre et statues (univers de la vidéo de départ).

## La vidéo (1080 × 1920, 20 à 30 s)
1. **0 à 4 s :** l'accroche écrite en grand. Pas d'intro, pas de logo.
2. **4 à 20 s :** une seule idée, racontée par les pierres. Un mot géant passe derrière le cairn.
3. **Fin :** l'app en situation, puis « le lien est dans la bio ».

Sous-titres sur le muret sombre, au-dessus des boutons de TikTok et d'Instagram.
**Avatar :** prévu, pas encore branché. Il remplacerait le cairn sur l'accroche ou se placerait en bas à gauche ; la voix et les sous-titres ne changent pas.

## Le carrousel (1080 × 1350, 7 slides)
Une pierre de plus à chaque glissement : on a envie d'aller au bout pour voir le cairn monter.
Accroche, 5 slides utiles (une idée chacune), puis l'action à faire.

## Les 7 rendez-vous
| Jour | Nom | Forme | Appel à l'action |
|---|---|---|---|
| Lundi | La règle | Le récit du cairn | Enregistre ce post |
| Mardi | Le déclic | L'idée reçue renversée | Lien en bio : la démo |
| Mercredi | Le défi | À faire aujourd'hui | Commentaire |
| Jeudi | L'outil | Une fonction de l'app | Lien en bio : espace gratuit |
| Vendredi | La loupe | Une habitude concrète | Enregistre ce post |
| Samedi | Le miroir | Une scène où l'on se reconnaît | Envoie-le à quelqu'un |
| Dimanche | Le bilan | Une question | Commentaire |

Chaque semaine a son thème. Les 365 accroches vidéo et les 365 titres de carrousel sont dans `calendrier.csv` (s'ouvre dans Excel ou Google Sheets).

## Produire un jour
```bash
node contenu/studio/calendrier.mjs 2027-01-11   # recalcule les dates (les thèmes de saison supposent un départ mi-janvier)
node contenu/studio/ecrans.mjs 1                # captures de l'app (app lancée sur le port 3100)
node contenu/studio/video.mjs 1                 # vidéo du jour 1, environ 45 s de calcul
node contenu/studio/carrousel.mjs 1             # carrousel du jour 1
```
Il faut Playwright, ffmpeg, et les variables `GEMINI_API_KEY` (voix) et `GROQ_API_KEY` (sous-titres). Ne les écris jamais dans un fichier du dépôt.
Chaque jour tient dans `contenu/jours/jNNN/` : `video.json`, `carrousel.json`, `publication.md`. Les vidéos et images générées ne sont pas enregistrées dans Git.
