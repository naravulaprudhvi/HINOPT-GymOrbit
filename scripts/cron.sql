-- Run manually in the target project after creating both Vault secrets.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('gymorbit-push','*/5 * * * *',$job$
select net.http_post(url := (select decrypted_secret from vault.decrypted_secrets where name='gymorbit_origin')||'/api/jobs',
headers := jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='gymorbit_cron_secret'),'Content-Type','application/json'),body := '{}'::jsonb);
$job$);
