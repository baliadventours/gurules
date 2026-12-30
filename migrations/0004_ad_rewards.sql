-- Incremental migration: Hybrid Free Coin (Ad Rewards) & free/paid coin split
-- Run on existing D1 databases: npx wrangler d1 migrations apply pr-pintar-db --remote

ALTER TABLE students ADD COLUMN free_coins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN paid_coins INTEGER NOT NULL DEFAULT 0;

UPDATE students
SET free_coins = coins
WHERE free_coins = 0 AND paid_coins = 0 AND coins > 0;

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

-- Recreate coin_transactions to allow type = 'ad_reward' while preserving all existing rows
CREATE TABLE IF NOT EXISTS coin_transactions_v2 (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('welcome_bonus', 'solve_spend', 'topup', 'refund', 'ad_reward')),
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

INSERT INTO coin_transactions_v2 (id, student_id, type, amount, balance_after, description, package_id, payment_method, price_idr, is_sandbox, created_at)
SELECT id, student_id, type, amount, balance_after, description, package_id, payment_method, price_idr, is_sandbox, created_at
FROM coin_transactions;

DROP TABLE coin_transactions;
ALTER TABLE coin_transactions_v2 RENAME TO coin_transactions;

CREATE INDEX IF NOT EXISTS idx_coin_tx_student_created
  ON coin_transactions (student_id, created_at DESC);
