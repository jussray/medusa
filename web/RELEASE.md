# Release configuration

The source-based build connection is established for this repository. This release configuration generator keeps the canonical HTML untouched and binds only the dedicated D1 database identified by MEDUSA_D1_DATABASE_ID, supplied through the authorized build environment. No account-specific identifiers or credentials belong in the public repository.

From web/ run node build.mjs and node --test worker.test.mjs workspace.test.mjs auth.test.mjs release-config.test.mjs. With the approved D1 ID supplied by the build environment, run node release-config.mjs. The generated wrangler.release.toml is ignored by Git and is created only if it does not already exist. Review the generated binding before using the authorized Wrangler deployment path with --config wrangler.release.toml. Public URLs, workspace activation, Google OAuth and AI remain disabled. A separate runtime verification is required for activation. The generator itself never contacts Cloudflare or deploys.

Build credentials must be dedicated to Medusa and configured privately in Cloudflare Workers Builds. Never reuse another application's credential. The production database has been provisioned and its schema read back; no live Worker deployment is claimed here.

## Deploy workflow

`.github/workflows/deploy-web.yml` is manual (`workflow_dispatch`) and runs only on `main`. It runs the runtime and web tests, generates `wrangler.release.toml` with the existing generator, deploys with Wrangler and then verifies HSTS and the public smoke suite on the live domain. It needs repo secret `CLOUDFLARE_API_TOKEN` (Workers Scripts edit) and repo variables `CLOUDFLARE_ACCOUNT_ID` and `MEDUSA_D1_DATABASE_ID`, and it fails closed without them. Activation flags stay `false`, so a deploy does not turn on sign-in, workspace or AI. If the HSTS check fails after deploy, the Cloudflare zone's own HSTS setting is overriding the Worker.

Exact-release verification: the release generator requires `MEDUSA_RELEASE_SHA` (the full lowercase Git commit SHA). The manual deployment workflow checks the checkout and current main, embeds the SHA in the release configuration, and requires the anonymous `/api/status` response to match it during smoke verification. Run `node smoke.mjs https://www.medusa.jussco.company EXPECTED_FULL_SHA` for exact-release smoke. The status value is deployment metadata, not cryptographic source attestation; corroborate it with Cloudflare deployment evidence. Sign-in, workspace and AI remain disabled by this release path.
