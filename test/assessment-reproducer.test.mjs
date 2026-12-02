/**
 * Tests for the assessment-dimension-score reproducer kind.
 *
 * The kind re-derives a Sarissa dimension score from the assessment
 * record's own inputs (the audit matrix row at the exact head the
 * record binds) under Sarissa's published rules (sarissa scorer v1),
 * and confirms ONLY on exact reproduction of score + dimension
 * fingerprint. Fixtures are modeled on the real JussPay assessment
 * (cyber-engines/sarissa-assessments.json, head 51e7cb92…) — the claim
 * whose UNVERIFIABLE verdict halted the stage-7 governed chain.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateReceipt } from "../src/receipt.mjs";
import { scrutinize, scoreSarissaDimension, sarissaDimensionFingerprint } from "../src/scrutiny.mjs";

const SHA = "85a1460777a0537ea35f077de30225944225e493";
const NOW = "2026-12-02T18:15:00.000Z";
const HEAD = "51e7cb925c783e34d6c9063c9c40db42efdd5a8e";
const WORKFLOWS = "VERIFIED — 6 workflows: ci-repair-lane.yml, verify.yml";

/** The audit matrix row the JussPay assessment was scored from (trimmed). */
function jusspayRow(overrides = {}) {
  return {
    repo: "JussPay",
    family: "infrastructure",
    head_sha: HEAD,
    head_date: "2026-12-01T23:33:30Z",
    audit_status: "VERIFIED_REAUDIT_ROOT_HEAD_WORKFLOWS_SEARCHES__SUBDIR_DRILLS_NOT_RUN",
    components: {
      frontend: true, backend: false, runtime: true, database: false,
      authentication: false, authorization: false, api: false, evidence: false,
      billing: true, recovery: false, tests: true, ci_workflows: true,
    },
    workflows_present: WORKFLOWS,
    auth_verified: false,
    evidence_receipt_shape: false,
    deploy_verified_exact_commit: false,
    recovery_demonstrated: false,
    ...overrides,
  };
}

/** The Sarissa assessment record for JussPay (dimensions trimmed to 3). */
function jusspayRecord(overrides = {}) {
  return {
    repository: "jussray/JussPay",
    application: "JussPay",
    family: "infrastructure",
    headSHA: HEAD,
    headDate: "2026-12-01T23:33:30Z",
    assessedAt: "2026-12-02T13:14:48Z",
    dimensions: {
      authTenancy: { score: null, basis: "not applicable: no database/authentication/api/backend component counted", weight: 20, criterion: "sarissa/auth-tenancy", applicable: false },
      ci: { score: 40, basis: `CI workflows present (${WORKFLOWS}); posture UNKNOWN (presence floor)`, weight: 15, criterion: "sarissa/ci", applicable: true },
      recovery: { score: 90, basis: "restore/rollback NOT demonstrated", weight: 10, criterion: "sarissa/recovery", applicable: true },
    },
    overallRisk: 70.3,
    band: "CRITICAL",
    ...overrides,
  };
}

function run(claim, { row = jusspayRow(), record = jusspayRecord(), withAssessments = true } = {}) {
  const datasets = { merged: { components: [], repos: [row] } };
  if (withAssessments) datasets["sarissa-assessments"] = [record];
  return scrutinize({ claims: [claim], datasets, fsRoot: undefined, commitSHA: SHA, observedAt: NOW });
}

const recoveryClaim = (expected = 90) => ({
  id: "sarissa-jusspay-recovery-90",
  claim: "Sarissa scored JussPay recovery 90",
  expected,
  reproduce: { kind: "assessment-dimension-score", dataset: "sarissa-assessments", repo: "jussray/JussPay", dimension: "recovery" },
});

test("assessment: a known-good score reproduces exactly — CONFIRMED", () => {
  const { summary, receipts } = run(recoveryClaim());
  assert.equal(summary.counts.CONFIRMED, 1);
  assert.equal(summary.results[0].actualValue, 90);
  assert.equal(receipts[0].status, "VERIFIED");
  assert.equal(receipts[0].authorizationGranted, false);
  assert.equal(validateReceipt(receipts[0]).valid, true);
});

test("assessment: GUARD — a tampered score in the record is CONTRADICTED, both values recorded", () => {
  const record = jusspayRecord();
  record.dimensions = { ...record.dimensions, recovery: { ...record.dimensions.recovery, score: 10 } };
  const { summary } = run(recoveryClaim(), { record });
  assert.equal(summary.counts.CONTRADICTED, 1);
  // actualValue is the re-derived score; the recorded 10 is in the reason's fingerprints.
  assert.equal(summary.contradicted[0].actualValue, 90);
  assert.match(summary.contradicted[0].reason, /re-derived fingerprint .*?"score":90/);
  assert.match(summary.contradicted[0].reason, /recorded .*?"score":10/);
});

