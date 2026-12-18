# Export manifest for medusa

Updated 2026-12-18. This inventory records the Medusa skill, governance, and validation artifacts.
It is an inventory only: listing a file does not authorize execution, publication, merge, deployment, or provider changes.

## Tracked artifacts

- skills/local-cyber-lifecycle/SKILL.md
- skills/local-cyber-lifecycle/skill.yaml
- skills/medusa/SKILL.md
- skills/medusa-offensive/SKILL.md
- runtime/control-room-gate.mjs
- runtime/control-room-gate.test.mjs
- runtime/control-room-action-policy.mjs
- runtime/control-room-action-policy.test.mjs
- tools/validate-skills.mjs
- tools/validate-skills.test.mjs

## Provenance and boundaries

- Medusa defensive and offensive skills are separate; the offensive companion is scenario-only and does not authorize live testing.
- The Control Room evidence gate and action-policy evaluator are additive. Neither authenticates approvals nor executes actions.
- Approval verification must be performed by a trusted server-side GitHub adapter. Client-supplied `verified` fields are not trusted evidence.
- The local cyber lifecycle document describes workflow stages; it does not grant runtime authority.
- Historical staging notes from 2026-12-02 are not proof that every listed source or connector is currently available.
- Supabase connector documentation remains BLOCKED and unregistered in its home state; it is not exported or activated by this manifest.
