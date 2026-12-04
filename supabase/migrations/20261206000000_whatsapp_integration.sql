-- WhatsApp integration: user notification preferences + client WhatsApp phone

alter table public.user_preferences
  add column if not exists whatsapp_phone text not null default '' check (char_length(whatsapp_phone) <= 30),
  add column if not exists whatsapp_task_reminders boolean not null default true,
  add column if not exists whatsapp_renewal_alerts boolean not null default true,
  add column if not exists whatsapp_weekly_digest boolean not null default true;

alter table public.client_profiles
  add column if not exists phone text not null default '' check (char_length(phone) <= 30);

create index if not exists user_preferences_whatsapp_idx
  on public.user_preferences (whatsapp_phone)
  where whatsapp_phone <> '';
