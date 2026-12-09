#!/usr/bin/env node
/**
 * OWASP ZAP against the LOCAL stack only (docs/testing/security.md). Two separate modes:
 *   baseline   PASSIVE: zap-baseline.py spiders the web app and reports what the responses reveal (headers, cookies, CSP, information leaks);
 *              zap-api-scan.py -S (safe mode = no attack) imports the API's generated OpenAPI document and passively checks every answer.
 *   active     ATTACKS (opt-in, `npm run test:security:active`): zap-full-scan.py on the web app and zap-api-scan.py (active) on the API.
 *              It sends hostile input to the local test stack; never point it at a shared or hosted environment (refused below).
 * Policy: a High alert fails; a Medium alert fails unless testing/security/zap-accepted.json accepts it with a reason; Low/Informational are reported.
 *   WEB_URL API_URL (loopback)   ZAP_OUT (report folder)   ZAP_IMAGE (default ghcr.io/zaproxy/zaproxy:stable)   OPENAPI_FILE (default ../ana-depot-api/target/openapi/openapi.json)
 * Exit: 0 policy met, 1 policy failed, 2 could not run.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const MODE = process.argv[2] ?? "baseline";
const OUT = path.resolve(process.env.ZAP_OUT ?? `artifacts/testing/zap-${MODE}`);
const IMAGE = process.env.ZAP_IMAGE ?? "ghcr.io/zaproxy/zaproxy:stable";
const WEB = (process.env.WEB_URL ?? "").replace(/\/+$/, "");
const API = (process.env.API_URL ?? "").replace(/\/+$/, "");
const SPEC = path.resolve(ROOT, process.env.OPENAPI_FILE ?? "../ana-depot-api/target/openapi/openapi.json");
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;
fs.mkdirSync(OUT, { recursive: true });
fs.chmodSync(OUT, 0o777);   // the ZAP container writes its reports as its own user
const notRun = (why) => { console.log(`NOT RUN: ${why}`); fs.writeFileSync(path.join(OUT, "report.md"), `# ZAP ${MODE}\n\nNOT RUN: ${why}\n`); process.exit(2); };
if (!["baseline", "active"].includes(MODE)) notRun(`unknown mode '${MODE}' (baseline | active)`);
if (!LOCAL.test(WEB) || !LOCAL.test(API)) notRun(`WEB_URL '${WEB}' and API_URL '${API}' must both be local stack addresses: ZAP is only run against the local test stack`);
if (spawnSync("docker", ["image", "inspect", IMAGE], { stdio: "ignore" }).status !== 0) notRun(`the ZAP image ${IMAGE} is not present (node testing/run.mjs setup, or docker pull ${IMAGE})`);

/** A free local port for ZAP's own proxy: with host networking a fixed default port can already be taken (then ZAP terminates: "unable to start the main proxy"). */
const freePort = () => new Promise((resolve, reject) => { const srv = net.createServer(); srv.once("error", reject); srv.listen(0, "127.0.0.1", () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });
const zap = async (script, args, name) => {
  const port = await freePort();
  const r = spawnSync("docker", ["run", "--rm", "--network", "host", "-v", `${OUT}:/zap/wrk:rw`, ...(fs.existsSync(SPEC) ? ["-v", `${SPEC}:/zap/openapi.json:ro`] : []), IMAGE,
    script, ...args, "-P", String(port), "-J", `${name}.json`, "-r", `${name}.html`, "-w", `${name}.md`, "-I"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  fs.writeFileSync(path.join(OUT, `${name}.log`), `${r.stdout}\n${r.stderr}`);
  return r.status;
};
const runs = [];
if (MODE === "baseline") {
  runs.push(["web", await zap("zap-baseline.py", ["-t", `${WEB}/fr`, "-m", "3"], "web")]);
  if (fs.existsSync(SPEC)) runs.push(["api", await zap("zap-api-scan.py", ["-t", "/zap/openapi.json", "-f", "openapi", "-O", API, "-S"], "api")]);
  else runs.push(["api", null]);
} else {
  runs.push(["web", await zap("zap-full-scan.py", ["-t", `${WEB}/fr`, "-m", "5"], "web")]);
  if (fs.existsSync(SPEC)) runs.push(["api", await zap("zap-api-scan.py", ["-t", "/zap/openapi.json", "-f", "openapi", "-O", API], "api")]);
  else runs.push(["api", null]);
}

const accepted = JSON.parse(fs.readFileSync(path.join(HERE, "zap-accepted.json"), "utf8")).accepted;
const RISK = ["Informational", "Low", "Medium", "High"];
const findings = [];
const problems = [];
for (const [target, status] of runs) {
  const file = path.join(OUT, `${target}.json`);
  if (status === null) { problems.push(`${target}: no OpenAPI document at ${SPEC} (generate it: the API's OpenApiContractIntegrationTest), the API was not scanned`); continue; }
  if (!fs.existsSync(file)) { problems.push(`${target}: ZAP produced no report (exit ${status}; see ${target}.log)`); continue; }
  const report = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const site of report.site ?? []) for (const a of site.alerts ?? []) {
    const risk = Number(a.riskcode);
    const ok = accepted.find((x) => String(x.pluginId) === String(a.pluginid) && x.name === a.name && (!x.targets || x.targets.includes(target)));   // the exact alert, not its whole plugin (10055 covers every CSP finding)
    findings.push({ target, pluginId: a.pluginid, name: a.name, risk: RISK[risk], count: Number(a.count ?? a.instances?.length ?? 0), accepted: ok ? ok.reason : null,
      blocking: !ok && risk >= 2, example: a.instances?.[0]?.uri });
  }
}
const blocking = findings.filter((f) => f.blocking);
const md = [`# OWASP ZAP ${MODE} (${MODE === "baseline" ? "passive" : "ACTIVE"}) — local stack`, "",
  `Web: ${WEB}/fr · API: ${API} (OpenAPI document${fs.existsSync(SPEC) ? "" : " MISSING"}). Image: ${IMAGE}.`, "",
  `**${problems.length ? "INCOMPLETE" : blocking.length ? "FAILED" : "PASSED"}**: ${blocking.length} blocking alert(s) (High, or Medium not accepted), ${findings.length} alert type(s) in total.`, "",
  ...(problems.length ? ["## Could not run", "", ...problems.map((p) => `- ${p}`), ""] : []),
  "| Target | Risk | Alert (plugin) | Instances | Status | Example |", "|---|---|---|---|---|---|",
  ...findings.sort((a, b) => RISK.indexOf(b.risk) - RISK.indexOf(a.risk)).map((f) => `| ${f.target} | ${f.risk} | ${f.name} (${f.pluginId}) | ${f.count} | ${f.blocking ? "**BLOCKING**" : f.accepted ? `accepted: ${f.accepted}` : "reported"} | ${f.example ?? ""} |`), "",
  "Full reports: web.html / api.html (and .json, .md) next to this file."];
fs.writeFileSync(path.join(OUT, "report.md"), md.join("\n") + "\n");
fs.writeFileSync(path.join(OUT, "findings.json"), JSON.stringify({ mode: MODE, findings, problems }, null, 2));
console.log(md.join("\n"));
if (problems.length && !findings.length) process.exit(2);
process.exit(blocking.length || problems.length ? 1 : 0);
