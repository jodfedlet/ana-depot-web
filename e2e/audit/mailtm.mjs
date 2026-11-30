#!/usr/bin/env node
/**
 * A throwaway test inbox for the audit, implementing the E2E_INBOX_COMMAND contract (e2e/config.mjs) on the public mail.tm service.
 *   node e2e/audit/mailtm.mjs create <local-part>                       -> creates <local-part>@<domain>, prints the address
 *   node e2e/audit/mailtm.mjs <address> <sinceEpochMs> <subjectFragment> -> prints the first link of the newest matching message (exit 1 when there is none yet)
 * Mailbox credentials are random and kept only in $E2E_STATE_DIR/mailtm.json (mode 600), never printed and never part of the evidence archive.
 * Only test traffic goes through it: addresses are visibly e2e-*, and nothing about real customers is ever sent. A third-party service by design: do not use it for anything private.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const API = "https://api.mail.tm";
const STATE = path.join(process.env.E2E_STATE_DIR ?? "/tmp/ana-e2e", "mailtm.json");
const load = () => { try { return JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { return {}; } };
const save = (d) => { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(d), { mode: 0o600 }); };
const call = async (method, p, body, token) => {
  const res = await fetch(`${API}${p}`, { method, headers: { "Content-Type": "application/json", Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  return { status: res.status, json: text ? (() => { try { return JSON.parse(text); } catch { return null; } })() : null };
};

const [a, b, c] = process.argv.slice(2);
if (a === "create") {
  if (!/^e2e-[a-z0-9-]{3,40}$/.test(b ?? "")) { console.error("the local part must look like e2e-<something>"); process.exit(2); }
  const domains = await call("GET", "/domains");
  const domain = domains.json?.["hydra:member"]?.[0]?.domain;
  if (!domain) { console.error("mail.tm offers no domain"); process.exit(1); }
  const address = `${b}@${domain}`;
  const password = crypto.randomBytes(18).toString("base64url");
  const r = await call("POST", "/accounts", { address, password });
  if (r.status !== 201) { console.error(`could not create the mailbox (${r.status})`); process.exit(1); }
  const db = load(); db[address] = password; save(db);
  console.log(address);
} else if (a && b && c !== undefined) {
  const password = load()[a];
  if (!password) { console.error("unknown mailbox (create it first)"); process.exit(1); }
  const tok = await call("POST", "/token", { address: a, password });
  const token = tok.json?.token;
  if (!token) { console.error(`mailbox sign-in failed (${tok.status})`); process.exit(1); }
  const list = await call("GET", "/messages", undefined, token);
  const since = Number(b);
  const hit = (list.json?.["hydra:member"] ?? []).filter((m) => Date.parse(m.createdAt) >= since - 5000 && String(m.subject ?? "").toLowerCase().includes(String(c).toLowerCase())).sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt))[0];
  if (!hit) process.exit(1);
  const msg = await call("GET", `/messages/${hit.id}`, undefined, token);
  const html = Array.isArray(msg.json?.html) ? msg.json.html.join("\n") : String(msg.json?.html ?? "");
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const link = links.find((l) => /\/auth\/v1\/verify|\/auth\/v1\/recover/.test(l)) ?? links[0] ?? (String(msg.json?.text ?? "").match(/https?:\/\/\S+/) ?? [])[0];
  if (!link) process.exit(1);
  console.log(JSON.stringify({ link, subject: hit.subject, receivedAt: hit.createdAt }));
} else {
  console.error("usage: mailtm.mjs create <e2e-name> | mailtm.mjs <address> <sinceEpochMs> <subjectFragment>");
  process.exit(2);
}
