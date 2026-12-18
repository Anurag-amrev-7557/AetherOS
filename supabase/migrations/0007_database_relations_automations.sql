-- 1. Custom Property Definitions per Database
CREATE TABLE IF NOT EXISTS database_properties (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  database_id TEXT NOT NULL, -- 'vault' | 'people' | 'shelf' | 'cockpit' | <custom-db-uuid>
  name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'text' | 'number' | 'select' | 'status' | 'multi_select' | 'date' | 'checkbox' | 'url' | 'person' | 'relation' | 'rollup' | 'formula' | 'button' | 'id'
  config JSONB NOT NULL DEFAULT '{}',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_database_properties_db
  ON database_properties(user_id, database_id, position);

-- 2. Trigger-Action Automations per Database
CREATE TABLE IF NOT EXISTS database_automations (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  database_id TEXT NOT NULL,
  name TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  trigger_type TEXT NOT NULL, -- 'page_added' | 'property_edited' | 'button_clicked'
  trigger_config JSONB NOT NULL DEFAULT '{}',
  actions JSONB NOT NULL DEFAULT '[]',
  run_count INTEGER NOT NULL DEFAULT 0,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_database_automations_db
  ON database_automations(user_id, database_id);

ALTER TABLE database_properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE database_automations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own database_properties"
  ON database_properties FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own database_automations"
  ON database_automations FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
