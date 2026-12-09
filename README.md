# Medusa

Standalone offline/online decision scrutiny. See [the preserved v1.1 skill](medusa-v1_1-SKILL.md), [version registry](registry/medusa.json), and [manual handoff](docs/security-skill-handoff.md). Existing ZIP artifacts are preserved; their contents and execution have not been verified. This registry does not authorize operations or certify runtime behavior.

## Install

The scrutiny engine under `src/` is installable as a Node CLI. Requires
Node.js >= 20. Zero runtime dependencies. Installing or running it does
not authorize operations — its receipts are evidence, never approval.

```sh
git clone https://github.com/jussray/medusa.git
cd medusa
npm install
npm link            # puts the `medusa` CLI on your PATH
medusa --help
medusa --claims claims.json --matrix matrix.json \
  --commit <medusa head SHA> --out-scrutiny out.json --out-receipts receipts.json
npm run install:smoke    # clean-room proof: pack, install into a
                         # scratch consumer dir, run the installed CLI
npm test                 # scrutiny engine tests
```

## Archive integrity

The registry lists every tracked ZIP by its Git blob identity. CI checks exact byte identity and complete inventory coverage without opening or executing archive contents. This is preservation evidence only, not validation of any archived implementation.

## Athena (assurance twin)

[`skills/athena`](skills/athena/SKILL.md) is the constructive counterpart to Medusa. Medusa finds how a control can fail; Athena shows, with checkable evidence at an exact head, which controls hold and which are only declared. Athena never overrides a standing Medusa finding and, like Medusa, authorizes nothing. Its offline checkers are `skills/athena/scripts/assurance_check.py` (control ledger) and `skills/athena/scripts/resilience_check.py` (strengths and recovery ledger).