test("assessment: GUARD — a tampered input row is CONTRADICTED (record no longer re-derives)", () => {
  const row = jusspayRow({ recovery_demonstrated: true });
  const { summary } = run(recoveryClaim(), { row });
  assert.equal(summary.counts.CONTRADICTED, 1);
  assert.equal(summary.contradicted[0].actualValue, 10);
  assert.match(summary.contradicted[0].reason, /recovery_demonstrated=true/);
});

test("assessment: GUARD — a fingerprint-only tamper (basis altered, score intact) is CONTRADICTED", () => {
  const record = jusspayRecord();
  record.dimensions = { ...record.dimensions, recovery: { ...record.dimensions.recovery, basis: "restore demonstrated (planted)" } };
  const { summary } = run(recoveryClaim(), { record });
  assert.equal(summary.counts.CONTRADICTED, 1);
  assert.equal(summary.contradicted[0].actualValue, 90);
});

test("assessment: inputs absent (matrix row moved past the assessed head) — UNVERIFIABLE, never confirmed", () => {
  const row = jusspayRow({ head_sha: "f".repeat(40) });
  const { summary, receipts } = run(recoveryClaim(), { row });
  assert.equal(summary.counts.UNVERIFIABLE, 1);
  assert.match(summary.unverifiable[0].reason, /assessed inputs are absent \(superseded row\)/);
  assert.equal(receipts[0].status, "UNKNOWN");
});

test("assessment: record absent — UNVERIFIABLE with the absence named", () => {
  const { summary } = run(recoveryClaim(), { record: jusspayRecord({ repository: "jussray/StoryEngine" }) });
  assert.equal(summary.counts.UNVERIFIABLE, 1);
  assert.match(summary.unverifiable[0].reason, /no sarissa assessment record for "jussray\/JussPay"/);
});

test("assessment: dataset not supplied — UNVERIFIABLE, not a crash and not a confirmation", () => {
  const { summary } = run(recoveryClaim(), { withAssessments: false });
  assert.equal(summary.counts.UNVERIFIABLE, 1);
  assert.match(summary.unverifiable[0].reason, /was not supplied/);
});

test("assessment: a non-applicable dimension reproduces as null — CONFIRMED", () => {
  const claim = {
    id: "sarissa-jusspay-authtenancy-na",
    claim: "Sarissa scored JussPay authTenancy n/a",
    expected: null,
    reproduce: { kind: "assessment-dimension-score", dataset: "sarissa-assessments", repo: "jussray/JussPay", dimension: "authTenancy" },
  };
  const { summary } = run(claim);
  assert.equal(summary.counts.CONFIRMED, 1);
  assert.equal(summary.results[0].actualValue, null);
});

test("assessment: the ci basis embeds the row's workflows_present string — dynamic basis reproduces", () => {
  const claim = {
    id: "sarissa-jusspay-ci-40",
    claim: "Sarissa scored JussPay ci 40",
    expected: 40,
    reproduce: { kind: "assessment-dimension-score", dataset: "sarissa-assessments", repo: "jussray/JussPay", dimension: "ci" },
  };
  const { summary } = run(claim);
  assert.equal(summary.counts.CONFIRMED, 1);
});

test("assessment: record and inputs agree but the CLAIM is wrong — CONTRADICTED against the claim", () => {
  const { summary } = run(recoveryClaim(45));
  assert.equal(summary.counts.CONTRADICTED, 1);
  assert.equal(summary.contradicted[0].actualValue, 90);
  assert.equal(summary.contradicted[0].claimedValue, 45);
});

test("sarissa port: dimension rules pin the published branches (drift alarm)", () => {
  const row = jusspayRow();
  assert.deepEqual(scoreSarissaDimension(row, "recovery"), { score: 90, basis: "restore/rollback NOT demonstrated" });
  assert.deepEqual(scoreSarissaDimension(row, "evidenceShape"), { score: 90, basis: "no evidence component and no contract-shaped receipts" });
  assert.deepEqual(scoreSarissaDimension(row, "billingExposure"), { score: 75, basis: "billing component present while deployment binding and evidence shape are unverified" });
  assert.deepEqual(scoreSarissaDimension(row, "deploymentBinding"), { score: 85, basis: "production deployment NOT verified against exact head commit" });
  assert.deepEqual(scoreSarissaDimension(row, "tests"), { score: 45, basis: "test surface present; pass state not observed by audit (presence floor)" });
  assert.deepEqual(
    sarissaDimensionFingerprint({ ...scoreSarissaDimension(row, "recovery"), weight: 10, criterion: "sarissa/recovery", applicable: true }),
    { score: 90, basis: "restore/rollback NOT demonstrated", weight: 10, criterion: "sarissa/recovery", applicable: true },
  );
  // auth branches: applicable only with a data/api surface; verified beats presence.
  const authRow = jusspayRow({ components: { ...row.components, database: true, authentication: true, authorization: true } });
  assert.deepEqual(scoreSarissaDimension(authRow, "authTenancy"), { score: 60, basis: "authentication+authorization present, tenant isolation NOT verified" });
  assert.deepEqual(scoreSarissaDimension(jusspayRow({ auth_verified: true, components: authRow.components }), "authTenancy"), { score: 10, basis: "auth_verified=true" });
});
