-- Semantic "More Like This" RPC using document chunk centroid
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
    SELECT AVG(embedding) AS centroid
    FROM public.object_embeddings
    WHERE user_id = auth.uid()
      AND object_id = target_object_id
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
    CROSS JOIN target_centroid tc
    WHERE tc.centroid IS NOT NULL
      AND oe.user_id = auth.uid()
      AND oe.object_id <> target_object_id
      AND oe.object_type = ANY(filter_types)
      AND (1 - (oe.embedding <=> tc.centroid)) >= min_similarity
  )
  SELECT
    object_id,
    object_type,
    chunk_text,
    similarity
  FROM ranked_neighbors
  WHERE chunk_rank = 1
  ORDER BY similarity DESC
  LIMIT match_count;
$$;
