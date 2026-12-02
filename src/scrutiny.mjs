/**
 * Medusa scrutiny engine — lifecycle stage 4 (scrutiny).
 *
 * Takes claims that carry an evidence status (starting with "VERIFIED"
 * claims) plus a machine-readable reproduction descriptor, REPRODUCES the
 * evidence from the underlying data (matrix JSON datasets, repo files),
 * and classifies each claim:
 *
 *   CONFIRMED     — the reproduction yields exactly the claimed value.
 *   CONTRADICTED  — the reproduction yields a different value; both
 *                   numbers are recorded. A contradiction is a finding,
 *                   never smoothed over.
 *   UNVERIFIABLE  — the cited source cannot be re-read (missing file,
 *                   unreadable dataset, or a source that was blocked at
 *                   audit time, e.g. GitHub HTTP 429). The reason is
 *                   named. A rate limit is unverifiable-NOW, never
 *                   confirmed.
 *
 * One EvidenceReceipt is emitted per checked claim (criterion = the
 * claim). Receipt status mapping: CONFIRMED/CONTRADICTED -> VERIFIED
 * (the evidence itself was reproduced and read); UNVERIFIABLE ->
 * UNKNOWN, or BLOCKED when the named reason is a rate limit / hard
 * stop. Receipts are non-authorizing: authorizationGranted is the
 * literal false, enforced by src/receipt.mjs.
 *
 * Reproducer kinds: the matrix kinds (repo-total, component-total,
 * field-true-count, repo-field, repo-component-count, unread-count,
 * family-count, component-schema-size), zip-count over a directory,
 * and assessment-dimension-score — which re-derives a Sarissa
 * dimension score from the assessment record's own inputs (the audit
 * matrix row at the exact head the record binds) under Sarissa's
 * published rules, and confirms only on exact reproduction of the
 * score AND the dimension fingerprint (score + basis + weight +
 * criterion + applicable). A record that does not reproduce from its
 * inputs is CONTRADICTED with both fingerprints recorded, never
 * smoothed; absent inputs are UNVERIFIABLE with the absence named.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createReceipt, validateReceipt } from "./receipt.mjs";

export const CLASSIFICATIONS = Object.freeze(["CONFIRMED", "CONTRADICTED", "UNVERIFIABLE"]);

/** Merge a base matrix with a re-audit matrix by repo key (re-audit wins). */
export function mergeMatrices(base, reaudit) {
  const merged = new Map();
  for (const r of base?.repos ?? []) merged.set(r.repo, r);
  for (const r of reaudit?.repos ?? []) merged.set(r.repo, r);
  return { components: base?.components ?? [], repos: [...merged.values()] };
}

function datasetFor(name, datasets) {
  if (!datasets || !(name in datasets)) {
    return { error: `dataset "${name}" was not supplied / cannot be re-read` };
  }
  const ds = datasets[name];
  if (!ds || !Array.isArray(ds.repos)) {
    return { error: `dataset "${name}" is unreadable (no repos array)` };
  }
  return { ds };
}

/* ------------------------------------------------------------------ */
/* Sarissa assessment-record reproduction.                             */
/*                                                                     */
/* Sarissa's dimension rules are published in its engine               */
/* (sarissa-work/engine/src/scorer.mjs, "sarissa scorer v1"): every    */
/* branch is a function of named audit-matrix row fields only. Medusa  */
/* cannot import another repo's engine, so the dimension rules are     */
/* re-implemented here, behavior-identical to the source. If Sarissa's */
/* rules ever change, this port — and the pin tests in                 */
/* test/assessment-reproducer.test.mjs — must change with them; a      */
/* silent rule drift on either side turns reproductions CONTRADICTED,  */
/* which is the intended alarm. Overall/band are NOT re-derived here:  */
/* they depend on assessedAt and spot-check modifiers, and this kind   */
/* judges dimension claims only.                                       */
/* ------------------------------------------------------------------ */

export const SARISSA_DIMENSIONS = Object.freeze([
  { key: "evidenceShape", criterion: "sarissa/evidence-shape", weight: 20 },
  { key: "authTenancy", criterion: "sarissa/auth-tenancy", weight: 20 },
  { key: "tests", criterion: "sarissa/tests", weight: 15 },
  { key: "ci", criterion: "sarissa/ci", weight: 15 },
  { key: "deploymentBinding", criterion: "sarissa/deployment-binding", weight: 15 },
  { key: "recovery", criterion: "sarissa/recovery", weight: 10 },
  { key: "billingExposure", criterion: "sarissa/billing-exposure", weight: 5 },
]);

