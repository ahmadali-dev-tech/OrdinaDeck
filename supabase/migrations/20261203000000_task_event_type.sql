alter table public.tasks
  add column event_type text not null default 'General'
  check (char_length(btrim(event_type)) between 1 and 60);

update public.tasks set event_type = category;
