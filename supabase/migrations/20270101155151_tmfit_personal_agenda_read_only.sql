alter table public.tmfit_integrated_appointments enable row level security;
revoke all on public.tmfit_integrated_appointments from public, anon, authenticated;
grant select (id, appointment_date, start_time, end_time, category) on public.tmfit_integrated_appointments to authenticated;
create policy tmfit_personal_agenda_read on public.tmfit_integrated_appointments for select to authenticated
using (category <> 3 and exists (select 1 from public.clients c where c.id = tmfit_integrated_appointments.client_id and c.professional_id = tmfit_integrated_appointments.professional_id and c.active = true and c.user_id = (select auth.uid())));
