-- Isolated pilot: existing agenda bridge and original encrypted archive remain unchanged.
create table if not exists public.tmfit_integrated_appointments (
 professional_id uuid not null references public.profiles(id),
 id text not null check(id ~ '^[A-Za-z0-9_-]{1,100}$'),
 client_id bigint references public.clients(id) on delete set null,
 title text not null check(length(btrim(title)) between 1 and 200),
 normalized_title text not null,
 appointment_date date not null check(appointment_date between date '1900-01-01' and date '2100-12-31'),
 start_time time not null,
 end_time time not null check(end_time > start_time),
 category smallint not null check(category between 0 and 3),
 updated_at timestamptz not null default now(),
 primary key(professional_id,id),
 unique(professional_id,appointment_date,start_time,end_time,normalized_title,category),
 check(category <> 3 or client_id is null)
);
create index if not exists tmfit_integrated_agenda_client_date on public.tmfit_integrated_appointments(client_id,appointment_date);
alter table public.tmfit_integrated_appointments enable row level security;
revoke all on public.tmfit_integrated_appointments from public, anon, authenticated;
grant select,insert,update,delete on public.tmfit_integrated_appointments to service_role;
