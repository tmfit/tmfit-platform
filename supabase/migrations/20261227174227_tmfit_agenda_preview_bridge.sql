CREATE TABLE IF NOT EXISTS public.tmfit_agenda_preview (
  client_id bigint PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  secret_hash text NOT NULL UNIQUE CHECK(length(secret_hash)=64),
  revision bigint NOT NULL DEFAULT -1,
  appointments jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(appointments)='array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tmfit_agenda_preview ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tmfit_agenda_preview FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.tmfit_agenda_preview TO service_role;
