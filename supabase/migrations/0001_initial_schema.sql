-- Aether OS — Initial Polymorphic Object Graph Schema

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Unified Objects Table
CREATE TABLE IF NOT EXISTS public.objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('note', 'bookmark', 'person', 'task', 'shelf_item', 'canvas', 'highlight')),
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  properties JSONB NOT NULL DEFAULT '{}'::jsonb,
  pinned BOOLEAN NOT NULL DEFAULT false,
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_objects_user_id ON public.objects (user_id);
CREATE INDEX IF NOT EXISTS idx_objects_type ON public.objects (type);
CREATE INDEX IF NOT EXISTS idx_objects_updated_at ON public.objects (updated_at DESC);

-- 2. Unified Edges Table
CREATE TABLE IF NOT EXISTS public.edges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.objects(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES public.objects(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL CHECK (relation_type IN ('mentions', 'references', 'derived_from', 'canvas_node', 'canvas_link', 'highlight_of', 'scheduled_for')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_edges_user_id ON public.edges (user_id);
CREATE INDEX IF NOT EXISTS idx_edges_source_id ON public.edges (source_id);
CREATE INDEX IF NOT EXISTS idx_edges_target_id ON public.edges (target_id);

-- 3. CRDT Documents Table (for collaborative/rich-text Yjs snapshots)
CREATE TABLE IF NOT EXISTS public.crdt_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  object_id UUID NOT NULL REFERENCES public.objects(id) ON DELETE CASCADE,
  state BYTEA NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crdt_documents_user_id ON public.crdt_documents (user_id);
CREATE INDEX IF NOT EXISTS idx_crdt_documents_updated_at ON public.crdt_documents (updated_at DESC);

-- 4. Time Blocks Table (Cockpit scheduling)
CREATE TABLE IF NOT EXISTS public.time_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id UUID NULL REFERENCES public.objects(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_time_blocks_user_id ON public.time_blocks (user_id);
CREATE INDEX IF NOT EXISTS idx_time_blocks_updated_at ON public.time_blocks (updated_at DESC);

-- 5. Row-Level Security (RLS)
ALTER TABLE public.objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crdt_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_blocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "objects_owner_all"
  ON public.objects
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "edges_owner_all"
  ON public.edges
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "crdt_documents_owner_all"
  ON public.crdt_documents
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "time_blocks_owner_all"
  ON public.time_blocks
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. PowerSync Publication
CREATE PUBLICATION powersync FOR TABLE objects, edges, time_blocks;
