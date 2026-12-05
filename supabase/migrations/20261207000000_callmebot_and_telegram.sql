-- Add CallMeBot (personal WhatsApp) and Telegram Bot preferences

alter table public.user_preferences
  add column if not exists callmebot_apikey text not null default '' check (char_length(callmebot_apikey) <= 80),
  add column if not exists telegram_chat_id text not null default '' check (char_length(telegram_chat_id) <= 40),
  add column if not exists telegram_enabled boolean not null default true;

create index if not exists user_preferences_telegram_idx
  on public.user_preferences (telegram_chat_id)
  where telegram_chat_id <> '';
