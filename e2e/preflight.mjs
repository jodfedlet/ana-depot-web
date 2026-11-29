#!/usr/bin/env node
/** Prints the E2E environment (hosted project REF, URLs, capabilities, what is blocked and why). Never prints a secret. Exit: 0 = full acceptance possible, 3 = partial (blocked scenarios), 2 = invalid configuration. */
import fs from "node:fs";
import { describeE2e, withApplicationConfig } from "./config.mjs";

const dotEnv = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const env = withApplicationConfig(process.env, dotEnv);
const d = describeE2e(env);
console.log("E2E environment");
for (const [k, v] of Object.entries(d.environment)) console.log(`  ${k.padEnd(36)} ${v}`);
console.log("capabilities");
for (const [k, v] of Object.entries(d.capabilities)) console.log(`  ${(v ? "READY  " : "BLOCKED")} ${k}`);
if (d.problems.length) { console.log("problems"); d.problems.forEach((p) => console.log(`  - ${p}`)); }
if (d.blocked.length) { console.log("blocked scenarios and what each needs"); d.blocked.forEach((b) => console.log(`  - ${b.scenario}\n      needs: ${b.needs.join(", ")}`)); }
process.exit(d.problems.length ? 2 : d.blocked.length ? 3 : 0);
