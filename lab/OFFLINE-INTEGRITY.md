# Offline C/D evidence integrity (read-only, non-authorizing)

Separate from synthetic actuator and journal models; no containment, network, grant, deployment, execution, signing-key generation or record changes. The verifier accepts an explicit local evidence root and checks authorized relative paths against a pre-existing independent checkpoint. CI and local tests use fictional temporary files and ephemeral test keys only.

Input from separate custody: Ed25519 public PEM, checkpoint JSON (trusted external count, exact 40-hex source head, chain tip, scope and complete file hashes), and separately provided signed bundle JSON. The checkpoint is an externally pinned trust input; the verifier cannot establish its custody, recency, signer ownership, source-head existence, or completeness of the declared file set. Do not generate the checkpoint from the very bundle being verified. Keep inputs in independently protected storage/paths, never include a private key in the bundle, and independently verify current source SHA and expected C/D evidence before invoking. There is no live key registry, revocation, signer issuance, external checkpoint storage or production approval wired here. A trusted operator must establish these separately.

Record shape:
- anchor: scope = medusa-cd-offline-v1; head (40 lowercase hex); count (2–1000); tip (64 lowercase hex); files = mapping of authorized relative paths to SHA-256 (1–64).
- ordered bundle array: each item has record and signature (raw Ed25519 as 128 lowercase hex characters). Record fields: scope, head, sequence (1-based, contiguous), pass (C then D, each present), previous (medusa-cd-genesis-v1 or prior signed-item digest), files (exact same mapping as anchor).
- signing serialization: ASCII domain prefix medusa.cd.evidence.v1 followed by NUL and sorted compact JSON with ASCII escaping; sign canonical(record). Chain item digest: SHA-256 of the same domain-separated canonical encoding of the signed item. This is a local protocol, not RFC 8785.
- evidence input path constraints: explicit POSIX root, regular single-link files, no traversal or symlink segments, at most 16 MiB/file, bounded reads, no raw content output. The result proves only observed matching bytes during this run; a file can change afterward. No path or secret values are printed.

Command:
    python3 lab/offline_integrity.py --root /authorized/evidence --bundle /private/bundle.json --anchor /independent/checkpoint.json --trusted-key /trusted/reviewer.pem

Exit 0 only for VERIFIED_NON_AUTHORIZING after all checks. Drift, missing files, unknown fields, malformed input, wrong key, missing passes, changed scope, sequence gaps/reordering or truncation fail closed with nonzero. --only signatures/chain/drift reports DIAGNOSTIC_ONLY and exits nonzero even after successful checks (all integrity checks still run; this is not a bypass). Every receipt has authority NONE, effect_executed false, releasable false. Even success does not attest decision truth, independent review, release permission, runtime or live enactment.

Run local regressions: from lab directory, PYTHONDONTWRITEBYTECODE=1 python3 -W error::ResourceWarning -m unittest -v test_offline_integrity. Existing registry workflow's local-only lab lane includes these tests, hosted result unverified until actual PR and CI. Dependency matches the existing pinned registry setup.
