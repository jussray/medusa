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

-- Source-only 7.1.0 integrity delta for the existing Athena schema.
-- Verify existing rows and deployment identity before applying anywhere live.
-- Signature verification and authorization consumption are separate trusted
-- server checks; these storage constraints never manufacture authority.
CREATE TRIGGER IF NOT EXISTS security_receipts_outcome_scope
BEFORE INSERT ON security_receipts
WHEN NEW.phase = 'outcome' AND NOT EXISTS (
  SELECT 1 FROM security_receipts AS prior
  WHERE prior.receipt_id = NEW.authorization_receipt_id
    AND prior.receipt_id <> NEW.receipt_id
    AND prior.phase = 'authorization' AND prior.decision = 'allow'
    AND prior.tenant_id = NEW.tenant_id AND prior.system = NEW.system
    AND prior.resource_id = NEW.resource_id AND prior.action = NEW.action
    AND prior.policy_version = NEW.policy_version
)
BEGIN
  SELECT RAISE(ABORT, 'outcome missing matching allow authorization');
END;

CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_one_outcome
ON security_receipts(authorization_receipt_id) WHERE phase = 'outcome';

CREATE TRIGGER IF NOT EXISTS security_receipts_no_update
BEFORE UPDATE ON security_receipts
BEGIN
  SELECT RAISE(ABORT, 'security_receipts is append-only');
END;
CREATE TRIGGER IF NOT EXISTS security_receipts_no_delete
BEFORE DELETE ON security_receipts
BEGIN
  SELECT RAISE(ABORT, 'security_receipts is append-only');
END;
