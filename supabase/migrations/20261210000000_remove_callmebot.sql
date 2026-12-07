-- Remove deprecated CallMeBot API key column from user_preferences
alter table public.user_preferences
  drop column if exists callmebot_apikey;
