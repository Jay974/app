# Contrôle qualité : viser le zéro défaut

Un carousel n'est **livré** qu'après les 4 étapes ci-dessous, sans exception.
Les outils automatiques ne remplacent pas la relecture : ils attrapent les erreurs mécaniques,
la relecture attrape le reste.

## Étape 1 : relecture du texte (avant génération)
Relire **chaque titre, chaque paragraphe et la légende**, mot par mot, deux fois.

**Orthographe et grammaire**
- Accords sujet-verbe, accords en genre et en nombre, participes passés (avec être ou avoir).
- Homophones : a/à, ou/où, et/est, ses/ces/c'est/s'est, son/sont, on/ont, ce/se, leur/leurs, quel/qu'elle, peu/peut, -é/-er/-ez.
- Impératif : « relis-le », « fais-le », « vas-y » (avec un trait d'union et sans « s » parasite : « mange », « fais »).
- Conjugaison cohérente : temps et personne. Tutoiement partout, jamais de vouvoiement.
- Accents, y compris sur les majuscules (« À », « É »). Cédilles. Majuscules en début de phrase seulement.

**Typographie française**
- Espace avant ; : ! ? et « 92 % ». Guillemets « » avec espaces à l'intérieur. Points de suspension « … ».
- Apostrophe cohérente. Pas de double espace, pas d'espace avant une virgule ou un point.
- Chaque paragraphe se termine par une ponctuation.

**Fond**
- Chaque chiffre est réel et sourcé dans `sources`. Une citation est exacte et attribuée à la bonne personne.
- Une idée par slide. Une progression logique d'une slide à l'autre. La slide 1 donne envie de swiper.
- Rien de vague ni de creux : chaque slide apporte une info, une action ou une émotion.
- Pas de répétition de mot dans une même slide (sauf effet voulu).
- La lecture à voix haute est fluide.

**Outil** : `python3 scripts/check_content.py content/<slug>.json`
(orthographe de base, typographie, longueurs, balisage, sources, tutoiement, doublons).
Le code 1 signale une erreur bloquante. Le code 2 signale des avertissements, qui se traitent **tous** : soit on corrige, soit on justifie (un mot juste absent du dictionnaire va dans `docs/dictionnaire-perso.txt`).

## Étape 2 : contrôle automatique du rendu
`node scripts/render.js` signale :
- un texte qui chevauche le pied de page, un paragraphe qui déborde, un mot trop long ;
- un bloc de titre hors cadre ou coupé sur deux lignes ;
- une police non chargée (rendu de secours, à ne jamais livrer) ;
- une image manquante ou trop petite.

Aucun avertissement ne doit rester. On corrige le **texte**, jamais le gabarit.

## Étape 3 : relecture visuelle, slide par slide
Ouvrir **chaque** PNG en taille réelle, puis `planche.png` pour la vue d'ensemble.

**Mise en page**
- [ ] Rien hors cadre, rien de coupé, aucun chevauchement entre le texte, l'avatar et l'icône « swipe ».
- [ ] Marges régulières. Les blocs de titre sont alignés à gauche et ont un rythme régulier.
- [ ] La mise en valeur est cohérente : 1 ou 2 mots par titre, 1 accent par slide, pas de surcharge.
- [ ] Les numéros de slide se suivent. Pas d'icône « swipe » sur la dernière slide.
- [ ] Les émojis s'affichent bien (pas de carré vide).

**Image**
- [ ] Aucun texte, aucune lettre, aucun logo ni filigrane parasite dans l'image.
- [ ] Pas de mains, de visages, de membres ou d'objets déformés. Proportions réalistes.
- [ ] Le sujet principal est visible, et n'est ni caché par le titre ni noyé dans le dégradé.
- [ ] L'image illustre bien l'idée de la slide. Lumière et ambiance sont cohérentes sur tout le carousel.
- [ ] Le contraste est suffisant : le titre et le corps de texte se lisent sans effort, même sur une zone claire de l'image.

**Lisibilité sur téléphone**
- [ ] La slide 1 reste lisible en miniature (sur la planche-contact) : l'accroche se comprend en 2 secondes.
- [ ] Le corps de texte se lit sans zoomer.

En cas de défaut sur une image : supprimer `output/<slug>/img/sN.png` et relancer
(la génération reprend seulement celle-là). Ajuster le prompt si le défaut revient.

## Étape 4 : contrôle final
- [ ] La légende est relue (orthographe et typographie), l'appel à l'action est clair et les hashtags sont pertinents, sans doublon.
- [ ] Le carousel ne répète pas un sujet ou une accroche déjà publiés (voir `content/`).
- [ ] Je publierais ce carousel tel quel sous mon nom. Sinon, je l'améliore.

## Optimisations à rechercher à chaque fois
- **Accroche** : la version la plus courte et la plus forte. Tester mentalement 3 variantes et garder la meilleure.
- **Rythme** : alterner une phrase courte et une phrase plus longue. Couper tout mot inutile.
- **Verbes d'action** à l'impératif dans les lignes 👉.
- **Chiffres précis et sourcés** plutôt qu'adjectifs vagues.
- **Dernière slide** : un seul appel à l'action principal (enregistrer ou partager), le plus simple possible.
- **Cohérence de série** : même thème de couleur et même ambiance d'image dans un carousel. Varier d'un carousel à l'autre.
