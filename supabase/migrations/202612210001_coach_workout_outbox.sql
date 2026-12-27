-- TMFIT coach notifications. No historical backfill.
-- Only devices explicitly registered for coach notifications may receive them.
create table if not exists public.coach_push_devices (
  subscription_id bigint primary key references public.push_subscriptions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  activated_at timestamptz not null default now()
);
alter table public.coach_push_devices enable row level security;
revoke all on public.coach_push_devices from public, anon, authenticated;
grant select,insert,update,delete on public.coach_push_devices to service_role;
create index if not exists coach_push_devices_user_idx on public.coach_push_devices(user_id) where enabled;

create table if not exists public.coach_workout_outbox (
  session_id uuid primary key references public.workout_sessions(id) on delete cascade,
  professional_id uuid not null,
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz,
  delivered_ids text[] not null default '{}'
);
alter table public.coach_workout_outbox enable row level security;
revoke all on public.coach_workout_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.coach_workout_outbox to service_role;
create index if not exists coach_workout_outbox_pending_idx on public.coach_workout_outbox(next_attempt_at) where sent_at is null;

create or replace function public.enqueue_coach_workout_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not (coalesce(new.status::text, '') = 'completed' or new.completed_at is not null) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if coalesce(old.status::text, '') = 'completed' or old.completed_at is not null then
      return new;
    end if;
  end if;
  insert into public.coach_workout_outbox(session_id, professional_id)
    select new.id, c.professional_id from public.clients c
    where c.id = new.client_id and c.professional_id is not null
      and exists (
        select 1 from public.coach_mobile_links l
        join public.coach_push_devices d on d.user_id=l.user_id and d.enabled
        where l.professional_id=c.professional_id and l.enabled
      )
    on conflict(session_id) do nothing;
  return new;
exception when others then
  -- Push is not allowed to prevent the critical workout save.
  raise warning 'TMFIT unable to enqueue workout notification: %', sqlstate;
  return new;
end;
$$;
revoke all on function public.enqueue_coach_workout_notification() from public, anon, authenticated;
drop trigger if exists tmfit_enqueue_coach_workout on public.workout_sessions;
create trigger tmfit_enqueue_coach_workout
after insert or update of status, completed_at on public.workout_sessions
for each row execute function public.enqueue_coach_workout_notification();
