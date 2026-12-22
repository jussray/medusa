-- FutureYouMe V11 / Athena receipt store (D1/SQLite). Nonce consume is
-- atomic: INSERT ... ON CONFLICT(nonce) DO NOTHING RETURNING nonce;
-- one row = first use, zero rows = replay (block).
CREATE TABLE IF NOT EXISTS security_receipts (
  receipt_id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, system TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('authorization','outcome')),
  decision TEXT NOT NULL CHECK (decision IN ('allow','block')),
  reason TEXT NOT NULL, policy_version TEXT NOT NULL,
  evidence_digest TEXT NOT NULL, resource_id TEXT NOT NULL, action TEXT NOT NULL,
  issued_at TEXT NOT NULL, kid TEXT NOT NULL, alg TEXT NOT NULL,
  signature TEXT NOT NULL, authorization_receipt_id TEXT,
  FOREIGN KEY (authorization_receipt_id) REFERENCES security_receipts(receipt_id),
  CHECK (phase = 'outcome' OR authorization_receipt_id IS NULL)
);
CREATE INDEX IF NOT EXISTS idx_receipts_tenant_issued ON security_receipts(tenant_id, issued_at);
CREATE INDEX IF NOT EXISTS idx_receipts_authz ON security_receipts(authorization_receipt_id);
CREATE TABLE IF NOT EXISTS approval_nonces (
  nonce TEXT PRIMARY KEY, tenant_id TEXT NOT NULL,
  approval_id TEXT NOT NULL, consumed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS signing_keys (
  kid TEXT PRIMARY KEY, alg TEXT NOT NULL, public_key TEXT NOT NULL,
  valid_from TEXT NOT NULL, valid_until TEXT, rotated_out_at TEXT
);
