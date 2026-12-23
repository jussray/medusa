import pathlib, sqlite3, unittest
class AthenaScopeTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript((pathlib.Path(__file__).parent.parent/"platform/athena/schema.sql").read_text())
        self.add("auth-a","tenant-a","authorization",None)
    def add(self, rid, tenant, phase, link, decision="allow", resource="r-a"):
        self.db.execute("""INSERT INTO security_receipts (receipt_id,tenant_id,system,phase,decision,reason,policy_version,evidence_digest,resource_id,action,issued_at,kid,alg,signature,authorization_receipt_id)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",(rid,tenant,"synthetic",phase,decision,"AUTHORIZED","7.1.0","a"*64,resource,"check","2026-01-01T00:00:00.000Z","test-key","Ed25519","synthetic-signature",link))
    def test_orphan_and_cross_scope_outcome_deny(self):
        for args in [("orphan","tenant-a","outcome",None),("cross","tenant-b","outcome","auth-a"),("resource","tenant-a","outcome","auth-a","allow","other")]:
            with self.assertRaises(sqlite3.IntegrityError):self.add(*args)
    def test_outcome_requires_allow_authorization_not_other_outcome(self):
        self.add("blocked","tenant-a","authorization",None,"block")
        with self.assertRaises(sqlite3.IntegrityError):self.add("bad","tenant-a","outcome","blocked")
        self.add("out-a","tenant-a","outcome","auth-a","block")
        with self.assertRaises(sqlite3.IntegrityError):self.add("nested","tenant-a","outcome","out-a")
        with self.assertRaises(sqlite3.IntegrityError):self.add("duplicate","tenant-a","outcome","auth-a")
    def test_receipt_records_append_only(self):
        with self.assertRaises(sqlite3.IntegrityError):self.db.execute("UPDATE security_receipts SET reason='OTHER' WHERE receipt_id='auth-a'")
        with self.assertRaises(sqlite3.IntegrityError):self.db.execute("DELETE FROM security_receipts WHERE receipt_id='auth-a'")
        self.assertEqual(self.db.execute("SELECT count(*) FROM security_receipts").fetchone()[0],1)
