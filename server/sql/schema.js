/**
 * BidPilot relational schema.
 *
 * Written in a dialect that runs unchanged on both embedded SQLite (local /
 * preview mode) and Supabase PostgreSQL (production mode):
 *   - ids are application generated UUID strings (TEXT)
 *   - timestamps are ISO-8601 strings (TEXT, sortable)
 *   - booleans are 0/1 integers
 *   - structured data is JSON encoded TEXT
 *
 * The Supabase equivalent with Row Level Security lives in
 * supabase/migrations/0001_init.sql.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT,
  full_name TEXT NOT NULL,
  job_title TEXT,
  phone TEXT,
  timezone TEXT DEFAULT 'UTC',
  locale TEXT DEFAULT 'en',
  auth_provider TEXT DEFAULT 'local',
  provider_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users (lower(email));

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_sessions_token ON sessions (token_hash);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_resets_token ON password_resets (token_hash);

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT,
  country TEXT,
  currency TEXT DEFAULT 'USD',
  timezone TEXT DEFAULT 'UTC',
  date_format TEXT DEFAULT 'DD/MM/YYYY',
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  region TEXT,
  postal_code TEXT,
  phone TEXT,
  website TEXT,
  tax_id TEXT,
  registration_number TEXT,
  logo_file_id TEXT,
  plan TEXT DEFAULT 'free',
  subscription_status TEXT DEFAULT 'active',
  custom_fields TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  status TEXT NOT NULL DEFAULT 'active',
  invite_token_hash TEXT,
  invited_by TEXT,
  created_at TEXT NOT NULL,
  accepted_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_memberships_workspace ON memberships (workspace_id);
CREATE INDEX IF NOT EXISTS ix_memberships_user ON memberships (user_id);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT,
  size INTEGER DEFAULT 0,
  storage TEXT NOT NULL DEFAULT 'local',
  storage_key TEXT NOT NULL,
  uploaded_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_files_workspace ON files (workspace_id);

CREATE TABLE IF NOT EXISTS knowledge_items (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Company overview',
  tags TEXT,
  file_id TEXT,
  owner_id TEXT,
  review_status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  last_verified_at TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  source_proposal_id TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_knowledge_workspace ON knowledge_items (workspace_id);

CREATE TABLE IF NOT EXISTS knowledge_versions (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  title TEXT NOT NULL,
  content TEXT,
  changed_by TEXT,
  change_note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_kversions_item ON knowledge_versions (item_id);

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  title TEXT NOT NULL,
  client_organisation TEXT NOT NULL,
  reference TEXT,
  opportunity_description TEXT,
  deadline TEXT,
  estimated_value REAL,
  currency TEXT DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'draft',
  owner_id TEXT,
  submission_method TEXT,
  notes TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_proposals_workspace ON proposals (workspace_id);

CREATE TABLE IF NOT EXISTS proposal_members (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_pmembers_proposal ON proposal_members (proposal_id);

CREATE TABLE IF NOT EXISTS proposal_documents (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  file_id TEXT,
  name TEXT,
  doc_type TEXT NOT NULL DEFAULT 'rfp',
  extraction_status TEXT NOT NULL DEFAULT 'pending',
  extracted_text TEXT,
  extraction_result TEXT,
  confirmed INTEGER NOT NULL DEFAULT 0,
  uploaded_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_pdocs_proposal ON proposal_documents (proposal_id);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  section TEXT,
  prompt TEXT NOT NULL,
  guidance TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  answer TEXT,
  answer_status TEXT NOT NULL DEFAULT 'missing',
  suggestion_source TEXT,
  sources TEXT,
  missing_information TEXT,
  assigned_to TEXT,
  reviewer_id TEXT,
  reviewed_at TEXT,
  is_mandatory INTEGER NOT NULL DEFAULT 0,
  word_limit INTEGER,
  knowledge_item_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_questions_proposal ON questions (proposal_id);

CREATE TABLE IF NOT EXISTS requirements (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  mandatory INTEGER NOT NULL DEFAULT 1,
  responsible_id TEXT,
  status TEXT NOT NULL DEFAULT 'not_started',
  evidence_file_id TEXT,
  reviewer_notes TEXT,
  due_date TEXT,
  category TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_requirements_proposal ON requirements (proposal_id);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  proposal_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  type TEXT NOT NULL DEFAULT 'task',
  assigned_to TEXT,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'normal',
  completed_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_tasks_workspace ON tasks (workspace_id);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  type TEXT NOT NULL DEFAULT 'info',
  link TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications (user_id);

CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  summary TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_activity_workspace ON activity_log (workspace_id);
`
