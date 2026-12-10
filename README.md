# Medusa

Standalone offline/online decision scrutiny. See [the preserved v1.1 skill](medusa-v1_1-SKILL.md), [version registry](registry/medusa.json), and [manual handoff](docs/security-skill-handoff.md). Existing ZIP artifacts are preserved; their contents and execution have not been verified. This registry does not authorize operations or certify runtime behavior.

## Customer installation

Customer installation materials and software distribution are intended for authenticated accounts with a verified product entitlement. JussPay is the designated billing authority. Customer download availability has not yet been verified. This public overview is not an installation or access grant. Existing security policies and evidence requirements remain in force.

## Archive integrity

The registry lists every tracked ZIP by its Git blob identity. CI checks exact byte identity and complete inventory coverage without opening or executing archive contents. This is preservation evidence only, not validation of any archived implementation.

## Athena (assurance twin)

[`skills/athena`](skills/athena/SKILL.md) is the constructive counterpart to Medusa. Medusa finds how a control can fail; Athena shows, with checkable evidence at an exact head, which controls hold and which are only declared. Athena never overrides a standing Medusa finding and, like Medusa, authorizes nothing. Its offline checkers are `skills/athena/scripts/assurance_check.py` (control ledger) and `skills/athena/scripts/resilience_check.py` (strengths and recovery ledger).
