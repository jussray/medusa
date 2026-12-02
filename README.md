# Medusa — scrutiny engine (lifecycle stage 4)

Standalone offline decision scrutiny. See [the preserved v1.1 skill](medusa-v1_1-SKILL.md), [version registry](registry/medusa.json), and [manual handoff](docs/security-skill-handoff.md). Existing ZIP artifacts are preserved; their contents and execution have not been verified. This registry does not authorize operations or certify runtime behavior.

## Archive integrity

The registry lists every tracked ZIP by its Git blob identity. CI checks exact byte identity and complete inventory coverage without opening or executing archive contents. This is preservation evidence only, not validation of any archived implementation.

## Scrutiny engine (`src/`, `claims/`, `test/`)

The first executable Medusa code in this repo (prior substance shipped as
in-repo ZIP archives — see the 2026-12-02 portfolio audit). An adversarial
claim-checker for lifecycle stage 4 (scrutiny):

- Input: claims carrying an evidence status plus a machine-readable
  reproduction descriptor (`claims/audit-20261202.json` is the worked
  example, built from the 2026-12-02 portfolio audit).
- It REPRODUCES each claim's evidence from the underlying data (matrix
  JSON datasets, repo files) and classifies it:
  - `CONFIRMED` — reproduction yields exactly the claimed value.
  - `CONTRADICTED` — reproduction yields a different value; both numbers
    are recorded. A contradiction is a finding, never smoothed over.
  - `UNVERIFIABLE` — the cited source cannot be re-read; the reason is
    named. Rate limits (e.g. GitHub HTTP 429) count as unverifiable-now,
    never as confirmed.
- Output: one EvidenceReceipt per checked claim (criterion = the claim)
  in the shared Juss & Co contract shape, plus a scrutiny summary.
  Receipts are non-authorizing by construction:
  `authorizationGranted` is the literal `false`, enforced by the vendored
  validator in `src/receipt.mjs` (provenance: staged FCR
  `packages/evidence-contract` source, canonical hash spec
  `evidence-receipt/v1` preserved; not a dependency on any unmerged PR).

Run it:

```sh
npm test   # checker + validator tests, incl. a planted-false-claim guard
node src/cli.mjs --claims claims/audit-20261202.json \
  --matrix <matrix.json> --reaudit <matrix-re-audit.json> \
  --fs-root . --commit <head SHA> \
  --out-scrutiny scrutiny.json --out-receipts receipts.json
```

Guard against doc-level drift: the pass is re-runnable against any audit
artifact (any matrix pair + claims file), and the test suite carries a
planted false claim that must classify CONTRADICTED — if reproduction
ever stops contradicting false claims, the suite goes red.
