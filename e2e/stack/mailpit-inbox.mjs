#!/usr/bin/env node
/**
 * E2E_INBOX_COMMAND for the LOCAL Supabase stack (../ana-depot-api/docs/local-supabase.md): reads the verification link from Mailpit, the stack's mail catcher.
 * Contract (docs/e2e.md): `<command> <address> <sinceEpochMs> <subjectFragment>` prints the link of the newest matching message, or exits 1 (the suite retries).
 *
 *   export E2E_INBOX_COMMAND="node e2e/stack/mailpit-inbox.mjs" E2E_CUSTOMER_EMAIL_TEMPLATE='e2e+{run}@ana-depot.test'
 *   MAILPIT_URL (default http://127.0.0.1:54324) — loopback only: this adapter never reads a real mailbox.
 */
const [address, since = "0", subject = ""] = process.argv.slice(2);
const base = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
if (!address) { console.error("usage: mailpit-inbox.mjs <address> [sinceEpochMs] [subjectFragment]"); process.exit(2); }
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) { console.error("MAILPIT_URL must be a loopback URL"); process.exit(2); }

const res = await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=20`);
if (!res.ok) process.exit(1);
const { messages = [] } = await res.json();
const match = messages
  .filter((m) => Date.parse(m.Created) >= Number(since) - 2000 && (!subject || (m.Subject ?? "").toLowerCase().includes(subject.toLowerCase())))
  .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created))[0];
if (!match) process.exit(1);
const full = await (await fetch(`${base}/api/v1/message/${match.ID}`)).json();
const html = String(full.HTML ?? "").replace(/&amp;/g, "&");
const link = (html.match(/href="([^"]*(?:token_hash|\/auth\/v1\/verify)[^"]*)"/) ?? String(full.Text ?? "").match(/https?:\/\/\S*(?:token_hash|\/auth\/v1\/verify)\S*/))?.[1] ?? null;
if (!link) process.exit(1);
console.log(link);