function sarissaAuthApplicable(row) {
  const c = row.components ?? {};
  return Boolean(c.database || c.authentication || c.api || c.backend);
}

/** Re-derive one Sarissa dimension { score, basis } from a matrix row. */
export function scoreSarissaDimension(row, key) {
  const c = row.components ?? {};
  switch (key) {
    case "evidenceShape":
      return row.evidence_receipt_shape
        ? { score: 10, basis: "evidence_receipt_shape=true" }
        : c.evidence
          ? { score: 55, basis: "evidence component present but NOT in shared EvidenceReceipt shape" }
          : { score: 90, basis: "no evidence component and no contract-shaped receipts" };
    case "authTenancy":
      if (!sarissaAuthApplicable(row)) {
        return { score: null, basis: "not applicable: no database/authentication/api/backend component counted" };
      }
      if (row.auth_verified) return { score: 10, basis: "auth_verified=true" };
      if (c.authentication && c.authorization) {
        return { score: 60, basis: "authentication+authorization present, tenant isolation NOT verified" };
      }
      if (c.authentication || c.authorization) {
        return { score: 75, basis: "partial auth surface present, tenant isolation NOT verified" };
      }
      return { score: 95, basis: "data/api surface present with no counted authentication/authorization; isolation NOT verified" };
    case "tests":
      return c.tests
        ? { score: 45, basis: "test surface present; pass state not observed by audit (presence floor)" }
        : { score: 90, basis: "no test component counted" };
    case "ci":
      return c.ci_workflows
        ? { score: 40, basis: `CI workflows present (${row.workflows_present ?? "count unknown"}); posture UNKNOWN (presence floor)` }
        : { score: 85, basis: "no CI workflows counted" };
    case "deploymentBinding":
      return row.deploy_verified_exact_commit
        ? { score: 10, basis: "deploy_verified_exact_commit=true" }
        : { score: 85, basis: "production deployment NOT verified against exact head commit" };
    case "recovery":
      return row.recovery_demonstrated
        ? { score: 10, basis: "recovery_demonstrated=true" }
        : c.recovery
          ? { score: 60, basis: "recovery component present, restore NOT demonstrated" }
          : { score: 90, basis: "restore/rollback NOT demonstrated" };
    case "billingExposure":
      return c.billing
        ? { score: 75, basis: "billing component present while deployment binding and evidence shape are unverified" }
        : { score: null, basis: "not applicable: no billing component counted" };
    default:
      return null;
  }
}

/**
 * The comparable unit of a Sarissa dimension: score + basis + weight +
 * criterion + applicable, built through this one function on both the
 * recorded and the re-derived side so key order can never drift the
 * comparison.
 */
export function sarissaDimensionFingerprint(dim) {
  return {
    score: dim.score ?? null,
    basis: dim.basis,
    weight: dim.weight,
    criterion: dim.criterion,
    applicable: dim.applicable,
  };
}

function fullRepoName(repo) {
  return repo.includes("/") ? repo : `jussray/${repo}`;
}

/** Assessment datasets are a bare array of records (or { assessments }). */
function assessmentRecords(datasets, name) {
  if (!datasets || !(name in datasets)) {
    return { error: `assessment dataset "${name}" was not supplied / cannot be re-read` };
  }
  const ds = datasets[name];
  const records = Array.isArray(ds) ? ds : ds?.assessments;
  if (!Array.isArray(records)) {
    return { error: `assessment dataset "${name}" is unreadable (no assessments array)` };
  }
  return { records };
}

/**
 * Reproduce one claim's evidence. Returns
 * { actual } on success or { unverifiable: reason } when the source
 * cannot be re-read.
 */
