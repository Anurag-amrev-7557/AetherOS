-- 1. Ensure crdt_documents supports state_vector upserts & RLS scoped to owner
ALTER TABLE public.crdt_documents
  ADD COLUMN IF NOT EXISTS state_vector BYTEA;

CREATE UNIQUE INDEX IF NOT EXISTS idx_crdt_documents_user_object
  ON public.crdt_documents (user_id, object_id);

ALTER TABLE public.crdt_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own crdt_documents" ON public.crdt_documents;
CREATE POLICY "Users manage own crdt_documents"
  ON public.crdt_documents
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. Restrict Private Realtime Broadcast Channels to the Owning User
-- Channel topic format: yjs-doc:<user_id>:<object_id>
DROP POLICY IF EXISTS "Users can broadcast on own yjs channels" ON realtime.messages;
CREATE POLICY "Users can broadcast on own yjs channels"
  ON realtime.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    realtime.topic() LIKE ('yjs-doc:' || auth.uid()::text || ':%')
  );

DROP POLICY IF EXISTS "Users can receive from own yjs channels" ON realtime.messages;
CREATE POLICY "Users can receive from own yjs channels"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    realtime.topic() LIKE ('yjs-doc:' || auth.uid()::text || ':%')
  );
