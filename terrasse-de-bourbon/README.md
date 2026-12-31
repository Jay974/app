# La Terrasse de Bourbon — Réservations & carte

Une seule page (`index.html`) pour deux publics :

| Adresse | Pour qui | Contenu |
|---|---|---|
| `…/index.html` | Clients | Accueil, carte digitale, réservation, « Mes résas », suivi du statut |
| `…/equipe` | Équipe | Hub : demandes à confirmer, agenda, plan de salle, service, fichier clients, ajout manuel |

## Site client (refonte de décembre 2026)

- **Accueil** : logo texte centré, recherche avec bouton filtres, carrousel « à la une » (réservation, offre du moment, happy hour / bar), rubriques en cercles, « Les incontournables » (plats mis en avant ou avec pastille), suggestions du bar, fidélité, espaces, services, carte « Nous trouver » avec itinéraire.
- **Carte** : rubriques en cercles, **filtres** (sans tel allergène, nouveautés, favoris, disponibles), **favoris** (cœur sur chaque plat, page « Mes favoris », gardés sur l'appareil).
- **Réservation en 3 étapes** : votre table (personnes, date, heure en grille, espace en onglets avec aperçu) → vos coordonnées (avec **occasion** : anniversaire, dîner en amoureux…, ajoutée aux notes pour l'équipe) → récapitulatif → confirmation.
- **Suivi / e-ticket** : numéro de réservation (TB-XXXXXX), **QR code** à présenter à l'accueil, **itinéraire** et **ajout au calendrier** (.ics). Scanné avec l'appareil photo d'un téléphone de l'équipe, le QR ouvre la fiche de la réservation dans le hub (`/equipe#resa-TB-XXXXXX`).
- **Mes résas** : onglets À venir / Passées / Annulées, **Réserver à nouveau** (mêmes personnes et espace).
- Barre du bas avec bouton central « Réserver » ; mêmes couleurs (vert profond, or), mode nuit et langues inchangés.

## Parcours d'une réservation

1. Le client choisit jour, heure, nombre de personnes et préférence d'espace, puis envoie sa demande.
2. La demande arrive **automatiquement** dans le hub (onglet Demandes), avec alerte sonore, badge et notification si activée.
3. Un membre de l'équipe **confirme ou refuse à la main**. Une table est proposée, mais c'est l'équipe qui décide (ou place plus tard).
4. La page de suivi du client passe d'elle-même à « Confirmée » ou « Non disponible ». L'équipe ne contacte pas les clients par message ; un résumé de la réservation reste à copier pour le groupe WhatsApp de l'équipe.

Statuts : `pending` (en attente) → `confirmed` / `declined`, et `cancelled` si le client ou l'équipe annule.

- **Annulation par le client** : possible en ligne jusqu'à l'heure de la réservation (ensuite, il appelle). L'équipe est prévenue aussitôt (notification push, son, et section « Annulées par les clients » dans Demandes). Une annulation moins de 2 h avant est marquée **tardive**.
- **Modification par le client** : depuis sa page de suivi, jusqu'à l'heure de la réservation et 3 fois au plus. Changer le jour, l'heure ou le nombre de personnes remet la réservation **en attente** (table retirée) ; l'équipe est prévenue (notification « Réservation modifiée · à reconfirmer ») et voit l'ancien créneau sur la demande. Modifier seulement les notes la garde confirmée.
- **Tables libérées automatiquement** : après l'heure d'une réservation, sa table redevient libre sur le plan au bout d'un délai réglable (Réglages > Plan de salle : 1 h par défaut, jusqu'à 3 h, ou jamais). La table reste repérable en pointillés « Libérée · nom heure » ; si les clients sont encore là, la toucher puis « Marquer occupée ». Les tables marquées « Occupée » à la main restent à libérer à la main.

## Vitrine : offre, suggestions du bar, fidélité, pages légales

- **Offre du moment** (Réglages > Offre du moment et fidélité) : bandeau rouge sur l'accueil et la carte avec bouton « Réserver ma table », retiré automatiquement après la date choisie.
- **Les suggestions du bar** : sur l'accueil, carrousel des boissons avec photo, mises en avant ou avec pastille. Pastilles « Nouveau » / « Le plus commandé » réglables dans la fiche de chaque ligne de la carte.
- **Loi Évin** : mention « L'abus d'alcool est dangereux pour la santé… » sur les photos et sous les rubriques d'alcool.
- **Sous-titres décoratifs** dans la carte (police manuscrite). **Formules** : créer une rubrique « Nos formules » (Réglages > Carte), les horaires dans sa note.
- **Carte fidélité à points** (Réglages > Offre du moment et fidélité) : points par passage, plafond et jusqu'à 5 paliers de cadeaux (ex. 30 pts un café, 60 un dessert, 100 un cocktail). Chaque client crée sa carte sur son téléphone (`/#fidelite`, prénom, nom, e-mail facultatif) depuis le « QR d'inscription client » du hub (onglet Clients > Cartes fidélité). À chaque passage, il montre le QR code de sa carte : le serveur le scanne avec l'appareil photo, `/equipe#carte-…` ouvre la fiche, « Valider le passage » crédite les points (un passage par carte toutes les 4 h, plafond respecté). « Offrir » échange un palier, en deux appuis ; le dernier mouvement s'annule par son auteur dans les 30 min ou par un administrateur. Nouveau téléphone : la fiche affiche un QR qui rattache la carte au nouvel appareil. Tables `loyalty_cards` et `loyalty_events`, règles appliquées par les fonctions `loyalty_*` de `supabase.sql`. L'ancien compteur de visites (`visits_extra`, `rewards_used`, `loyalty_status`) n'est plus utilisé.
- **Mentions légales** et **Confidentialité** (`#mentions-legales`, `#confidentialite`), remplies depuis Réglages > Informations du restaurant > Informations légales.

## Clôture de caisse (hub, onglet « Caisse »)

- Fiche de caisse numérique reprenant la fiche papier : une fiche par jour, remplie en fin de service du soir (pas de clôture le midi) : date, responsable, fond de caisse d'ouverture ; **espèces** (nombre de billets de 5 à 100 € + pièces), **tickets restaurant** et **CB** comptés, face aux montants du **ticket X** ; écart de chaque moyen de paiement ; factures / sorties de caisse ; **total CA** compté face au CA du ticket X ; fond de caisse de fermeture ; remarques.
- Totaux et écarts calculés en direct (vert si juste, rouge sinon). Enregistrement automatique pendant la saisie.
- **Valider la clôture** verrouille la fiche ; seul un administrateur peut ensuite la corriger, la rouvrir ou la supprimer.
- Historique du mois avec le CA et l'écart de chaque fiche, total du mois, **export CSV** (Excel, comptable) et impression.
- Relevé de fin de service uniquement : l'application n'encaisse pas (table `cash_closings`).

## Tâches et commandes à relancer (hub, onglet « Tâches »)

- Trois espaces, **Salle**, **Cuisine** et **Bar**. Chaque membre a un espace (Réglages > Équipe, choix à la création et modifiable ensuite ; par défaut Salle). Chaque espace ne voit que ses propres tâches ; les **administrateurs voient les trois**.
- L'administrateur crée, modifie et supprime : type (tâche ou commande à relancer), catégorie (hygiène, nourriture, boissons, entretien, autre), intitulé, détail, date et heure du rappel, répétition (une fois, chaque jour, semaine, mois) et relance tant que ce n'est pas fait (toutes les 1, 2 ou 4 h, silencieuse de 22 h à 8 h).
- L'équipe coche seulement **Fait** (ou **À refaire**). Une tâche répétée repart à sa prochaine échéance. Qui l'a faite et quand reste affiché.
- Rappels : `private.task_reminders()` tourne chaque minute (pg_cron) et envoie la notification aux téléphones **de l'espace** concerné, par `/api/notify`. Les notifications de réservation vont à la salle et aux administrateurs, pas à la cuisine ni au bar.
- Droits vérifiés par la base (`supabase-equipe.sql`, politiques sur `team_tasks` et fonction `task_done`), pas seulement par l'écran.

## Stock par espace (hub, onglet « Tâches », bouton « Stock »)

- Chaque espace (salle, cuisine, bar) a sa liste de produits : nom, unité, quantité, **jauge minimale**.
- **Entrée du jour** : un membre de l'espace saisit la quantité restante et touche **Enregistrer**. On voit qui a compté et à quelle heure ; un produit pas encore compté dans la journée est signalé.
- À la jauge ou en dessous, le produit passe **en rouge** (en tête de liste, avec un bandeau « N produits à recommander ») et le reste tant que le stock n'est pas remonté. La pastille de l'onglet compte aussi ces produits.
- **Alertes** : `private.stock_alerts()` tourne chaque minute (pg_cron) et envoie aux téléphones de l'espace une notification « Stock bas · Bar : 2 produits à recommander » qui regroupe tous les produits sous la jauge. Au plus **N alertes par jour** (réglable de 1 à 10, 2 par défaut), espacées de 14 h / N, seulement de 8 h à 22 h (heure de La Réunion).
- Droits : l'équipe voit et compte le stock de son espace. Le **responsable de secteur** (rôle dans Réglages > Équipe) ajoute, modifie et supprime les produits de son espace, règle les jauges et le nombre d'alertes. Les administrateurs le font pour tous les espaces. Vérifié par la base (`supabase-equipe.sql` : `stock_items`, `stock_teams`, `stock_count`, `stock_set_alerts`).
- Lien direct : `/equipe#stock` (c'est l'adresse ouverte en touchant la notification).

## Langues (site client)

- Français, **anglais** et **allemand** : sélecteur FR / EN / DE en haut de chaque page du site client ; la langue du téléphone est choisie d'office la première fois. Le hub équipe reste en français.
- Les traductions sont dans `i18n.js` (chargé seulement si le client choisit une autre langue), indexées par le texte français : interface (`UI_I18N`) et carte (`MENU_I18N`).
- Dans le hub, la fiche d'une ligne de la carte et celle d'une rubrique ont un volet **Traductions** : la traduction automatique s'affiche en gris, ce qu'on écrit la remplace (colonnes `i18n` de `menu_items` et `menu_categories`). Une ligne nouvelle ou modifiée sans traduction s'affiche en français.
- Ajouter une langue : une colonne de plus dans `i18n.js` et le code dans `LANGS` et le sélecteur.
- Restent en français : pages légales (le français fait foi), offre du moment, notifications et e-mails aux clients.

## Agenda des réservations (hub)

- Dans le hub, **happy hour et dîner forment un seul écran « Soir »** (17h–23h) : plan, liste, statistiques et agenda les regroupent. Côté client, les deux créneaux restent proposés séparément.

- Onglet **Agenda** : calendrier du mois, semaine du lundi au dimanche. Chaque jour montre le nombre de couverts, trois cases M · H · S (midi, happy hour, soir : foncée si le service a des réservations, barrée s'il est fermé) et, en rouge, les demandes à confirmer.
- Toucher un jour affiche le détail par service (réservations, couverts, tables prises) et la liste du jour. **Plan** ou **Liste** ouvre directement ce service avec les tables réservées déjà marquées ; **Ajouter** prépare une saisie à cette date.
- Tout est synchronisé en direct : demandes du site, confirmations, modifications et annulations des clients, saisies de l'équipe et du scanner apparaissent sans recharger.
- **Toucher une table** sur le plan : réservée → sa fiche ; marquée occupée → libérée ; libre → au choix **créer une réservation** sur cette table (formulaire prérempli : date, service, table, places), **placer une réservation existante** du service (sans table, ou déplacée depuis une autre table) ou **marquer occupée** (clients sans réservation).
- **Créneau chargé** (onglet Ajouter) : quand une heure a déjà au moins N couverts (réservations confirmées et à confirmer, 50 par défaut, réglable dans Réglages > Services, 0 = pas d'alerte), elle porte « ⚠ 58 couv. » dans la liste des heures, et un bandeau rouge avec un panneau ⚠ propose jusqu'à 4 heures plus calmes du même service, à toucher pour les choisir. C'est une alerte : la réservation reste possible.
- **Modifier une réservation** (fiche > « Modifier la réservation ») : même déjà placée sur une table, la réservation se rouvre dans le formulaire d'ajout prérempli (nom, téléphone, personnes, jour, heure, zone, table, notes). Le statut est conservé. La table reste attribuée si elle est encore libre au nouveau créneau ; sinon le formulaire la montre « prise » et en propose une autre (ou « Aucune » : à replacer). Tables jumelées à la main gardées tant que table, service et nombre ne changent pas. Changer d'onglet ou « Annuler la modification » abandonne sans rien enregistrer.
- **Disposition du plan comme dans la salle** (administrateurs) : onglet Plan, « Disposer les tables » sur une zone. On fait glisser chaque table au doigt ou à la souris (au clavier : flèches, Maj pour aller plus vite), en laissant les espaces et les allées voulus ; le plan s'agrandit vers la droite et vers le bas, et sur téléphone il défile s'il est plus large que l'écran. « Enregistrer la disposition » la garde pour toute l'équipe (positions `x` / `y` de chaque table dans `settings.zones`) ; « Revenir à la grille » (deux appuis) efface les positions de la zone. Une table ajoutée plus tard se range sous les autres en attendant d'être placée.
- **Tables jumelées** : une réservation peut occuper plusieurs tables (ex. 108 + 108bis + 108ter pour 8). Quand un groupe dépasse la table choisie, les tables libres de son jumelage sont ajoutées d'office ; toutes apparaissent prises sur le plan et se libèrent ensemble. Dans la fiche, des boutons permettent d'ajouter ou de retirer une table voisine à la main. Jumelages réglables dans Réglages > Plan de salle : on choisit les tables dans une liste, et on touche une table pour la retirer.
- **Ajouter** : l'heure se choisit dans une liste par quart d'heure, groupée par service (d'après les horaires des réglages). Choisir une table remplit la zone et rappelle ses infos (numéro, zone, places).
- Plan et Service : flèches pour passer au jour précédent ou suivant ; un bandeau **À placer** liste les réservations du service sans table (toucher pour en attribuer une).
- Les mois passés se chargent à la demande quand on remonte dans l'agenda.

## Installer l'app (PWA)

- **Équipe** : ouvrir `…/equipe`, puis
  - iPad / iPhone (Safari) : **Partager → Sur l'écran d'accueil** ;
  - Android / Chrome / Edge : bouton **Installer** affiché dans le hub (ou menu ⋮ → Installer l'application).

  L'icône orange « Hub Terrasse » ouvre directement les demandes, en plein écran. La session reste connectée ; à chaque retour sur l'app, les demandes arrivées entre-temps sont rechargées et signalées. Le nombre de demandes en attente s'affiche en pastille sur l'icône quand l'appareil le permet.
- **Clients** : même manipulation depuis `…/` (icône verte « Terrasse »).
- Thème : fond blanc par défaut, bouton lune pour le mode nuit (fond noir), mémorisé sur chaque appareil.
- Notifications push, même app fermée : dans le hub installé, toucher la **cloche** puis autoriser. Sur iPad / iPhone, il faut iOS 16.4 ou plus récent et ouvrir le hub depuis l'icône de l'écran d'accueil (pas depuis Safari). Se déconnecter du hub désabonne l'appareil.

## Notifications push (mise en place, une seule fois)

1. Supabase > SQL Editor : lancer `supabase-push.sql`. Le résultat affiche **NOTIFY_SECRET**.
2. Vercel > projet > Settings > Environment Variables (Production), cocher *Sensitive* :
   - `VAPID_PRIVATE_KEY` : la clé privée VAPID (la clé publique correspondante est dans `index.html` et `api/notify.js`) ;
   - `NOTIFY_SECRET` : la valeur affichée à l'étape 1.
3. Redéployer (Deployments > ⋯ > Redeploy) pour que la fonction lise les variables.

Fonctionnement : une nouvelle demande du site déclenche `private.notify_new_request()` dans Supabase, qui appelle `/api/notify` (fonction Vercel) avec le secret ; la fonction envoie la notification à chaque appareil abonné et retire ceux qui ont été désinstallés.

## Prévenir les clients (e-mail et notification)

- **Désactivé par défaut** : l'interrupteur « Confirmation par e-mail aux clients » (Réglages → Informations du restaurant) affiche le champ e-mail du formulaire. À activer une fois Brevo configuré.
- Le client peut alors laisser son **e-mail** (facultatif) : il reçoit « Demande bien reçue » avec son lien de suivi, puis « Réservation confirmée » ou « Créneau non disponible » dès que l'équipe tranche.
- Sur sa page de suivi, **« Être prévenu sur cet appareil »** active une notification (Android, ordinateur, iPhone si le site est installé). Un appareil qui l'a déjà autorisée est abonné automatiquement à ses nouvelles demandes.
- Fonctionnement : `private.notify_client()` (dans `supabase-push.sql`) appelle `/api/notify-client`, qui envoie l'e-mail par Brevo et la notification. Rien n'est envoyé pour les réservations saisies par l'équipe.
- Mise en place : compte Brevo gratuit (300 e-mails par jour), expéditeur validé dans *Senders, Domains & Dedicated IPs*, clé API dans *SMTP & API*. Puis dans Vercel : `BREVO_API_KEY` et `MAIL_FROM` (l'adresse validée). Sans ces variables, les notifications fonctionnent quand même.
- Les offres restent envoyées à la main pour l'instant, aux clients qui les ont acceptées (onglet Clients, export CSV avec l'e-mail).

## Mise en production (Supabase, gratuit à cette échelle)

1. Créer un compte et un projet sur supabase.com (région Europe).
2. **SQL Editor** : coller le contenu de `supabase.sql`, puis Run.
3. **Authentication > Providers > Email** : désactiver « Allow new users to sign up ».
4. **Authentication > Users > Add user** pour chaque membre de l'équipe, puis dans le SQL Editor :
   `insert into public.staff (user_id) select id from auth.users where email = 'prenom@exemple.re';`
5. **Project Settings > API** : copier l'URL du projet et la clé `anon public` dans `SUPABASE_URL` et `SUPABASE_ANON_KEY`, en haut du script de `index.html`.
6. Héberger sur Vercel (voir ci-dessous). Il n'y a ni build ni serveur à gérer.

## Scripts SQL appliqués automatiquement

À chaque fusion sur `main` qui modifie `supabase.sql`, `supabase-push.sql` ou `supabase-equipe.sql`, GitHub les relance sur Supabase (`.github/workflows/supabase-sql.yml`). Les scripts sont relançables sans perte de données ; chacun passe en entier ou pas du tout.

Mise en place, une seule fois :
1. Supabase > bouton **Connect** (en haut du projet) > **Session pooler** : copier la chaîne `postgresql://postgres.xxx:[YOUR-PASSWORD]@aws-…pooler.supabase.com:5432/postgres` et y mettre le mot de passe de la base (Project Settings > Database > *Reset database password* si vous ne l'avez plus).
2. GitHub > dépôt `Jay974/app` > **Settings > Secrets and variables > Actions > New repository secret** : nom `SUPABASE_DB_URL`, valeur = la chaîne complète.
3. Pour lancer à la main : onglet **Actions > Supabase SQL > Run workflow**.

Ne jamais coller cette chaîne ailleurs que dans ce secret : elle donne un accès complet à la base.

## Déploiement sur Vercel

1. vercel.com > **Add New… > Project** > importer le dépôt GitHub `Jay974/app`.
2. **Root Directory** : `terrasse-de-bourbon`. **Framework Preset** : `Other`. Laisser Build Command et Output Directory vides.
3. **Deploy**. Chaque push sur la branche de production redéploie automatiquement.
4. Facultatif : **Settings > Domains** pour brancher votre nom de domaine.

`vercel.json` ajoute quelques en-têtes de sécurité ; `.vercelignore` évite de publier ce README et `supabase.sql`.

Sans ces deux valeurs, la page tourne en **mode démo** : tout reste dans le navigateur de l'appareil, ce qui permet de tester le parcours en ouvrant la page client et `#equipe` dans deux onglets.

## Sécurité

- Le public ne lit ni n'écrit jamais directement dans les tables. Il passe par trois fonctions : envoyer une demande, suivre sa demande avec un jeton secret, l'annuler.
- Seuls les comptes de la table `staff` voient les réservations (téléphones compris).
- Garde-fous : 3 demandes en attente maximum par numéro et par heure, 40 demandes par tranche de 10 minutes, date entre aujourd'hui et 6 mois.
- **Limite par appareil** (en attendant les comptes clients) : chaque appareil reçoit un identifiant anonyme. Au maximum 2 demandes en attente à venir et 4 demandes par 24 h par appareil ; 6 par heure et 12 par 24 h par connexion internet (pour la navigation privée). Au-delà, le client est invité à appeler. L'adresse IP n'est jamais conservée, seulement une empreinte salée.
- Dans le hub, un repère « Même appareil · N demandes » signale un appareil insistant. Dans la fiche, **Bloquer cet appareil** refuse ses demandes en attente et l'empêche d'en envoyer d'autres (sa connexion est aussi bloquée 24 h) ; **Débloquer** annule. La saisie par l'équipe n'est jamais limitée.

## Configuration dans `index.html`

- `SVC` : services, horaires et créneaux proposés aux clients
- `ZONES` : plan de salle (tables, capacités, `maxCap`, salons)
- `MENU_CATS` : la carte complète (16 rubriques, transcrite de la carte papier). Chaque ligne : nom, prix, description, allergènes, et `1` en dernier pour la mettre en avant sur l'accueil.
- `HAPPY_HOURS`, `svcClosed` : happy hour (12h–14h30 et 17h–19h) et fermeture du dimanche soir.

## Limites

- Le scanner du cahier et le remplissage par dictée utilisent l'IA de claude.ai : ils n'apparaissent que dans l'aperçu claude.ai, pas sur la version hébergée.
- Dans l'aperçu claude.ai, la page reste en mode démo (claude.ai bloque les connexions vers Supabase).

## Fichier clients et consentement

- Chaque réservation avec un téléphone crée ou met à jour une fiche dans `customers`, identifiée par le numéro au format international (`norm_phone`). Les réservations existantes sont reprises au premier lancement de `supabase.sql`.
- Compteurs : `requests` (demandes enregistrées) et `visits` (réservations confirmées, mis à jour à chaque changement de statut).
- Le client coche lui-même « J'accepte de recevoir les offres » (décochée par défaut) : `marketing_opt_in` et la date `opt_in_at` sont conservés comme preuve. L'équipe peut désinscrire un client à sa demande (`opt_out_at`).
- Onglet **Clients** du hub : recherche, filtre, export CSV limité aux clients qui ont accepté les offres.

## Vers l'app du restaurant (feuille de route)

Les fondations sont posées : fiches clients reliées aux réservations, consentement, notifications push, PWA, champ `customers.auth_user_id` réservé aux futurs comptes.

1. **Comptes clients** : connexion par code SMS ou lien e-mail (Supabase Auth), rattachée à la fiche par le numéro de téléphone ; « Mes résas » lit alors l'historique du compte au lieu de l'appareil.
2. **Offres temporaires** : table `offers` (titre, période, cible), envoi en notification push aux clients abonnés **et** ayant accepté les offres, en réutilisant `api/notify`.
3. **Site vitrine** : pages infos, horaires, accès, photos, avis, événements, au-dessus de la réservation et de la carte.
4. **Découpage du code** : passer du fichier unique à un projet structuré (Vite ou Next.js) quand ces modules arriveront, sans changer la base Supabase.


## À faire (prochaines étapes)

1. **Espace client, suite** : connexion par lien e-mail une fois le domaine acheté (historique sur tous les appareils).
2. **Domaine + e-mails** : achat du domaine, branchement Vercel, authentification du domaine dans Brevo, `MAIL_FROM`, puis activation de l'interrupteur e-mail.
3. **Hub de gestion complet** (remplacer L'Addition à terme) : prise de commande par table, envoi en cuisine et au bar, addition et encaissement, clôture de caisse, statistiques. À cadrer : conformité caisse (loi anti-fraude TVA, certification NF525 ou équivalent) avant tout encaissement.
   - **Suivi cuisine à distance** : liste des dernières tables envoyées, dans l'ordre d'envoi (table, heure d'envoi, plats, temps écoulé, statut en préparation / prêt / servi), consultable depuis la salle sans aller en cuisine. Elle se remplira avec la future fonction d'envoi des plats (comme dans L'Addition) ; écran cuisine assorti pour marquer « prêt ».
4. **Version générique** pour d'autres restaurants (multi-établissements, abonnements, module RH).

## Direction visuelle « mur végétal & néon » (décembre 2026)

Le site client garde la structure de la refonte mais change de peau, pour ne plus ressembler aux applis générées en série :

- **Palette tirée de l'enseigne** : vert feuillage `#0F2A1B`, fougère `#2F5D3A`, or néon `#F4B740`, magenta `#E2367A` (réservé au point « ouvert maintenant » et aux favoris actifs), pages blanches et vert pâle `#EFF3EE`.
- **Typographies** : Gloock (titres) + Schibsted Grotesk (texte), limitées au site client — le hub équipe ne change pas.
- **Une seule pièce forte** : l'enseigne néon sur le mur végétal en tête de l'accueil, avec l'heure d'ouverture en direct. Le reste est plat : pas d'ombres, pas de cartes empilées, libellés en minuscules, pas de flèches décoratives.
- Les variables CSS sont regroupées dans le bloc « Direction « mur végétal & néon » » de `index.html` (scopé à `#client`).

## Hub équipe : look « atelier de service » (décembre 2026)

Refonte visuelle du hub selon le skill UI/UX Pro Max (modèle « app shell » pour outil interne) :

- **iPad et ordinateur** : navigation en barre latérale verte « Hub Terrasse », onglet actif marqué en or néon.
- **Téléphone** : barre du bas pleine largeur, plate, zones de toucher de 48 px minimum.
- **Chiffres clés** du service (réservations, couverts, tables et places libres) regroupés dans un seul bandeau.
- Mêmes typographies que le site client (Gloock + Schibsted Grotesk), libellés en minuscules, pas d'ombres, focus clavier visible, mouvements réduits si l'appareil le demande.
- Badges : vert pour « Confirmée », « Juste » et les tables attribuées ; or pour ce qui attend une action.
