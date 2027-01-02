-- Migration: Add signed_documents and document_signatures for interactive A4 legal documents & eIDAS SES audit trail.
-- Safe to run multiple times (idempotent IF NOT EXISTS).
-- Does not alter existing sb_records, client_documents, or document_signers tables.

CREATE TABLE IF NOT EXISTS signed_documents (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  document_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  created_by TEXT NOT NULL,
  viewing_id TEXT,
  property_id TEXT,
  field_values_json TEXT NOT NULL DEFAULT '{}',
  rendered_text TEXT NOT NULL DEFAULT '',
  content_sha256 TEXT,
  pdf_storage_path TEXT,
  required_signers_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  locked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_signed_documents_creator ON signed_documents (created_by, updated_at);
CREATE INDEX IF NOT EXISTS idx_signed_documents_status ON signed_documents (status, updated_at);
CREATE INDEX IF NOT EXISTS idx_signed_documents_viewing ON signed_documents (viewing_id);

CREATE TABLE IF NOT EXISTS document_signatures (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  signer_user_id TEXT NOT NULL,
  signer_role TEXT NOT NULL,
  signer_name TEXT NOT NULL,
  signer_email TEXT NOT NULL,
  signer_place TEXT NOT NULL DEFAULT 'București',
  signature_method TEXT NOT NULL,
  signature_data_url TEXT,
  signature_typed_text TEXT,
  consent_accepted INTEGER NOT NULL DEFAULT 1,
  consent_text TEXT NOT NULL,
  document_sha256 TEXT NOT NULL,
  ip_address TEXT NOT NULL DEFAULT 'unknown',
  user_agent TEXT NOT NULL DEFAULT '',
  signed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_document_signatures_doc ON document_signatures (document_id, signed_at);
CREATE INDEX IF NOT EXISTS idx_document_signatures_user ON document_signatures (signer_user_id, signed_at);
