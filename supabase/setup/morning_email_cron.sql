-- Go-live: the job that sends the morning email (PRD §11.2, DB.md §7).
-- Run once by the owner in the Supabase SQL editor, when the app has its live
-- address. Needs supabase/migrations/20261214130000_morning_email.sql.
--
-- Fill in the two values below in the SQL editor only. NEVER save the real
-- secret in this file.
--   v_app_url      the live address, the same as APP_URL in Vercel
--   v_cron_secret  the same as CRON_SECRET in Vercel
--
-- It can be run again, for example after the secret has changed: the values and
-- the job are replaced.
--
-- The job runs at :00 and :15 of every hour. The route sends to everyone whose
-- clock says 08:xx and who has no email of that day yet, so the second run only
-- catches what failed in the first. (In the few timezones that are half an hour
-- off, like India, the email comes at 08:30.)
--
-- To stop it:  select cron.unschedule('morning-email');

do $$
declare
  v_app_url constant text := 'https://YOUR-LIVE-ADDRESS';
  v_cron_secret constant text := 'YOUR-CRON-SECRET';
  v_secret record;
  v_id uuid;
begin
  if v_app_url like '%YOUR-%' or v_cron_secret like '%YOUR-%' then
    raise exception 'Fill in v_app_url and v_cron_secret first';
  end if;
  if v_app_url !~ '^https://' then
    raise exception 'The address has to start with https://';
  end if;

  for v_secret in
    select * from (values
      ('app_url', rtrim(v_app_url, '/'), 'The app''s live address, for the cron jobs'),
      ('cron_secret', v_cron_secret, 'The bearer secret of the cron routes')
    ) s (name, value, description)
  loop
    select s.id into v_id from vault.secrets s where s.name = v_secret.name;
    if v_id is null then
      perform vault.create_secret(v_secret.value, v_secret.name, v_secret.description);
    else
      perform vault.update_secret(v_id, v_secret.value);
    end if;
  end loop;
end $$;

-- The job reads both values from Vault when it runs, so neither is in cron.job.
select cron.schedule(
  'morning-email',
  '0,15 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url') || '/api/cron/morning-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 60000
  )
  $$
);

-- One row: the job, active.
select jobname, schedule, active from cron.job where jobname = 'morning-email';

-- After the next full hour, to see how it went (the answer holds only numbers and
-- error codes; pg_net keeps it for 6 hours):
--   select status, return_message, start_time from cron.job_run_details
--     where jobid = (select jobid from cron.job where jobname = 'morning-email') order by start_time desc limit 5;
--   select status_code, content, error_msg, created from net._http_response order by created desc limit 5;