export function reproduce(claim, datasets, fsRoot) {
  const d = claim.reproduce ?? {};
  switch (d.kind) {
    case "repo-total": {
      const { ds, error } = datasetFor(d.dataset, datasets);
      if (error) return { unverifiable: error };
      return { actual: ds.repos.length, method: `count repos[] in ${d.dataset} dataset` };
    }
    case "component-total": {
      const { ds, error } = datasetFor(d.dataset, datasets);
      if (error) return { unverifiable: error };
      return {
        actual: ds.repos.reduce((n, r) => n + (r.components?.[d.component] ? 1 : 0), 0),
        method: `count repos with components.${d.component} === true in ${d.dataset} dataset`,
      };
    }
    case "field-true-count": {
      const { ds, error } = datasetFor(d.dataset, datasets);
      if (error) return { unverifiable: error };
      return {
        actual: ds.repos.reduce((n, r) => n + (r[d.field] === true ? 1 : 0), 0),
        method: `count repos with ${d.field} === true in ${d.dataset} dataset`,
      };
    }
    case "repo-field": {
      const { ds, error } = datasetFor(d.dataset, datasets);
      if (error) return { unverifiable: error };
      const repo = ds.repos.find((r) => r.repo === d.repo);
      if (!repo) return { unverifiable: `repo "${d.repo}" not present in ${d.dataset} dataset` };
      if (repo[d.field] === undefined || repo[d.field] === "UNKNOWN") {
        return {
          unverifiable: `repo "${d.repo}" field ${d.field} is UNKNOWN in the source (audit was blocked, e.g. GitHub HTTP 429) — cannot be re-read from the underlying data`,
        };
      }
      return { actual: repo[d.field], method: `read ${d.field} of "${d.repo}" in ${d.dataset} dataset` };
    }
    case "repo-component-count": {
      const { ds, error } = datasetFor(d.dataset, datasets);
      if (error) return { unverifiable: error };
      const repo = ds.repos.find((r) => r.repo === d.repo);
      if (!repo) return { unverifiable: `repo "${d.repo}" not present in ${d.dataset} dataset` };
      return {
        actual: Object.values(repo.components ?? {}).reduce((n, v) => n + (v ? 1 : 0), 0),
        method: `sum true values in components{} of "${d.repo}" in ${d.dataset} dataset`,
      };
    }
    case "unread-count": {
      const { ds, error } = datasetFor(d.dataset, datasets);
      if (error) return { unverifiable: error };
      // "Unread" in the source data is encoded two ways: head_sha as the
      // string "UNKNOWN" (most lanes) and as JSON null (intelligence
      // lane). Both mean the head was never read; count both.
      return {
        actual: ds.repos.filter((r) => r.head_sha === "UNKNOWN" || r.head_sha === null).length,
        method: `count repos with head_sha === "UNKNOWN" or null in ${d.dataset} dataset`,
      };
    }
    case "family-count": {
      const { ds, error } = datasetFor(d.dataset, datasets);
      if (error) return { unverifiable: error };
      return {
        actual: ds.repos.filter((r) => r.family === d.family).length,
        method: `count repos with family === "${d.family}" in ${d.dataset} dataset`,
      };
    }
    case "component-schema-size": {
      const { ds, error } = datasetFor(d.dataset, datasets);
      if (error) return { unverifiable: error };
      return {
        actual: (ds.components ?? []).length,
        method: `length of components[] schema list in ${d.dataset} dataset`,
      };
    }
    case "zip-count": {
      if (!fsRoot || !existsSync(fsRoot)) {
        return { unverifiable: `directory "${fsRoot}" cannot be re-read (not found)` };
      }
      const zips = readdirSync(fsRoot).filter((f) => f.toLowerCase().endsWith(".zip"));
      return { actual: zips.length, method: `count *.zip files in ${fsRoot}: ${zips.join(", ")}` };
    }
    case "assessment-dimension-score": {
      const { records, error } = assessmentRecords(datasets, d.dataset);
      if (error) return { unverifiable: error };
      const dimDef = SARISSA_DIMENSIONS.find((x) => x.key === d.dimension);
      if (!dimDef) return { unverifiable: `unknown sarissa dimension "${d.dimension}"` };
      const record = records.find(
        (r) => r.repository && fullRepoName(r.repository) === fullRepoName(d.repo ?? ""),
      );
      if (!record) {
        return { unverifiable: `no sarissa assessment record for "${d.repo}" in ${d.dataset} dataset — the assessed record is absent` };
      }
      const recorded = record.dimensions?.[d.dimension];
      if (!recorded) {
        return { unverifiable: `assessment record for "${record.repository}" carries no dimension "${d.dimension}"` };
      }
      // The assessment's own inputs: the audit matrix row it was scored
      // from, identified by repo AND the exact head the record binds. A
      // row at any other head is a superseded input, not this record's
      // input — absent inputs are UNVERIFIABLE, never re-derived anyway.
      const inputsName = d.inputsDataset ?? (datasets && "merged" in datasets ? "merged" : "original");
      const { ds, error: inErr } = datasetFor(inputsName, datasets);
      if (inErr) return { unverifiable: `assessment inputs cannot be re-read: ${inErr}` };
      const rows = ds.repos.filter(
        (r) => r.repo && fullRepoName(r.repo) === fullRepoName(record.repository),
      );
      const row = rows.find((r) => r.head_sha === record.headSHA);
      if (!row) {
        return {
          unverifiable:
            rows.length === 0
              ? `no audit matrix row for "${record.repository}" in ${inputsName} dataset — the assessment's inputs are absent`
              : `audit matrix row for "${record.repository}" in ${inputsName} dataset is at head ${rows[0].head_sha}, but the assessment binds head ${record.headSHA} — the assessed inputs are absent (superseded row)`,
        };
      }
      const derived = scoreSarissaDimension(row, d.dimension);
      const derivedFp = sarissaDimensionFingerprint({
        ...derived,
        weight: dimDef.weight,
        criterion: dimDef.criterion,
        applicable: derived.score !== null,
      });
      const recordedFp = sarissaDimensionFingerprint(recorded);
      const method =
        `re-derive sarissa ${d.dimension} from the audit matrix row for "${record.repository}" ` +
        `@ ${record.headSHA} in ${inputsName} dataset (sarissa scorer v1 rules) and compare ` +
        `score + dimension fingerprint against the record in ${d.dataset} dataset`;
      if (JSON.stringify(derivedFp) !== JSON.stringify(recordedFp)) {
        return {
          actual: derivedFp.score,
          method,
          contradicted:
            `assessment record does not reproduce from its own inputs: ` +
            `re-derived fingerprint ${JSON.stringify(derivedFp)} vs recorded ${JSON.stringify(recordedFp)}`,
        };
      }
      return { actual: derivedFp.score, method };
    }
    default:
      return { unverifiable: `no reproduction method implemented for kind "${d.kind}"` };
  }
}

