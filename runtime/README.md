# Identity and advisory runtime candidate

Server-only library, not a hosted application or completed OAuth implementation. No real account identifiers, API keys, credentials or private evidence are included. Runtime disabled by default. Tests use fictional claims and mock HTTP only.

## Identity boundary
Use separate registered OAuth/OIDC clients and callbacks for each lane. A trusted server must verify signature, issuer, audience, expiry, nonce, state, PKCE and one-time transaction consumption before calling resolveIdentity. Configure clients as separate founder and customer maps by issuer. Founder email and issuer/client/subject must both match a privately enrolled identity; public registration never elevates privileges. Keep sessions separate and validate workspace ownership server-side. Do not accept role, claims, consent or membership from an untrusted browser as authoritative. No OAuth routes, account provisioning or session store are included.

## Advisory runtime boundary
The caller must enforce authenticated membership, CSRF, request limits, budget limits, evidence redaction and explicit per-provider consent. No tools or operational authority. OpenAI store:false does not guarantee zero retention. No production route or live provider calls are included. Verify provider configuration and account eligibility before activation.

### OpenAI advisory candidate (mock-only, disabled)
The existing server-only direct Responses path uses explicit `OPENAI_MODEL` (no model default), `OPENAI_API_KEY` held by the intended server, `MEDUSA_AI_ENABLED=true` and `MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED=true` only after separate authorization. No flags or credentials are activated by this source change. The fourth `review` argument is a trusted server dependency `{ authorizeOpenAi }`, never browser input. It must atomically validate the previously approved redacted/synthetic or deliberately public evidence digest and reserve an approved model/input/output budget. The returned receipt must bind workspace, provider, model, evidence class, digest, bytes and output cap, with a one-use reservation ID; the owning server must enforce one-use, budget limits and expiry, and settle usage. No implementation of that remote budget authority, shared FCR transport, server route, or key provisioning is included; absence of callback or mismatched receipt fails closed. Do not simply forward a truthy client value or fabricate an approval.

A single bounded stateless request uses the existing fixed OpenAI Responses URL, `store:false`, no tools, maximum 1200 output tokens and 30-second provider timeout; strict JSON advisory format is validated locally. The existing `text` field contains the validated JSON string for OpenAI; provider refusals, incomplete output, unexpected tool items, oversized/invalid response, invalid model and obvious sensitive text fail closed. Obvious sensitive-string checks are defense in depth only, not a substitute for trusted server declassification or redaction. Do not send private logs, raw customer content, source code or credentials. Existing Anthropic and offline receipt behavior remain separate.

Model eligibility, retention/ZDR, exact per-call/daily spend, selected project-scoped credential and the actual trusted FCR or direct server reservation transport are separate founder gates. If not proven, leave the runtime disabled. See official Structured Outputs and data controls documentation: https://developers.openai.com/api/docs/guides/structured-outputs and https://developers.openai.com/api/docs/guides/your-data.

## Local verification
Node 22.16.0: node --test runtime.test.mjs lane.test.mjs (9 passed). Initial lane test failed before separate client maps were implemented. This evidence is local; CI is separate.

Docs: https://developers.openai.com/siwc/website and https://developers.google.com/identity/openid-connect/reference

## Read-only release evidence
`evaluateControlRoomEvidence` correlates fresh observations from trusted server-side adapters: a completed check on the target GitHub commit, the currently serving Worker deployment and its commit provenance, a witness for that same deployment, and an authenticated read-only control-room result. A provider version ID alone, preview evidence for production, or missing MCP authentication yields HOLD. It never grants write or deployment authority. No live adapter, OAuth session, Worker setting, or production route is activated by this module; do not pass user-provided receipts into it.
