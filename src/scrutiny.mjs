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
