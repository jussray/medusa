# Evidence receipt format

The optional offline checker validates the shape and exact-head correlation of a metadata-only receipt. It neither fetches a target nor establishes that a provider attestation is authentic. Use original trusted receipts for that. Never include credentials, user data, command text, provider payloads, or destinations in this file.

```json
{
  "schema": "medusa/evidence-v1",
  "repository": "example/example",
  "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "mode": "assess",
  "cloudflare_applicable": true,
  "checks": [
    {"plane": "github", "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "status": "VERIFIED"},
    {"plane": "cloudflare", "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "status": "UNVERIFIED"}
  ]
}
```

`repository` is a GitHub owner/name slug. Modes: `assess`, `harden`, `triage`, `verify`, `scenario`. Each applicable plane appears exactly once and matches the receipt head. Status is `VERIFIED`, `INFERRED`, or `UNVERIFIED`. The checker prints only the aggregate counts and explicit `authorizes_actions: false`. Invalid, ambiguous, unexpected, and duplicate fields fail closed with no input echoed. A passed validation is not a green CI, runtime, or release result.
