alter policy tmfit_personal_agenda_read on public.tmfit_integrated_appointments
using (
 category <> 3
 and (appointment_date > (now() at time zone 'Europe/Rome')::date
   or (appointment_date = (now() at time zone 'Europe/Rome')::date and end_time > (now() at time zone 'Europe/Rome')::time))
 and exists (select 1 from public.clients c where c.id = tmfit_integrated_appointments.client_id and c.professional_id = tmfit_integrated_appointments.professional_id and c.active = true and c.user_id = (select auth.uid()))
);
