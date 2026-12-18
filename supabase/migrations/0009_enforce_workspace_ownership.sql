CREATE OR REPLACE FUNCTION public.enforce_workspace_object_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'edges' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.objects o
      WHERE o.id = NEW.source_id
        AND o.user_id = NEW.user_id
    ) OR NOT EXISTS (
      SELECT 1
      FROM public.objects o
      WHERE o.id = NEW.target_id
        AND o.user_id = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'Edge endpoints must belong to the edge owner'
        USING ERRCODE = '23503';
    END IF;
  ELSIF TG_TABLE_NAME = 'time_blocks' AND NEW.task_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.objects o
      WHERE o.id = NEW.task_id
        AND o.user_id = NEW.user_id
        AND o.type = 'task'
    ) THEN
      RAISE EXCEPTION 'Time block task must belong to the time block owner'
        USING ERRCODE = '23503';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM public.objects o
      WHERE o.id = NEW.object_id
        AND o.user_id = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'Referenced object must belong to the row owner'
        USING ERRCODE = '23503';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER edges_enforce_workspace_ownership
  BEFORE INSERT OR UPDATE OF user_id, source_id, target_id
  ON public.edges
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_workspace_object_ownership();

CREATE TRIGGER time_blocks_enforce_workspace_ownership
  BEFORE INSERT OR UPDATE OF user_id, task_id
  ON public.time_blocks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_workspace_object_ownership();

CREATE TRIGGER crdt_documents_enforce_workspace_ownership
  BEFORE INSERT OR UPDATE OF user_id, object_id
  ON public.crdt_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_workspace_object_ownership();

CREATE TRIGGER object_embeddings_enforce_workspace_ownership
  BEFORE INSERT OR UPDATE OF user_id, object_id
  ON public.object_embeddings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_workspace_object_ownership();
