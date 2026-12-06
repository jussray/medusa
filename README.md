# Medusa

Standalone offline/online decision scrutiny. See [the preserved v1.1 skill](medusa-v1_1-SKILL.md), [version registry](registry/medusa.json), and [manual handoff](docs/security-skill-handoff.md). Existing ZIP artifacts are preserved; their contents and execution have not been verified. This registry does not authorize operations or certify runtime behavior.

## Archive integrity

The registry lists every tracked ZIP by its Git blob identity. CI checks exact byte identity and complete inventory coverage without opening or executing archive contents. This is preservation evidence only, not validation of any archived implementation.

## Athena (assurance twin)

[`skills/athena`](skills/athena/SKILL.md) is the constructive counterpart to Medusa. Medusa finds how a control can fail; Athena shows, with checkable evidence at an exact head, which controls hold and which are only declared. Athena never overrides a standing Medusa finding and, like Medusa, authorizes nothing. Its offline checkers are `skills/athena/scripts/assurance_check.py` (control ledger) and `skills/athena/scripts/resilience_check.py` (strengths and recovery ledger).

### Athena verification

Run both offline checker suites from the repository root:

```sh
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=tests python3 -m unittest -v test_athena_ledger test_athena_resilience
```

The registry workflow includes a separate **Athena assurance (offline fixtures)** job on pushes and pull requests. It verifies the checked-out candidate revision before executing both suites. Explicit module names prevent an empty discovery pattern from silently passing. This job does not authorize operations or certify live runtime behavior. Branch protection or a ruleset must independently require the Athena check before merging; adding CI alone does not enforce that policy. Medusa findings and archived evidence remain intact.
