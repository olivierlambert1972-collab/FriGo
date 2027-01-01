-- À exécuter une fois, après avoir déployé la fonction « rappels ». Remplacer les deux valeurs entre crochets.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('[secret choisi]', 'rappels_secret');
select cron.schedule('rappels', '*/10 * * * *', $$
  select net.http_post('https://[projet].supabase.co/functions/v1/rappels',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'rappels_secret')))
$$);
select cron.schedule('menage-envois', '0 3 * * *', $$ delete from public.envois where le < now() - interval '30 days' $$);
