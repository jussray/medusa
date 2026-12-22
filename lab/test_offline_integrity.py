import hashlib, json, tempfile, unittest, subprocess, sys
from pathlib import Path
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives import serialization
from offline_integrity import verify, canonical, digest, SCOPE, GENESIS

class IntegrityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.key = Ed25519PrivateKey.generate()
        self.public = self.key.public_key()
        (self.root / 'fixture.txt').write_bytes(b'fictional input')
        hashes = {'fixture.txt': hashlib.sha256(b'fictional input').hexdigest()}
        self.anchor = {'scope': SCOPE, 'head': 'a'*40, 'count': 2, 'tip': '', 'files': hashes}
        self.records = []
        previous = GENESIS
        for n in (1,2):
            item = {'scope': SCOPE, 'head': 'a'*40, 'sequence': n, 'pass': ('C' if n == 1 else 'D'), 'previous': previous, 'files': hashes}
            signed = {'record': item, 'signature': self.key.sign(canonical(item)).hex()}
            self.records.append(signed)
            previous = digest(signed)
        self.anchor['tip'] = previous
    def check(self, records=None, anchor=None, key=None, only=None):
        result = verify(self.records if records is None else records, self.anchor if anchor is None else anchor,
                        self.public if key is None else key, self.root, only=only)
        self.assertEqual(result['authority'], 'NONE')
        self.assertFalse(result['releasable'])
        self.assertFalse(result['effect_executed'])
        return result
    def test_full(self):
        self.assertEqual(self.check()['status'], 'VERIFIED_NON_AUTHORIZING')
    def test_truncation(self):
        self.assertEqual(self.check(self.records[:1])['status'], 'BLOCKED')
    def test_empty(self):
        self.assertEqual(self.check([])['status'], 'BLOCKED')
    def test_wrong_signer(self):
        self.assertEqual(self.check(key=Ed25519PrivateKey.generate().public_key())['status'], 'BLOCKED')
    def test_drift(self):
        (self.root / 'fixture.txt').write_bytes(b'changed')
        self.assertEqual(self.check()['status'], 'BLOCKED')
    def test_symlink(self):
        target = self.root/'target.txt'
        target.write_bytes(b'fictional input')
        (self.root/'fixture.txt').unlink()
        (self.root/'fixture.txt').symlink_to(target)
        self.assertEqual(self.check()['status'], 'BLOCKED')
    def test_reordered(self):
        self.assertEqual(self.check(list(reversed(self.records)))['status'], 'BLOCKED')
    def test_scope(self):
        self.assertEqual(self.check(anchor=dict(self.anchor, scope='production'))['status'], 'BLOCKED')
    def test_exact_head(self):
        self.assertEqual(self.check(anchor=dict(self.anchor, head='b'*40))['status'], 'BLOCKED')
    def test_tampering(self):
        self.records[0]['record']['sequence'] = 3
        self.assertEqual(self.check()['status'], 'BLOCKED')
    def test_diagnostic_never_full(self):
        for lane in ('signatures','chain','drift'):
            self.assertEqual(self.check(only=lane)['status'], 'DIAGNOSTIC_ONLY')
    def test_injected_authority(self):
        self.records[0]['record']['authority'] = 'ALLOW'
        self.assertEqual(self.check()['status'], 'BLOCKED')
    def test_anchor_tip(self):
        self.assertEqual(self.check(anchor=dict(self.anchor, tip='c'*64))['status'], 'BLOCKED')

    def test_missing_required_pass_even_with_new_valid_tip(self):
        item = dict(self.records[1]['record'], **{'pass': 'C'})
        signed = {'record': item, 'signature': self.key.sign(canonical(item)).hex()}
        records = [self.records[0], signed]
        self.assertEqual(self.check(records, dict(self.anchor, tip=digest(signed)))['status'], 'BLOCKED')

    def test_cli_full_vs_only_and_drift(self):
        bundle, anchor, key = [self.root/name for name in ('bundle.json','anchor.json','trusted.pem')]
        bundle.write_text(json.dumps(self.records))
        anchor.write_text(json.dumps(self.anchor))
        key.write_bytes(self.public.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo))
        command = [sys.executable, str(Path(__file__).with_name('offline_integrity.py')),
                   '--root', str(self.root), '--bundle', str(bundle), '--anchor', str(anchor),'--trusted-key', str(key)]
        def run(args, rc, status):
            p = subprocess.run(command+args, capture_output=True, text=True)
            self.assertEqual(p.returncode, rc, p.stderr)
            self.assertEqual(json.loads(p.stdout)['status'], status)
        run([], 0, 'VERIFIED_NON_AUTHORIZING')
        run(['--only','drift'], 1, 'DIAGNOSTIC_ONLY')
        (self.root/'fixture.txt').write_bytes(b'drift')
        run([], 1, 'BLOCKED')

    def test_parent_traversal(self):
        hashes = {'../fixture.txt': 'b'*64}
        self.assertEqual(self.check(anchor=dict(self.anchor, files=hashes))['status'], 'BLOCKED')

    def test_malformed_anchor(self):
        self.assertEqual(self.check(anchor=dict(self.anchor, count=True))['status'], 'BLOCKED')