export function classify(claim, datasets, fsRoot) {
  const rep = reproduce(claim, datasets, fsRoot);
  if (rep.unverifiable) {
    return {
      id: claim.id,
      claim: claim.claim,
      claimedValue: claim.expected,
      actualValue: null,
      classification: "UNVERIFIABLE",
      reproductionMethod: rep.unverifiable,
      reason: rep.unverifiable,
    };
  }
  if (rep.contradicted) {
    // The reproduction ran and the source record disagrees with its own
    // inputs (e.g. an assessment record that does not re-derive). Both
    // values are on the result; the contradiction is the finding.
    return {
      id: claim.id,
      claim: claim.claim,
      claimedValue: claim.expected,
      actualValue: rep.actual ?? null,
      classification: "CONTRADICTED",
      reproductionMethod: rep.method,
      reason: rep.contradicted,
    };
  }
  const confirmed = rep.actual === claim.expected;
  return {
    id: claim.id,
    claim: claim.claim,
    claimedValue: claim.expected,
    actualValue: rep.actual,
    classification: confirmed ? "CONFIRMED" : "CONTRADICTED",
    reproductionMethod: rep.method,
    reason: confirmed
      ? "reproduction matches the claimed value"
      : `reproduction yields ${JSON.stringify(rep.actual)}, claim states ${JSON.stringify(claim.expected)}`,
  };
}

/**
 * Run a full scrutiny pass: classify every claim and emit one
 * EvidenceReceipt per claim plus a summary record.
 */
export function scrutinize({ claims, datasets, fsRoot, commitSHA, observedAt }) {
  const results = claims.map((c) => classify(c, datasets, fsRoot));
  const receipts = results.map((r, i) => {
    const blocked = r.classification === "UNVERIFIABLE" && /429|rate limit|hard stop/i.test(r.reason);
    const status =
      r.classification === "UNVERIFIABLE" ? (blocked ? "BLOCKED" : "UNKNOWN") : "VERIFIED";
    return createReceipt({
      application: "medusa",
      repository: "jussray/medusa",
      commitSHA,
      criterion: claims[i].claim,
      observedAt,
      evidenceSource:
        `medusa scrutiny: ${r.reproductionMethod}; ` +
        `claimed=${JSON.stringify(r.claimedValue)} reproduced=${JSON.stringify(r.actualValue)} ` +
        `classification=${r.classification}`,
      status,
      authorizationGranted: false,
    });
  });
  for (const receipt of receipts) {
    const v = validateReceipt(receipt);
    if (!v.valid) throw new Error("emitted receipt failed validation: " + v.errors.join(", "));
  }
  const counts = { CONFIRMED: 0, CONTRADICTED: 0, UNVERIFIABLE: 0 };
  for (const r of results) counts[r.classification] += 1;
  const summary = {
    application: "medusa",
    engine: "medusa-scrutiny/0.1.0",
    observedAt,
    commitSHA,
    claimsChecked: results.length,
    counts,
    contradicted: results.filter((r) => r.classification === "CONTRADICTED"),
    unverifiable: results.filter((r) => r.classification === "UNVERIFIABLE"),
    results,
    authorizationGranted: false,
  };
  return { summary, receipts };
}

export function loadDataset(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}
