-- OrdinaDeck: Private reviewer email, duplicate email block, and client edit/delete RPCs.
-- Deleting a review (by owner or client) removes the row so the order and email can review again.

alter table public.testimonials
  add column if not exists client_email text,
  add column if not exists edit_token text;

-- Prevent duplicate active review from the same email on the same order
create unique index if not exists testimonials_order_email_uidx
  on public.testimonials (order_id, lower(client_email))
  where order_id is not null and client_email is not null;

-- Update submit_public_testimonial to require/store private email + return secret editToken
create or replace function public.submit_public_testimonial(
  p_order_id text,
  p_client_name text,
  p_company text default null,
  p_project_title text default 'Client Project',
  p_rating integer default 5,
  p_quote text default '',
  p_client_email text default null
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
  v_email text;
  v_edit_token text;
begin
  if p_order_id is null or char_length(btrim(p_order_id)) < 4 then
    return jsonb_build_object('ok', false, 'error', 'Missing order reference.');
  end if;
  if p_quote is null or char_length(btrim(p_quote)) < 3 then
    return jsonb_build_object('ok', false, 'error', 'Please enter your review text.');
  end if;

  v_email := nullif(lower(btrim(coalesce(p_client_email, ''))), '');
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', 'Please enter a valid email address.');
  end if;

  if exists (select 1 from public.testimonials where order_id = btrim(p_order_id)) then
    return jsonb_build_object(
      'ok', false,
      'alreadyReviewed', true,
      'error', 'A review has already been submitted for this order.'
    );
  end if;

  if v_email is not null and exists (
    select 1 from public.testimonials
     where order_id = btrim(p_order_id)
       and lower(coalesce(client_email, '')) = v_email
  ) then
    return jsonb_build_object(
      'ok', false,
      'alreadyReviewed', true,
      'error', 'This email has already submitted a review for this order.'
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
  v_edit_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into public.testimonials (
    id, user_id, order_id, client_name, client_email, company, project_title, rating, quote, approved, edit_token
  ) values (
    v_id,
    v_user_id,
    btrim(p_order_id),
    left(coalesce(nullif(btrim(p_client_name), ''), 'Client'), 120),
    left(v_email, 200),
    nullif(left(btrim(coalesce(p_company, '')), 120), ''),
    left(coalesce(nullif(btrim(p_project_title), ''), 'Client Project'), 160),
    greatest(1, least(5, coalesce(p_rating, 5))),
    left(btrim(p_quote), 2000),
    true,
    v_edit_token
  );

  return jsonb_build_object('ok', true, 'id', v_id, 'editToken', v_edit_token);
exception
  when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'alreadyReviewed', true,
      'error', 'A review has already been submitted for this order or email.'
    );
end;
$$;

-- Client edit own review (requires secret edit_token returned on submit)
create or replace function public.update_public_testimonial(
  p_id text,
  p_edit_token text,
  p_client_name text,
  p_company text default null,
  p_rating integer default 5,
  p_quote text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated integer := 0;
begin
  if coalesce(btrim(p_id), '') = '' or coalesce(btrim(p_edit_token), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Missing edit credentials.');
  end if;
  if p_quote is null or char_length(btrim(p_quote)) < 3 then
    return jsonb_build_object('ok', false, 'error', 'Please enter your review text.');
  end if;

  update public.testimonials
     set client_name = left(coalesce(nullif(btrim(p_client_name), ''), client_name), 120),
         company = nullif(left(btrim(coalesce(p_company, '')), 120), ''),
         rating = greatest(1, least(5, coalesce(p_rating, rating))),
         quote = left(btrim(p_quote), 2000)
   where id = btrim(p_id)
     and edit_token = btrim(p_edit_token);

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    return jsonb_build_object('ok', false, 'error', 'Review not found or edit link expired.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Client delete own review (frees order_id + email to review again)
create or replace function public.delete_public_testimonial(
  p_id text,
  p_edit_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  if coalesce(btrim(p_id), '') = '' or coalesce(btrim(p_edit_token), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Missing delete credentials.');
  end if;

  delete from public.testimonials
   where id = btrim(p_id)
     and edit_token = btrim(p_edit_token);

  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    return jsonb_build_object('ok', false, 'error', 'Review not found or delete link expired.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.submit_public_testimonial(text, text, text, text, integer, text, text) from public;
revoke all on function public.update_public_testimonial(text, text, text, text, integer, text) from public;
revoke all on function public.delete_public_testimonial(text, text) from public;

grant execute on function public.submit_public_testimonial(text, text, text, text, integer, text, text) to anon, authenticated;
grant execute on function public.update_public_testimonial(text, text, text, text, integer, text) to anon, authenticated;
grant execute on function public.delete_public_testimonial(text, text) to anon, authenticated;
