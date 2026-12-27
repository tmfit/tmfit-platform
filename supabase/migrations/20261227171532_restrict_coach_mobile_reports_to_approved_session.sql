-- Device enrollment is an explicit administrator action, not an automatic migration on a fresh instance.
ALTER TABLE public.coach_mobile_links ADD COLUMN IF NOT EXISTS authorized_session_id uuid REFERENCES auth.sessions(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.coach_mobile_links.authorized_session_id IS 'Approved mobile report login session; null denies mobile report access. Admin-only.';
