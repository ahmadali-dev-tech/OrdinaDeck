-- OrdinaDeck: Prevent duplicate/fake reviews — enforce 1 review per completed order_id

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
