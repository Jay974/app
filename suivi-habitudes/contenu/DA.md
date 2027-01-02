# The Original Sparta : direction artistique des contenus et de l'app

Base : le dossier de marque « The Original Sparta ». Ce document dit comment l'appliquer à l'app, aux vidéos courtes et aux carrousels.
**Le logo, les monogrammes et la signature sont ceux de la marque : on ne les redessine jamais.** En attendant les fichiers, le nom est composé en Bebas Neue, comme sur la bannière.

## L'idée
Un jour tenu, une pierre posée. Toujours la même scène : sable noir ratissé, mur sombre, une branche, un rayon de lumière. Ce qui change : la lumière, et le nombre de pierres.

| Élément | Règle |
|---|---|
| Noirs | `#0D0D0D` (fond), `#1A1A1A` (surfaces) |
| Blanc | `#FFFFFF` pour les titres et tout ce qui est tenu |
| Rouge | `#D0222B`. Il montre **où agir** : bouton, retard, mot qui compte. Jamais en décoration |
| Titres | Bebas Neue, capitales espacées |
| Petits textes | Archivo (Bebas Neue devient illisible sous 20 px) |
| Verre | Cartes en verre dépoli : fond flouté, reflet clair sur le bord haut |
| Lumières | **noir** (on tient), **éteint** (le doute), **rouge** (le raté), **rayon** (on repart). Toutes alignées au pixel |

## Le ton
Un grand frère exigeant mais bienveillant. On tutoie, « t'as raté » plutôt que « tu as échoué ». On vise les excuses, jamais quelqu'un.
- Un fait vérifiable ou rien. Santé : source affichée, « les études montrent », « ne remplace pas un médecin ».
- Jamais de contenu qui rabaisse les femmes ou un groupe, jamais de complotisme.
- Pas de statue grecque, de casque ni de marbre : c'est l'univers de la vidéo qui a servi de modèle à l'app.

## La série : 365 jours, 12 chapitres
- Chaque vidéo s'ouvre sur le compteur : il défile depuis 365 et s'arrête sur le numéro du jour, avec le nom du chapitre. Le numéro reste ensuite en haut, avec la barre de l'année.
- La première page de chaque carrousel et la couverture de la vidéo portent le même numéro.
- Le numéro et le chapitre sont calculés par le studio à partir du dossier `jNNN`. Le détail des chapitres est dans `chapitres.md`.

## La vidéo (1080 × 1920, 40 s à 1 min)
- **Récit :** numéro du jour, accroche, promesse (« je vais te montrer… »), histoire qui monte, coup dur, règle, geste à faire, annonce du lendemain, lien. Entre 130 et 190 mots.
- **Un changement visuel toutes les 2 à 4 s :** lumière, plan, mot géant, compteur ou pierre.
- **Texte mot à mot**, calé sur la voix ; le mot en cours est sur fond rouge.
- **Son :** pulsation sombre à 96 bpm, impact à chaque révélation, souffle avant chaque changement de lumière. La musique **se coupe** au moment du raté. Tout est créé par le studio : aucun droit, aucun crédit à ajouter.
- **Voix :** Charon en attendant le choix définitif, environ 180 mots par minute. Mets `voix.wav` dans le dossier du jour pour la remplacer par la tienne.
- **Fin :** l'app, THE ORIGINAL **SPARTA**, puis l'appel à l'action.
- **Avatar :** réservé aux vidéos longues YouTube pour l'instant.

## La vidéo longue YouTube (1920 × 1080, 7 à 10 min, 3 par semaine)
- **L'avatar joue deux rôles.** En sweat noir, face caméra, il explique. En tee-shirt gris, dans un décor, il joue « toi » en train de faire l'erreur, puis de la corriger.
- **Personnage :** dessin 3D stylisé, jamais réaliste. Cheveux « textured flow », barbe courte. Deux poses : ferme (`a`) et ouverte, mains levées (`b`), celle des phrases bienveillantes.
- **20 expressions fixes**, générées une seule fois, dans `avatar/expressions/` : sourire, fier, determine, surpris, choque, sceptique, agace, colere, decu, triste, fatigue, inquiet, reflechit, idee, attention, montre, toi, compte, complice, calme. Dans le script : `"expr": ["surpris", "sourire"]`, une par phrase.
- **Gestes (mains visibles) :** jamais sous un gros titre ni à côté d'un texte à droite. `compte` montre trois doigts, donc seulement pour le chiffre trois.
- **Visage fixe :** ni les lèvres ni les yeux ne bougent. La vie vient du changement d'expression à chaque phrase et de la caméra. Aucun service d'avatar payant.
- **Rythme :** une image nouvelle toutes les 2 à 4 s (scène, recadrage, chiffre, schéma). Une pierre de plus à chaque partie.
- **Structure :** accroche, promesse, parties numérotées (erreur, histoire, conseil), plan à recopier, question en commentaire. Entre 1 500 et 1 900 mots.
- **Études :** auteur et année à l'écran. Un graphique sans les vraies données porte la mention « schéma illustratif ».
- **Fabrication :** `contenu/youtube/yNNN/script.json` et ses images dans `scenes/`, puis `node contenu/studio/youtube.mjs N`. Il sort la vidéo, la miniature, les sous-titres et les chapitres.

## Le carrousel (1080 × 1350, 7 slides)
Une pierre de plus à chaque glissement. Accroche, 5 slides utiles (une idée chacune), puis l'action à faire.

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

Les 365 accroches vidéo et les 365 titres de carrousel sont dans `calendrier.csv`.

## Produire un jour
```bash
node contenu/studio/calendrier.mjs 2027-01-11   # recalcule les dates (les thèmes de saison supposent un départ mi-janvier)
node contenu/studio/ecrans.mjs 1                # captures de l'app (npx next build, puis npx next start -p 3100)
node contenu/studio/video.mjs 1                 # vidéo du jour 1, environ 1 min de calcul
node contenu/studio/carrousel.mjs 1             # carrousel du jour 1
```
Il faut Playwright, ffmpeg, et les variables `GEMINI_API_KEY` (voix) et `GROQ_API_KEY` (sous-titres). Ne les écris jamais dans un fichier du dépôt.
Chaque jour tient dans `contenu/jours/jNNN/`. Les vidéos et images générées ne sont pas enregistrées dans Git.
