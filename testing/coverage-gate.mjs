#!/usr/bin/env node
/**
 * COVERAGE GATE: compares MEASURED coverage with the floors in testing/coverage-thresholds.json. Nothing is estimated: a report that is missing is reported as
 * NOT MEASURED and fails the gate (exit 2), it is never treated as a pass.
 *   node testing/coverage-gate.mjs --web <vitest coverage-summary.json> --api <jacoco.xml> [--out summary.json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
const floors = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "coverage-thresholds.json"), "utf8"));
const rows = [];
let missing = false;

if (args.web && fs.existsSync(args.web)) {
  const total = JSON.parse(fs.readFileSync(args.web, "utf8")).total;
  for (const [k, floor] of Object.entries(floors.web)) rows.push({ scope: "web", metric: k, measured: total[k].pct, floor, covered: total[k].covered, total: total[k].total });
} else { missing = true; rows.push({ scope: "web", metric: "all", measured: null, floor: null, note: `NOT MEASURED: ${args.web ?? "(no --web report)"} does not exist` }); }

if (args.api && fs.existsSync(args.api)) {
  const xml = fs.readFileSync(args.api, "utf8");
  const root = xml.slice(xml.lastIndexOf("</package>"));   // the report-level counters follow the last package
  for (const [k, floor] of Object.entries(floors.api)) {
    const m = new RegExp(`<counter type="${k.toUpperCase()}" missed="(\\d+)" covered="(\\d+)"/>`).exec(root);
    if (!m) { missing = true; rows.push({ scope: "api", metric: k, measured: null, floor, note: "NOT MEASURED: counter absent" }); continue; }
    const [missed, covered] = [Number(m[1]), Number(m[2])];
    rows.push({ scope: "api", metric: k, measured: Math.round((10000 * covered) / (missed + covered)) / 100, floor, covered, total: missed + covered });
  }
} else { missing = true; rows.push({ scope: "api", metric: "all", measured: null, floor: null, note: `NOT MEASURED: ${args.api ?? "(no --api report)"} does not exist` }); }

const below = rows.filter((r) => r.measured !== null && r.measured < r.floor);
for (const r of rows) console.log(r.measured === null ? `NOT MEASURED  ${r.scope} ${r.metric}  ${r.note}` : `${r.measured < r.floor ? "FAIL" : "PASS"}  ${r.scope} ${r.metric.padEnd(11)} ${String(r.measured).padStart(6)}%  (floor ${r.floor}%, ${r.covered}/${r.total})`);
if (args.out) { fs.mkdirSync(path.dirname(args.out), { recursive: true }); fs.writeFileSync(args.out, JSON.stringify({ rows, below, missing }, null, 2)); }
console.log(below.length ? `coverage gate failed: ${below.length} measurement(s) below the floor` : missing ? "coverage gate NOT RUN: a coverage report is missing" : "coverage gate passed");
process.exit(below.length ? 1 : missing ? 2 : 0);
