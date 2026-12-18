-- 1. Dedicated PowerSync Replication Role
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'powersync_role') THEN
    -- Provision the login secret out of band after applying migrations.
    CREATE ROLE powersync_role WITH REPLICATION BYPASSRLS LOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO powersync_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO powersync_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO powersync_role;

-- 2. Extend time_blocks for Two-Way Google Calendar Sync
ALTER TABLE public.time_blocks
  ADD COLUMN IF NOT EXISTS external_provider_id TEXT,
  ADD COLUMN IF NOT EXISTS external_etag TEXT,
  ADD COLUMN IF NOT EXISTS external_calendar_id TEXT DEFAULT 'primary',
  ADD COLUMN IF NOT EXISTS sync_origin TEXT DEFAULT 'aether',
  ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_time_blocks_external_provider
  ON public.time_blocks(user_id, external_provider_id)
  WHERE external_provider_id IS NOT NULL;

-- 3. Server-Side Calendar OAuth & Incremental Sync State
CREATE TABLE IF NOT EXISTS public.calendar_integrations (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'google',
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  sync_token TEXT,
  watch_channel_id TEXT,
  watch_resource_id TEXT,
  watch_expiration TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.calendar_integrations ENABLE ROW LEVEL SECURITY;

-- Users can check connection status, but tokens are managed via worker service role
CREATE POLICY "Users can view own calendar integration status"
  ON public.calendar_integrations FOR SELECT
  USING (auth.uid() = user_id);

-- 4. Ensure PowerSync Publication Includes Synced Tables
DROP PUBLICATION IF EXISTS powersync;
CREATE PUBLICATION powersync FOR TABLE objects, edges, time_blocks;
