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
    JOIN public.objects o
      ON o.id = oe.object_id
     AND o.user_id = auth.uid()
     AND o.deleted_at IS NULL
     AND o.archived = false
    WHERE oe.user_id = auth.uid()
      AND oe.object_type = ANY(filter_types)
      AND (1 - (oe.embedding <=> query_embedding)) >= min_similarity
  )
  SELECT object_id, object_type, chunk_text, similarity
  FROM ranked_chunks
  WHERE chunk_rank = 1
  ORDER BY similarity DESC
  LIMIT match_count;
$$;

CREATE OR REPLACE FUNCTION public.match_related_objects(
  target_object_id UUID,
  match_count INTEGER DEFAULT 8,
  filter_types TEXT[] DEFAULT ARRAY['note', 'bookmark', 'highlight'],
  min_similarity FLOAT DEFAULT 0.30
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
  WITH target_centroid AS (
    SELECT AVG(oe.embedding) AS centroid
    FROM public.object_embeddings oe
    JOIN public.objects target
      ON target.id = oe.object_id
     AND target.user_id = auth.uid()
     AND target.deleted_at IS NULL
     AND target.archived = false
    WHERE oe.user_id = auth.uid()
      AND oe.object_id = target_object_id
  ),
  ranked_neighbors AS (
    SELECT
      oe.object_id,
      oe.object_type,
      oe.chunk_text,
      1 - (oe.embedding <=> tc.centroid) AS similarity,
      ROW_NUMBER() OVER (
        PARTITION BY oe.object_id
        ORDER BY oe.embedding <=> tc.centroid ASC
      ) AS chunk_rank
    FROM public.object_embeddings oe
    JOIN public.objects o
      ON o.id = oe.object_id
     AND o.user_id = auth.uid()
     AND o.deleted_at IS NULL
     AND o.archived = false
    CROSS JOIN target_centroid tc
    WHERE tc.centroid IS NOT NULL
      AND oe.user_id = auth.uid()
      AND oe.object_id <> target_object_id
      AND oe.object_type = ANY(filter_types)
      AND (1 - (oe.embedding <=> tc.centroid)) >= min_similarity
  )
  SELECT object_id, object_type, chunk_text, similarity
  FROM ranked_neighbors
  WHERE chunk_rank = 1
  ORDER BY similarity DESC
  LIMIT match_count;
$$;
