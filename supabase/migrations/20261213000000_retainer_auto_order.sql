-- Add auto_create_order flag to retainers so recurring order generation persists across reloads & devices
alter table public.retainers
  add column if not exists auto_create_order boolean not null default false;

-- Allow weekly_summary in whatsapp_reminders.reminder_type
alter table public.whatsapp_reminders
  drop constraint if exists whatsapp_reminders_reminder_type_check;

alter table public.whatsapp_reminders
  add constraint whatsapp_reminders_reminder_type_check
  check (reminder_type in ('daily_summary', 'weekly_summary', 'task_deadline', 'payment_due', 'subscription_renewal', 'custom'));

-- Existing duplicates (created before this guard existed) would make the unique index fail and roll back
-- this whole migration. Keep one order per retainer period (prefer paid, then oldest) and mark the extras
-- cancelled. Nothing is deleted, and cancelled orders are outside the index.
with ranked as (
  select id,
         row_number() over (
           partition by user_id, notes, due_date
           order by (payment_status = 'paid') desc, (payment_status = 'partial') desc, created_at asc, id
         ) as rn
  from public.orders
  where notes like 'Retainer ID:%' and due_date is not null and delivery_status <> 'cancelled'
)
update public.orders o
   set delivery_status = 'cancelled'
  from ranked r
 where o.id = r.id and r.rn > 1;

-- Prevent duplicate retainer orders across concurrent tabs/devices for the same retainer + due date
create unique index if not exists orders_retainer_due_uidx
  on public.orders (user_id, notes, due_date)
  where notes like 'Retainer ID:%' and due_date is not null and delivery_status <> 'cancelled';
