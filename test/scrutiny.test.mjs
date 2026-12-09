import { test } from "node:test";
import assert from "node:assert/strict";
import { createReceipt, validateReceipt } from "../src/receipt.mjs";
import { mergeMatrices, scrutinize } from "../src/scrutiny.mjs";

const SHA = "be1cb181ab2892685c8f38d8858a33d7f6048f4c";
const NOW = "2026-12-02T18:15:00.000Z";

function receiptFields(overrides = {}) {
  return {
    application: "medusa",
    repository: "jussray/medusa",
    commitSHA: SHA,
    criterion: "example claim",
    observedAt: NOW,
    evidenceSource: "medusa scrutiny test fixture",
    status: "VERIFIED",
    authorizationGranted: false,
    ...overrides,
  };
}

test("validator: a well-formed receipt validates and is non-authorizing", () => {
  const r = createReceipt(receiptFields());
  assert.equal(r.authorizationGranted, false);
  assert.deepEqual(validateReceipt(r), { valid: true, errors: [] });
});

test("validator: authorizationGranted:true is refused at issuance", () => {
  assert.throws(() => createReceipt(receiptFields({ authorizationGranted: true })), /non-authorizing/);
});

test("validator: tampering after issuance fails with HASH_MISMATCH", () => {
  const r = createReceipt(receiptFields());
  const v = validateReceipt({ ...r, criterion: "a different claim" });
  assert.equal(v.valid, false);
  assert.ok(v.errors.includes("HASH_MISMATCH"));
});

test("validator: unknown fields and bad statuses are rejected", () => {
  const r = createReceipt(receiptFields());
  assert.equal(validateReceipt({ ...r, extra: 1 }).valid, false);
  assert.throws(() => createReceipt(receiptFields({ status: "MAYBE" })), /INVALID_STATUS/);
});

const fixtureBase = {
  components: ["tests", "docs"],
  repos: [
    { repo: "a", family: "cybersecurity", head_sha: "a".repeat(40), components: { tests: true, docs: true }, components_present_count: 2, evidence_receipt_shape: false },
    { repo: "b", family: "cybersecurity", head_sha: "UNKNOWN", components: { tests: false, docs: true }, components_present_count: 1, evidence_receipt_shape: false },
  ],
};

function run(claims) {
  return scrutinize({
    claims,
    datasets: { original: fixtureBase, merged: mergeMatrices(fixtureBase, null) },
    fsRoot: undefined,
    commitSHA: SHA,
    observedAt: NOW,
  });
}

test("checker: a claim whose evidence reproduces is CONFIRMED", () => {
  const { summary } = run([
    { id: "t", claim: "tests in 1 repo", expected: 1, reproduce: { kind: "component-total", component: "tests", dataset: "original" } },
  ]);
  assert.equal(summary.counts.CONFIRMED, 1);
});

test("checker: GUARD — a planted false claim must classify CONTRADICTED", () => {
  const { summary } = run([
    { id: "planted", claim: "tests in 99 repos (planted false claim)", expected: 99, reproduce: { kind: "component-total", component: "tests", dataset: "original" } },
  ]);
  assert.equal(summary.counts.CONTRADICTED, 1);
  assert.equal(summary.contradicted[0].actualValue, 1);
  assert.equal(summary.contradicted[0].claimedValue, 99);
});

test("checker: a claim whose source is UNKNOWN (blocked at audit time) is UNVERIFIABLE, never confirmed", () => {
  const { summary, receipts } = run([
    { id: "u", claim: "repo b head was read", expected: "a readable head SHA", reproduce: { kind: "repo-field", repo: "b", field: "head_sha", dataset: "original" } },
  ]);
  assert.equal(summary.counts.UNVERIFIABLE, 1);
  // The named reason is the audit-time block (HTTP 429), so the receipt
  // status is BLOCKED — unverifiable-now, never VERIFIED/confirmed.
  assert.equal(receipts[0].status, "BLOCKED");
});

test("checker: every checked claim emits exactly one valid, non-authorizing receipt", () => {
  const claims = [
    { id: "t", claim: "tests in 1 repo", expected: 1, reproduce: { kind: "component-total", component: "tests", dataset: "original" } },
    { id: "p", claim: "docs in 5 repos (planted false claim)", expected: 5, reproduce: { kind: "component-total", component: "docs", dataset: "original" } },
  ];
  const { summary, receipts } = run(claims);
  assert.equal(receipts.length, 2);
  assert.equal(summary.claimsChecked, 2);
  for (const r of receipts) {
    assert.equal(r.authorizationGranted, false);
    assert.equal(validateReceipt(r).valid, true);
    assert.equal(r.criterion.length > 0, true);
  }
});

test("checker: unread-count treats both UNKNOWN-string and null heads as unread", () => {
  const ds = {
    components: [],
    repos: [
      { repo: "x", head_sha: "UNKNOWN", components: {} },
      { repo: "y", head_sha: null, components: {} },
      { repo: "z", head_sha: "c".repeat(40), components: {} },
    ],
  };
  const { summary } = scrutinize({
    claims: [{ id: "u13", claim: "2 repos unread", expected: 2, reproduce: { kind: "unread-count", dataset: "original" } }],
    datasets: { original: ds, merged: ds },
    fsRoot: undefined,
    commitSHA: SHA,
    observedAt: NOW,
  });
  assert.equal(summary.counts.CONFIRMED, 1);
});

test("merge: re-audit rows supersede base rows by repo key", () => {
  const reaudit = { repos: [{ repo: "a", family: "cybersecurity", head_sha: "b".repeat(40), components: { tests: true, docs: false }, evidence_receipt_shape: false }] };
  const merged = mergeMatrices(fixtureBase, reaudit);
  assert.equal(merged.repos.length, 2);
  assert.equal(merged.repos.find((r) => r.repo === "a").head_sha, "b".repeat(40));
});
