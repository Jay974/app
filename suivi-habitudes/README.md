# Suivi d'habitudes (nom provisoire : Kairn)

Application vendable, indépendante du reste du dépôt. Chaque client a son espace : objectifs de l'année, pointage du jour, retard, séries, cairn de 12 pierres, journal, statistiques, rappels, paiement.

**Changer le nom :** tout est dans `lib/brand.ts` (nom, slogan, mentions légales à compléter). Les images sont dans `public/img` et `public/icons`.

## Mise en ligne (environ 45 minutes)

### 1. Supabase
1. Crée un **nouveau** projet, région Europe (Paris ou Francfort).
2. *SQL Editor* : colle `supabase/schema.sql`, puis **Run**.
3. *Authentication > URL Configuration* : **Site URL** = l'adresse de ton site (ex. `https://ton-domaine.fr`, sans `/` final).
4. *Authentication > Sign In / Providers > Email* : garde **Confirm email** et **Secure email change** activés, longueur minimale **10**.
5. *Authentication > Email Templates* : colle les fichiers de `supabase/emails` : `confirmation` dans « Confirm signup », `mot-de-passe` dans « Reset password », `changement-email` dans « Change email address ». **Sans cette étape, les liens des emails ne fonctionnent pas.**
6. *Authentication > SMTP* : branche un service d'envoi (Resend, Brevo…). L'envoi intégré de Supabase est réservé aux essais : tes clients ne recevraient pas leurs emails.
7. *Authentication > Rate Limits* : active **IP address forwarding**, sinon les limites de Supabase s'appliquent à tous tes clients ensemble.

### 2. Vercel
1. Importe le dépôt et règle **Root Directory** sur `suivi-habitudes`.
2. *Settings > Environment Variables* : ajoute les variables de `.env.example`. Pour Supabase : *Settings > API Keys*, clé `sb_publishable_…` et clé `sb_secret_…`. Marque les clés secrètes comme **Sensitive**.
3. Déploie. Tant que Stripe est vide, tout marche sauf l'achat.

Ne colle jamais une clé dans un fichier, un message ou une capture. Aucune variable ne doit commencer par `NEXT_PUBLIC_`.

### 3. Stripe (d'abord en mode test)
1. Crée le produit Premium et ses prix. Copie les identifiants `price_…` dans `STRIPE_PRICE_LIFETIME` (prix **ponctuel**, puisque le Premium se vend à vie). Laisse `STRIPE_PRICE_MONTHLY` et `STRIPE_PRICE_YEARLY` vides : l'app n'affiche que les prix remplis, avec le vrai montant.
2. *Webhooks* : ajoute `https://ton-domaine.fr/api/stripe/webhook` avec les événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded`. Copie le secret `whsec_…` dans `STRIPE_WEBHOOK_SECRET`.
3. *Settings > Billing > Customer portal* : active-le avec l'annulation.
4. Teste avec la carte `4242 4242 4242 4242`, puis refais ces étapes en mode réel.

### 4. Rappels (facultatif)
`npx web-push generate-vapid-keys`, remplis `VAPID_*` et `CRON_SECRET`, redéploie, puis lance `supabase/rappels.sql` après avoir remplacé les deux valeurs en majuscules.

## Sécurité en place
- **Espaces cloisonnés dans la base** (Row Level Security sur chaque table) : même une erreur dans l'app ne donne pas accès aux lignes d'un autre client.
- **Aucune clé dans le navigateur**, pas même la clé publique Supabase : tout passe par le serveur. Session en cookies `httpOnly`, illisibles par du JavaScript.
- Double authentification facultative, exigée aussi par la base une fois activée.
- Tentatives de connexion limitées, réponses qui ne disent pas si un email est client, mot de passe redemandé pour toute action sensible.
- Premium impossible à s'attribuer : seul un message signé par Stripe l'ouvre.
- CSP avec jeton unique, validation de chaque modification, `.env` ignoré par Git.

**Offrir le Premium à quelqu'un** (SQL Editor) :
`update public.entitlements set plan = 'premium', kind = 'gift' where user_id = (select id from auth.users where email = '...');`

## Développement
`npm install`, `cp .env.example .env.local`, `npm run dev`. Sans Supabase, `/demo` fonctionne quand même. `npm test` : les tests d'étanchéité demandent un Supabase **de test**, ils créent et suppriment des comptes.
