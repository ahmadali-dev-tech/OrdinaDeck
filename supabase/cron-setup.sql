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
    url := 'https://twigylbxeywwszjsvykn.supabase.co/functions/v1/poll-whatsapp-agents',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer a16878b0742087539fbf5c1971ffa3f4d3c468f5ab09d3da9eb3f8dc6b32db7f'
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
    url := 'https://twigylbxeywwszjsvykn.supabase.co/functions/v1/process-scheduled-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer a16878b0742087539fbf5c1971ffa3f4d3c468f5ab09d3da9eb3f8dc6b32db7f'
    ),
    body := '{}'::jsonb
  );
  $$
);
