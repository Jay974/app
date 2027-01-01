-- Rappels : appelle l'app toutes les 15 minutes.
-- Avant Run, remplace les deux valeurs en MAJUSCULES. Ne remets jamais ce fichier rempli dans Git.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('VOTRE_CRON_SECRET', 'cron_secret');

select cron.schedule('rappels', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://VOTRE_DOMAINE/api/cron/rappels',
    headers := jsonb_build_object('Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
  );
$$);
