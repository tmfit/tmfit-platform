CREATE TABLE public.tmfit_preview_workout_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 client_id bigint NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
 batch_key text NOT NULL,
 session_date date NOT NULL,
 title text NOT NULL,
 duration_minutes integer NOT NULL CHECK(duration_minutes > 0),
 UNIQUE(client_id,batch_key,session_date)
);
CREATE TABLE public.tmfit_preview_workout_sets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_id uuid NOT NULL REFERENCES public.tmfit_preview_workout_sessions(id) ON DELETE CASCADE,
 exercise_name text NOT NULL,
 exercise_order integer NOT NULL CHECK(exercise_order>0),
 set_number integer NOT NULL CHECK(set_number>0),
 load_kg numeric(8,2) NOT NULL CHECK(load_kg>=0),
 reps_done integer NOT NULL CHECK(reps_done>0),
 UNIQUE(session_id,exercise_order,set_number)
);
ALTER TABLE public.tmfit_preview_workout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tmfit_preview_workout_sets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tmfit_preview_workout_sessions,public.tmfit_preview_workout_sets FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.tmfit_preview_workout_sessions,public.tmfit_preview_workout_sets TO service_role;
COMMENT ON TABLE public.tmfit_preview_workout_sessions IS 'Isolated simulated sessions for authorized Matteo preview. Never treated as real workout sessions.';
COMMENT ON TABLE public.tmfit_preview_workout_sets IS 'Simulated set history for preview only; not connected to the workout history/outbox.';
