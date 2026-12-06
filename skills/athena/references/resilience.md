# Resilience and strengths ledger

Athena's Resilience module is the "what keeps working, and how fast does it come back" lens. It records drills and strengths with the same borrowed-evidence rule as Prove: a recovery path counts only when it has been exercised and the exercise is checkable. Metadata only. Never include credentials, user data, command text, provider payloads or destinations.

```json
{
  "schema": "athena/resilience-v1",
  "repository": "example/example",
  "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "capabilities": [
    {"id": "db-restore", "kind": "restore", "state": "DRILLED", "drilled_head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "drill_date": "2026-11-20", "max_age_days": 90, "objective_met": true},
    {"id": "worker-rollback", "kind": "rollback", "state": "DOCUMENTED", "drilled_head": null, "drill_date": null, "max_age_days": 90, "objective_met": null},
    {"id": "incident-contact", "kind": "contact", "state": "ABSENT", "drilled_head": null, "drill_date": null, "max_age_days": 180, "objective_met": null}
  ],
  "as_of": "2026-12-06"
}
```

Kinds: `backup`, `restore`, `rollback`, `failover`, `contact`, `degradation`. States: `DRILLED` (exercised and checked), `DOCUMENTED` (written down, never exercised), `ABSENT`.

Rules the checker enforces (fail closed, no input echoed):
- `DRILLED` requires a drill date, a `drilled_head`, and a boolean `objective_met`.
- `DOCUMENTED` and `ABSENT` carry null drill fields.
- A drill older than `max_age_days` at `as_of` is reported STALE, not current.
- A drill date after `as_of` is rejected.
- Output is counts of current, stale, documented and absent capabilities, a `strengths` count (current drills that met their objective), and `authorizes_actions: false`.
- A missed objective is a finding to hand to Medusa, never a strength.
