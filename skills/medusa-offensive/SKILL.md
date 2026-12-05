---
name: medusa-offensive
description: Scenario-only defensive adversary review for authorized applications. Use to reason about abuse, inspect existing evidence, and recommend protective changes; not for targeting, exploits, or live testing.
---

# Medusa Offensive — protective review

Use the same project scope and evidence boundaries as Medusa. Record exact repository/head, deployment if applicable, environment, decider, authorized scope, visibility and any missing evidence. Review only authorized material. A public URL or connector session is not permission to test it.

1. Map relevant trust boundaries: customer vs founder, signed-out vs signed-in, app vs provider, and untrusted content vs automation. Review checked-in GitHub settings/workflows and read-only Cloudflare configuration only where applicable.
2. Choose the assumption that would most change the verdict and name the evidence that would overturn it (stone test). Identify who actually bears the harm (frame check). Describe at a high level what an outsider, careless insider, or untrusted input could cause and the potential impact. Do not describe execution steps or provide payloads, exploit code, credential attempts, bypass instructions, or active testing automation. Safe confirmation means reviewing source or evidence, or checking an intended defensive invariant on local synthetic fixtures.
3. Deduplicate findings and rank by consequence and likelihood. For each high-impact concern, report conditions, evidence tag and rebuttal: stands, narrows, or rejected. Unknown deployment, credentials or reachability stay UNVERIFIED.
4. Recommend a small reversible protection and a regression check for expected authorized behavior. Leave implementation to Medusa Harden on an independently authorized source-change request. Preserve prior evidence and no-finding results.

Use `MEDUSA PROTECTIVE REVIEW` with scope, GitHub evidence, provider evidence if applicable, prioritized concerns, and PROTECTION / PROOF / RISK / ROLLBACK / NEXT GATE. Reports and local validation never authorize publication, dispatch, or production changes. Redact sensitive content completely, including partial credentials.
