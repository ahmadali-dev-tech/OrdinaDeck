-- OrdinaDeck: Source platform & optional proof URL for manually added/imported reviews.
-- Client emails and edit_tokens remain strictly private and excluded from get_public_portfolio.

alter table public.testimonials
  add column if not exists source_platform text,
  add column if not exists source_url text;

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
    'sourcePlatform', t.source_platform,
    'sourceUrl', t.source_url,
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
