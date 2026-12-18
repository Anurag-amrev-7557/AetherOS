-- Remove table-level access so column grants can actually protect OAuth tokens.
REVOKE ALL ON TABLE public.calendar_integrations FROM anon, authenticated;
GRANT SELECT (user_id, provider, calendar_id, updated_at)
  ON TABLE public.calendar_integrations TO authenticated;

-- PostgreSQL can infer this full unique index for the worker's ON CONFLICT target.
DROP INDEX IF EXISTS public.idx_time_blocks_external_provider;
CREATE UNIQUE INDEX IF NOT EXISTS idx_time_blocks_external_provider
  ON public.time_blocks(user_id, external_provider_id);
