-- Migration 0006: WhatsApp Password Reset OTP codes (via Wautomation)
CREATE TABLE IF NOT EXISTS password_reset_codes (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  code_salt TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_password_reset_whatsapp_created
  ON password_reset_codes(whatsapp, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_password_reset_student
  ON password_reset_codes(student_id, created_at DESC);
