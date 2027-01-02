-- Migration: Add sb_auth_tokens for password recovery, email confirmation, and Google OAuth CSRF state.
-- Apply to D1 (hqs-imobiliare-db) before or alongside deploying the updated /api/sb auth gateway.
-- Safe to run multiple times (idempotent IF NOT EXISTS); D1SbStore.ensureInitialized() also creates this table automatically.

CREATE TABLE IF NOT EXISTS sb_auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  email TEXT NOT NULL,
  type TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  redirect_to TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sb_auth_tokens_hash ON sb_auth_tokens (token_hash);
CREATE INDEX IF NOT EXISTS idx_sb_auth_tokens_type_expires ON sb_auth_tokens (type, expires_at);
