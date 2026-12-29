-- Incremental migration for existing PR Pintar D1 databases upgrading to Coin Wallet
-- Run only if 0001_init.sql was applied before coins were added.

ALTER TABLE students ADD COLUMN coins INTEGER NOT NULL DEFAULT 10;
ALTER TABLE homework_sessions ADD COLUMN coins_spent INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS coin_transactions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('welcome_bonus', 'solve_spend', 'topup', 'refund')),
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
