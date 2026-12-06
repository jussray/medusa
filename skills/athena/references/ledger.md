# Assurance ledger format

The optional offline checker validates the shape and internal consistency of a metadata-only control ledger. It never fetches a target and cannot establish that evidence is authentic. Use the original trusted evidence for that. Never include credentials, user data, command text, provider payloads or destinations in this file.

```json
{
  "schema": "athena/ledger-v1",
  "repository": "example/example",
  "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "mode": "assure",
  "controls": [
    {"id": "ci-permissions", "domain": "cicd", "grade": "EXERCISED", "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "negative_proof": true, "verdict": "HOLDS"},
    {"id": "restore-run", "domain": "recovery", "grade": "DECLARED", "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "negative_proof": false, "verdict": "HOLD"}
  ]
}
```

Modes: `prove`, `reinforce`, `resilience`, `assure`. Domains: `auth`, `authz`, `input`, `secrets`, `supply`, `cicd`, `web`, `data`, `logging`, `recovery`. Grades: `EXERCISED`, `DECLARED`, `UNVERIFIED`. Verdicts: `HOLDS`, `CONDITIONS`, `HOLD`, `OPEN_FINDING`.

Rules the checker enforces, failing closed with no input echoed:
- `HOLDS` requires grade `EXERCISED`, `negative_proof: true` and a control head equal to the ledger head.
- `CONDITIONS` requires grade `EXERCISED`.
- `DECLARED` and `UNVERIFIED` controls may only carry `HOLD` or `OPEN_FINDING`.
- Control ids are unique. Unknown or duplicate fields are rejected. Ledgers over 64 KiB are rejected.
- Output is aggregate counts and `authorizes_actions: false`.
