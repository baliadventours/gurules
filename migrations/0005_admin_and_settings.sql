-- Migration 0005: Admin accounts, admin sessions, runtime app settings, and admin_adjust coin ledger type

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

-- Widen coin_transactions type CHECK constraint to include 'admin_adjust'
CREATE TABLE IF NOT EXISTS coin_transactions_v3 (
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

INSERT OR IGNORE INTO coin_transactions_v3 (
  id, student_id, type, amount, balance_after, description,
  package_id, payment_method, price_idr, is_sandbox, created_at
)
SELECT
  id, student_id, type, amount, balance_after, description,
  package_id, payment_method, price_idr, is_sandbox, created_at
FROM coin_transactions;

DROP TABLE IF EXISTS coin_transactions;
ALTER TABLE coin_transactions_v3 RENAME TO coin_transactions;

CREATE INDEX IF NOT EXISTS idx_coin_tx_student_created
  ON coin_transactions (student_id, created_at DESC);
