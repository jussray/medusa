# Medusa — IP decision scrutiny

Medusa independently reviews supplied, owner-approved, redacted evidence for proposed intellectual property protection decisions. Its output is advisory and offline; it does not perform external retrieval, monitoring, scanning, or enforcement.

## Review checklist

- Separate observed indexing, reported matches, verified reproduction, permission history and claims of commercial use. A digest alone cannot establish ownership or infringement.
- Verify scope, source identity, dates, licensing history and third-party obligations before recommending a change. Treat missing evidence as unknown, not wrongdoing.
- Challenge proposed publication, licensing requests, repository visibility changes and takedowns for proportionality, authorization, reversibility and impact on legitimate access.
- Use the existing manual evidence-only handoff contract for owner-approved exchange with Aegis and Sarissa. Protect Me 2 may supply approved digest metadata; Founder Control Room retains decision governance. No automated exchange or authority inheritance is implied.
- Return evidence origin, finding status, unresolved checks, alternative explanations, least-disruptive recommendation, and owner decision required. Never include secrets or personal data. No recommendation authorizes execution.

Preserve existing version records and archives. This document does not install or activate a runtime.

## Enforced advisory egress boundary

Medusa is the evidence-integrity and decision-assurance application; Red Team is one internal skill, not the product identity. The server-only `runtime/runtime.mjs` review adapter now denies unclassified, internal, confidential and restricted evidence before external AI transport. Public or synthetic evidence requires a trusted server classification, explicit consent, a matching authenticated workspace and an explicit provider policy flag (`MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED` or `MEDUSA_ANTHROPIC_PUBLIC_EVIDENCE_ALLOWED`). Default is deny. Never set classification from browser input. The flags are deployment policy declarations, not independently verified provider terms. Private source should remain local; use approved redacted metadata for manual exchange. The existing web route does not connect this adapter, so deployment enforcement of this new code is not established.
