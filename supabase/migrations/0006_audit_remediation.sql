-- Audit remediation: make CRDT snapshots match application writes and tighten data invariants.

ALTER TABLE public.crdt_documents
  ALTER COLUMN state DROP NOT NULL;

ALTER TABLE public.time_blocks
  DROP CONSTRAINT IF EXISTS time_blocks_start_before_end,
  ADD CONSTRAINT time_blocks_start_before_end CHECK (start_at < end_at);

ALTER TABLE public.edges
  DROP CONSTRAINT IF EXISTS edges_relation_type_check,
  ADD CONSTRAINT edges_relation_type_check
    CHECK (relation_type IN (
      'mentions',
      'references',
      'derived_from',
      'canvas_node',
      'canvas_link',
      'highlight_of',
      'scheduled_for'
    ));

-- Calendar tokens are server secrets. Authenticated users may read status metadata,
-- but must never receive token columns through PostgREST.
REVOKE SELECT (access_token, refresh_token) ON public.calendar_integrations FROM authenticated;
REVOKE SELECT (access_token, refresh_token) ON public.calendar_integrations FROM anon;

CREATE UNIQUE INDEX IF NOT EXISTS idx_edges_unique_relation
  ON public.edges(source_id, target_id, relation_type);

