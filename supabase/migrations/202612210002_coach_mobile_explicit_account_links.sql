create table if not exists public.coach_mobile_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  client_id bigint not null unique references public.clients(id) on delete cascade,
  professional_id uuid not null references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.coach_mobile_links enable row level security;
revoke all on public.coach_mobile_links from public, anon, authenticated;
grant select on public.coach_mobile_links to service_role;