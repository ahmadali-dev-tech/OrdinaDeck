-- OrdinaDeck: Performance indexes for high-traffic queries (idempotent)

create index if not exists leads_user_created_idx
  on public.leads (user_id, created_at desc);

create index if not exists contracts_user_created_idx
  on public.contracts (user_id, created_at desc);

create index if not exists quotes_user_created_idx
  on public.quotes (user_id, created_at desc);

create index if not exists order_revisions_user_order_idx
  on public.order_revisions (user_id, order_id, created_at asc);

create index if not exists testimonials_user_approved_idx
  on public.testimonials (user_id, approved, created_at desc);

create index if not exists subcontractor_payouts_user_order_idx
  on public.subcontractor_payouts (user_id, order_id);

create index if not exists team_members_user_created_idx
  on public.team_members (user_id, created_at desc);
