-- OrdinaDeck: Full Supabase sync & client-portal RPCs for:
--   - Capacity planner & portfolio preferences
--   - Contract portal fetch & e-sign RPCs
--   - Public testimonial submission & portfolio fetch RPCs

alter table public.user_preferences
  add column if not exists weekly_capacity_hours numeric(6,2) not null default 40,
  add column if not exists portfolio_headline text not null default 'Client Reviews & Selected Work',
  add column if not exists portfolio_bio text not null default 'Verified feedback from clients we have worked with.',
  add column if not exists portfolio_public_enabled boolean not null default true;

alter table public.order_scopes
  add column if not exists estimated_hours numeric(8,2) not null default 6;

-- 1. Public fetch of a single contract by its unguessable share_token
create or replace function public.get_shared_contract(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.contracts%rowtype;
  v_ws text;
begin
  if p_token is null or char_length(btrim(p_token)) < 8 then
    return jsonb_build_object('found', false);
  end if;

  select * into v_c
    from public.contracts
   where share_token = btrim(p_token)
   limit 1;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(nullif(display_name, ''), 'OrdinaDeck Workspace')
    into v_ws
    from public.profiles
   where id = v_c.user_id;

  return jsonb_build_object(
    'found', true,
    'id', v_c.id,
    'number', 'CT-' || replace(to_char(v_c.created_at, 'YYYY-MM'), '-', '') || '-' || upper(left(v_c.id, 4)),
    'title', v_c.title,
    'client', v_c.client_name,
    'workspaceName', coalesce(v_ws, 'OrdinaDeck Workspace'),
    'templateName', v_c.template_name,
    'scope', v_c.scope,
    'paymentTerms', v_c.payment_terms,
    'includedRevisions', v_c.included_revisions,
    'amount', v_c.total_amount,
    'currency', v_c.currency,
    'contractBody', v_c.body,
    'status', v_c.status,
    'date', to_char(v_c.created_at, 'YYYY-MM-DD'),
    'shareToken', v_c.share_token,
    'signedByName', v_c.signed_by_name,
    'signedByEmail', v_c.signed_by_email,
    'signedSignatureData', v_c.signed_signature_data,
    'signedAt', v_c.signed_at
  );
end;
$$;

-- 2. Client e-signs a shared contract
create or replace function public.sign_shared_contract(
  p_token text,
  p_name text,
  p_email text default null,
  p_signature_data text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.contracts%rowtype;
  v_now timestamptz := now();
begin
  if p_token is null or char_length(btrim(p_token)) < 8 then
    return jsonb_build_object('ok', false, 'error', 'Invalid contract link.');
  end if;
  if p_name is null or char_length(btrim(p_name)) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Please enter your full name.');
  end if;

  select * into v_c
    from public.contracts
   where share_token = btrim(p_token)
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Contract not found.');
  end if;

  if v_c.status = 'signed' then
    return jsonb_build_object(
      'ok', true,
      'alreadySigned', true,
      'signedByName', v_c.signed_by_name,
      'signedAt', v_c.signed_at
    );
  end if;

  update public.contracts
     set status = 'signed',
         signed_by_name = left(btrim(p_name), 120),
         signed_by_email = nullif(left(btrim(coalesce(p_email, '')), 180), ''),
         signed_signature_data = case when p_signature_data is not null and char_length(p_signature_data) < 200000 then p_signature_data else null end,
         signed_at = v_now
   where id = v_c.id;

  return jsonb_build_object(
    'ok', true,
    'alreadySigned', false,
    'signedByName', left(btrim(p_name), 120),
    'signedAt', v_now
  );
end;
$$;

-- 3. Public review submission tied to a valid order_id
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
  v_id text;
begin
  if p_order_id is null or char_length(btrim(p_order_id)) < 4 then
    return jsonb_build_object('ok', false, 'error', 'Missing order reference.');
  end if;
  if p_quote is null or char_length(btrim(p_quote)) < 3 then
    return jsonb_build_object('ok', false, 'error', 'Please enter your review text.');
  end if;

  select user_id into v_user_id
    from public.orders
   where id::text = btrim(p_order_id)
   limit 1;

  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'Order not found.');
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
end;
$$;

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

revoke all on function public.get_shared_contract(text) from public;
revoke all on function public.sign_shared_contract(text, text, text, text) from public;
revoke all on function public.submit_public_testimonial(text, text, text, text, integer, text) from public;
revoke all on function public.get_public_portfolio(uuid) from public;

grant execute on function public.get_shared_contract(text) to anon, authenticated;
grant execute on function public.sign_shared_contract(text, text, text, text) to anon, authenticated;
grant execute on function public.submit_public_testimonial(text, text, text, text, integer, text) to anon, authenticated;
grant execute on function public.get_public_portfolio(uuid) to anon, authenticated;
