-- Email notification preferences (Resend integration)

alter table public.user_preferences
  add column if not exists email_notifications_enabled boolean not null default false,
  add column if not exists notification_email text not null default '' check (char_length(notification_email) <= 200),
  add column if not exists email_task_reminders boolean not null default true,
  add column if not exists email_renewal_alerts boolean not null default true,
  add column if not exists email_weekly_digest boolean not null default true;
