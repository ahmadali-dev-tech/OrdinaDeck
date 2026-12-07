-- Run this ONCE in Supabase Dashboard -> SQL Editor
-- Replace <YOUR_PROJECT_REF> and <YOUR_CRON_SECRET> with your actual values.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 1. Poll WhatsApp Agents every 1 minute for incoming messages (zero external server needed)
select cron.schedule(
  'ordinadeck-poll-whatsapp-agents',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://fgyjnffhfiqjmbrgalwt.supabase.co/functions/v1/poll-whatsapp-agents',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer 164b83f008269d3e141a1acdc1a2b2eedde8013e3701df8228a63382230937b5'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- 2. Process scheduled WhatsApp reminders every 1 minute
select cron.schedule(
  'ordinadeck-process-whatsapp-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://fgyjnffhfiqjmbrgalwt.supabase.co/functions/v1/process-scheduled-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer 164b83f008269d3e141a1acdc1a2b2eedde8013e3701df8228a63382230937b5'
    ),
    body := '{}'::jsonb
  );
  $$
);
