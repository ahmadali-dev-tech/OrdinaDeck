-- Repair client reviews: table, permissions and public functions. Safe to run again.
create table if not exists public.testimonials (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text,
  client_name text not null,
  company text,
  project_title text not null default 'Client Project',
  rating integer not null default 5 check (rating between 1 and 5),
  quote text not null,
  approved boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.testimonials enable row level security;
drop policy if exists "testimonials_owner" on public.testimonials;
create policy "testimonials_owner" on public.testimonials for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table public.user_preferences
  add column if not exists portfolio_headline text,
  add column if not exists portfolio_bio text,
  add column if not exists portfolio_public_enabled boolean default true;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.testimonials to authenticated;

-- 1. Keep earliest review if any duplicate order_id rows already exist
delete from public.testimonials t
 using (
   select id,
          row_number() over (partition by order_id order by created_at asc) as rn
     from public.testimonials
    where order_id is not null
 ) d
 where t.id = d.id
   and d.rn > 1;

-- 2. Partial unique index enforcing 1 review per order_id
create unique index if not exists testimonials_order_id_uidx
  on public.testimonials (order_id)
  where order_id is not null;

-- 3. Public RPC to check whether an order has already been reviewed
create or replace function public.check_order_reviewed(p_order_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exists boolean := false;
begin
  if p_order_id is null or char_length(btrim(p_order_id)) < 4 then
    return jsonb_build_object('reviewed', false);
  end if;

  select exists(
    select 1 from public.testimonials where order_id = btrim(p_order_id)
  ) into v_exists;

  return jsonb_build_object('reviewed', v_exists);
end;
$$;

-- 4. Harden submit_public_testimonial to reject duplicate submissions for the same order_id
create or replace function public.submit_public_testimonial(
  p_order_id text,
  p_client_name text,
  p_company text default null,
  p_project_title text default 'Client Project',
  p_rating integer default 5,
  p_quote text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_status text;
  v_id text;
begin
  if p_order_id is null or char_length(btrim(p_order_id)) < 4 then
    return jsonb_build_object('ok', false, 'error', 'Missing order reference.');
  end if;
  if p_quote is null or char_length(btrim(p_quote)) < 3 then
    return jsonb_build_object('ok', false, 'error', 'Please enter your review text.');
  end if;

  if exists (select 1 from public.testimonials where order_id = btrim(p_order_id)) then
    return jsonb_build_object(
      'ok', false,
      'alreadyReviewed', true,
      'error', 'A review has already been submitted for this order.'
    );
  end if;

  select user_id, delivery_status into v_user_id, v_status
    from public.orders
   where id::text = btrim(p_order_id)
   limit 1;

  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'Order not found.');
  end if;

  if coalesce(v_status, '') <> 'completed' then
    return jsonb_build_object('ok', false, 'error', 'Reviews can only be submitted for completed orders.');
  end if;

  v_id := replace(gen_random_uuid()::text, '-', '');

  insert into public.testimonials (
    id, user_id, order_id, client_name, company, project_title, rating, quote, approved
  ) values (
    v_id,
    v_user_id,
    btrim(p_order_id),
    left(coalesce(nullif(btrim(p_client_name), ''), 'Client'), 120),
    nullif(left(btrim(coalesce(p_company, '')), 120), ''),
    left(coalesce(nullif(btrim(p_project_title), ''), 'Client Project'), 160),
    greatest(1, least(5, coalesce(p_rating, 5))),
    left(btrim(p_quote), 2000),
    true
  );

  return jsonb_build_object('ok', true, 'id', v_id);
exception
  when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'alreadyReviewed', true,
      'error', 'A review has already been submitted for this order.'
    );
end;
$$;

revoke all on function public.check_order_reviewed(text) from public;
revoke all on function public.submit_public_testimonial(text, text, text, text, integer, text) from public;
grant execute on function public.check_order_reviewed(text) to anon, authenticated;
grant execute on function public.submit_public_testimonial(text, text, text, text, integer, text) to anon, authenticated;

-- 4. Public read of approved portfolio testimonials
create or replace function public.get_public_portfolio(p_user_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := p_user_id;
  v_ws text := 'OrdinaDeck Studio';
  v_headline text := 'Client Reviews & Selected Work';
  v_bio text := 'Verified feedback from clients we have partnered with.';
  v_enabled boolean := true;
  v_completed integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    select user_id into v_uid
      from public.testimonials
     where approved = true
     order by created_at desc
     limit 1;
  end if;

  if v_uid is null then
    return jsonb_build_object(
      'found', false,
      'workspaceName', v_ws,
      'headline', v_headline,
      'bio', v_bio,
      'publicEnabled', v_enabled,
      'completedCount', 0,
      'testimonials', '[]'::jsonb
    );
  end if;

  select coalesce(nullif(display_name, ''), v_ws)
    into v_ws
    from public.profiles
   where id = v_uid;

  select
    coalesce(nullif(portfolio_headline, ''), v_headline),
    coalesce(nullif(portfolio_bio, ''), v_bio),
    coalesce(portfolio_public_enabled, true)
    into v_headline, v_bio, v_enabled
    from public.user_preferences
   where user_id = v_uid;

  select count(*)::integer into v_completed
    from public.orders
   where user_id = v_uid and delivery_status = 'completed';

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'orderId', t.order_id,
    'client', t.client_name,
    'company', t.company,
    'projectTitle', t.project_title,
    'rating', t.rating,
    'quote', t.quote,
    'approved', t.approved,
    'createdAt', t.created_at
  ) order by t.created_at desc), '[]'::jsonb)
    into v_items
    from public.testimonials t
   where t.user_id = v_uid and t.approved = true;

  return jsonb_build_object(
    'found', true,
    'workspaceName', coalesce(v_ws, 'OrdinaDeck Studio'),
    'headline', v_headline,
    'bio', v_bio,
    'publicEnabled', v_enabled,
    'completedCount', v_completed,
    'testimonials', v_items
  );
end;
$$;

revoke all on function public.get_public_portfolio(uuid) from public;
grant execute on function public.get_public_portfolio(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
