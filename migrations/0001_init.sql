-- PR Pintar — Cloudflare D1 SQLite Schema (Fresh Install)
-- Apply locally: npx wrangler d1 migrations apply pr-pintar-db --local
-- Apply remote:  npx wrangler d1 migrations apply pr-pintar-db --remote

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  whatsapp TEXT,
  password_hash TEXT,
  password_salt TEXT,
  grade_raw TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('SD', 'SMP', 'SMA', 'SMK')),
  fase TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  smk_major TEXT DEFAULT '',
  subjects_json TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 10 CHECK (coins >= 0),
  free_coins INTEGER NOT NULL DEFAULT 10 CHECK (free_coins >= 0),
  paid_coins INTEGER NOT NULL DEFAULT 0 CHECK (paid_coins >= 0),
  session_token_hash TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_students_session_hash
  ON students (session_token_hash);

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_whatsapp_unique
  ON students (whatsapp)
  WHERE whatsapp IS NOT NULL;

CREATE TABLE IF NOT EXISTS homework_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  input_mode TEXT NOT NULL CHECK (input_mode IN ('camera', 'upload', 'text')),
  question_text TEXT NOT NULL DEFAULT '',
  image_key TEXT,
  image_mime TEXT,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'done', 'error')),
  answer_json TEXT,
  followups_json TEXT NOT NULL DEFAULT '[]',
  model_used TEXT,
  coins_spent INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_homework_student_created
  ON homework_sessions (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_homework_image_key
  ON homework_sessions (image_key);

CREATE TABLE IF NOT EXISTS coin_transactions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('welcome_bonus', 'solve_spend', 'topup', 'refund', 'ad_reward', 'admin_adjust')),
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description TEXT NOT NULL,
  package_id TEXT,
  payment_method TEXT,
  price_idr INTEGER,
  is_sandbox INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_coin_tx_student_created
  ON coin_transactions (student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_orders (
  id TEXT PRIMARY KEY,
  partner_ref TEXT NOT NULL UNIQUE,
  external_ref TEXT,
  student_id TEXT NOT NULL,
  package_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  coins INTEGER NOT NULL CHECK (coins > 0),
  amount_idr INTEGER NOT NULL CHECK (amount_idr > 0),
  payment_method TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('binderpay', 'sandbox')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed')),
  qr_string TEXT,
  va_number TEXT,
  va_bank TEXT,
  payment_url TEXT,
  is_sandbox INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_student_created
  ON payment_orders (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_orders_external_ref
  ON payment_orders (external_ref);

CREATE TABLE IF NOT EXISTS ad_reward_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'claimed', 'expired')),
  reward_coins INTEGER NOT NULL CHECK (reward_coins > 0),
  day_key TEXT NOT NULL,
  provider_tx_id TEXT UNIQUE,
  started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  claimed_at TEXT,
  FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ad_rewards_student_day
  ON ad_reward_sessions (student_id, day_key, status);

CREATE TABLE IF NOT EXISTS admin_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  admin_name TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'db',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires
  ON admin_sessions (expires_at);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

