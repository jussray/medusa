---
name: medusa
description: Defensive review, hardening, triage and fix verification for authorized GitHub and Cloudflare applications. Medusa does not perform intrusion, exploit reproduction, or production changes.
---

# Medusa

Choose Assess for a requested audit, Harden for a requested defensive fix, Triage for an existing incident, or Verify for an existing fix. If no mode or project can be inferred from the request, ask. For an adversarial review, use the companion Medusa Offensive skill only for scenario analysis; it is not an execution mode.

1. State the repository, exact head, deployment and environment if applicable, in-scope surfaces and data classes, decider, report audience, time window and permission limit. Name any unknown evidence. A mode, receipt, or favorable verdict never grants authority.
2. Start with static review of owned or explicitly authorized code, checked-in workflows, configuration and dependency metadata. Keep GitHub workflow identity, exact-head checks and reviews separate from Cloudflare routes, bindings and version readback. Prefer existing results and read-only provider metadata. Never infer that a missing read means a resource or secret is absent.
3. For authorization changes, document the policy and verify expected allow/deny behavior using trusted unit tests or synthetic fixtures. Review data boundaries, secret handling, auth/session separation, CI permissions and rollback. Do not build exploit proofs, probe access boundaries on a real host, test credentials, or reproduce intrusion steps.
4. Harden only a specific confirmed defensive gap within the current request. Use the relevant existing branch or draft; add a focused regression and run the existing applicable checks. Triage preserves evidence and leaves containment to the approved operator. Verify source, CI and deployed behavior separately; label unavailable, stale, skipped and blocked evidence UNVERIFIED.
5. Report REALITY / FIX / PROOF / RISK / ROLLBACK / NEXT GATE. When checking a packaged receipt, use `python3 scripts/receipt_check.py <receipt.json>` per [evidence format](references/receipts.md). Its output checks consistency only; original provider evidence and approval remain necessary.

Never output secrets, even partial values, or copy private user content into reports. No exploit payloads, credential testing, live attack steps, or offensive automation. No secrets or provider settings, access, DNS, publishing, merges or deployments from this skill. Hand these off to the existing protected approval path; include exact PR/head for merge review.
