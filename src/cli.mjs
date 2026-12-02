#!/usr/bin/env node
/**
 * Medusa scrutiny CLI.
 *
 * Usage:
 *   node src/cli.mjs --claims claims.json --matrix matrix.json \
 *     [--reaudit matrix-re-audit.json] [--assessments sarissa-assessments.json] \
 *     [--fs-root <dir>] \
 *     --commit <medusa head SHA> --out-scrutiny out.json --out-receipts receipts.json
 *
 * Datasets: "original" = the matrix as first published; "merged" =
 * original merged with the re-audit matrix by repo key (re-audit wins).
 * A claim names its dataset, so a superseded original figure is checked
 * against its own snapshot and a current-state figure against merged.
 * "--assessments" loads a Sarissa assessments file (bare array of
 * assessment records) as the "sarissa-assessments" dataset, which the
 * assessment-dimension-score reproducer kind reads; that kind re-derives
 * scores from the "merged" matrix dataset (or the claim's inputsDataset).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { loadDataset, mergeMatrices, scrutinize } from "./scrutiny.mjs";

function arg(name, required = false) {
  const i = process.argv.indexOf("--" + name);
  if (i === -1 || i + 1 >= process.argv.length) {
    if (required) throw new Error("missing required --" + name);
    return undefined;
  }
  return process.argv[i + 1];
}

const claims = JSON.parse(readFileSync(arg("claims", true), "utf8")).claims;
const base = loadDataset(arg("matrix", true));
const reauditPath = arg("reaudit");
const reaudit = reauditPath ? loadDataset(reauditPath) : null;
const datasets = {
  original: base,
  merged: reaudit ? mergeMatrices(base, reaudit) : base,
};
const assessmentsPath = arg("assessments");
if (assessmentsPath) datasets["sarissa-assessments"] = loadDataset(assessmentsPath);

const { summary, receipts } = scrutinize({
  claims,
  datasets,
  fsRoot: arg("fs-root"),
  commitSHA: arg("commit", true),
  observedAt: new Date().toISOString(),
});

writeFileSync(arg("out-scrutiny", true), JSON.stringify(summary, null, 2) + "\n");
writeFileSync(arg("out-receipts", true), JSON.stringify(receipts, null, 2) + "\n");
console.log(
  `medusa scrutiny: ${summary.claimsChecked} claims — ` +
    `${summary.counts.CONFIRMED} CONFIRMED / ${summary.counts.CONTRADICTED} CONTRADICTED / ` +
    `${summary.counts.UNVERIFIABLE} UNVERIFIABLE; ${receipts.length} receipts emitted`
);
