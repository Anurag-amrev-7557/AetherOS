-- 1. Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- 2. Chunked Embeddings Table for Notes, Vault Bookmarks & Highlights
CREATE TABLE IF NOT EXISTS public.object_embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  object_id UUID NOT NULL REFERENCES public.objects(id) ON DELETE CASCADE,
  object_type TEXT NOT NULL, -- 'note' | 'bookmark' | 'highlight'
  chunk_index INTEGER NOT NULL DEFAULT 0,
  chunk_text TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  embedding extensions.vector(1536) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (object_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_object_embeddings_user_type
  ON public.object_embeddings(user_id, object_type);

CREATE INDEX IF NOT EXISTS idx_object_embeddings_object_id
  ON public.object_embeddings(object_id);

-- HNSW index for fast approximate nearest-neighbor cosine search
CREATE INDEX IF NOT EXISTS idx_object_embeddings_hnsw
  ON public.object_embeddings
  USING hnsw (embedding extensions.vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- 3. Row-Level Security
ALTER TABLE public.object_embeddings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own object_embeddings" ON public.object_embeddings;
CREATE POLICY "Users manage own object_embeddings"
  ON public.object_embeddings
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 4. Semantic Search RPC (Deduplicated to Best Chunk per Object)
CREATE OR REPLACE FUNCTION public.match_object_embeddings(
  query_embedding extensions.vector(1536),
  match_count INTEGER DEFAULT 20,
  filter_types TEXT[] DEFAULT ARRAY['note', 'bookmark', 'highlight'],
  min_similarity FLOAT DEFAULT 0.25
)
RETURNS TABLE (
  object_id UUID,
  object_type TEXT,
  chunk_text TEXT,
  similarity FLOAT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  WITH ranked_chunks AS (
    SELECT
      oe.object_id,
      oe.object_type,
      oe.chunk_text,
      1 - (oe.embedding <=> query_embedding) AS similarity,
      ROW_NUMBER() OVER (
        PARTITION BY oe.object_id
        ORDER BY oe.embedding <=> query_embedding ASC
      ) AS chunk_rank
    FROM public.object_embeddings oe
    WHERE oe.user_id = auth.uid()
      AND oe.object_type = ANY(filter_types)
      AND (1 - (oe.embedding <=> query_embedding)) >= min_similarity
  )
  SELECT
    object_id,
    object_type,
    chunk_text,
    similarity
  FROM ranked_chunks
  WHERE chunk_rank = 1
  ORDER BY similarity DESC
  LIMIT match_count;
$$;
