# Production acceptance

Public anonymous verification: from web/ run node smoke.mjs https://medusa-public-review.mcgill-raylene.workers.dev. It checks nine public and restricted routes, does not use an account, and exits nonzero on failure, including network errors. This is not authenticated browser proof.

Google: register a dedicated web OAuth client in Google Auth Platform. Register the exact callback https://medusa-public-review.mcgill-raylene.workers.dev/auth/google/callback. Configure the customer client ID and secret through Cloudflare private settings, never Git. Set MEDUSA_PUBLIC_ORIGIN to the actual HTTPS origin. Enable workspace and Google flags only after provider configuration, and confirm actual signup, session expiry, logout, and account isolation. Founder enrollment remains separate.

Official Google guide: https://developers.google.com/identity/protocols/oauth2/web-server

Sign in with ChatGPT for websites requires partner eligibility and an issued client. Do not conflate website identity with permission to use a ChatGPT plan. See https://developers.openai.com/siwc/website and https://developers.openai.com/siwc/request-client-id.

Production AI activation remains disabled. No provider calls or credentials are needed for the anonymous smoke suite. Search indexing and real browser acceptance are separate gates.

## Transport and abuse hardening

The Worker sends `Strict-Transport-Security: max-age=31536000; includeSubDomains` on every response, plus COOP/CORP `same-origin`. Observed on 2026-12-08: the live zone served `max-age=0` on responses because the edge setting overrides or precedes the Worker, so confirm the header after deploy and fix the Cloudflare zone HSTS setting if it still reads 0. Do not add `preload` until every subdomain is HTTPS-only.

`/api/integrity`, `/api/workspace*` and `/auth/*` are rate limited to 30 requests per minute per client IP (HTTP 429, Retry-After 60). The counter is per Worker isolate, so it is a best-effort brake, not a global quota. Use a Cloudflare rate-limiting rule for a hard global limit. Public pages are not limited.

## Advisory review route (disabled by default)

`POST /api/review` connects `runtime/runtime.mjs` to the Worker. It requires a valid customer session, same-origin JSON, a 48 KiB body cap, explicit `consent: true`, `MEDUSA_AI_ENABLED=true` and a provider policy flag. The evidence class is fixed to `unclassified` by the server, so the runtime's egress rule denies every request until a trusted server-side classifier exists. Nothing is sent to a provider today, by design. `/api/status` keeps reporting `aiRuntime:false`. Do not add a browser-supplied class field.
