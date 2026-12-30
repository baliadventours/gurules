-- Incremental migration: WhatsApp + Password auth and BinderPay payment_orders table
-- Run on existing D1 databases: npx wrangler d1 migrations apply pr-pintar-db --remote

ALTER TABLE students ADD COLUMN whatsapp TEXT;
ALTER TABLE students ADD COLUMN password_hash TEXT;
ALTER TABLE students ADD COLUMN password_salt TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_whatsapp_unique
  ON students (whatsapp)
  WHERE whatsapp IS NOT NULL;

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
