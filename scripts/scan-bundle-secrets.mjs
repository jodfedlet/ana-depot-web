#!/usr/bin/env node
/**
 * Scans the BUILT static site (dist/: every file there ships to browsers, source maps included) for secret material. Run after `npm run build`:
 *   node scripts/scan-bundle-secrets.mjs [--dir=dist] [extra-literal-secret ...]   (extra literals, e.g. a local service key, are matched verbatim and never printed)
 * Exit 1 when anything is found. Library code legitimately contains the PREFIXES "sb_secret_" / "service_role" (key validators), so the patterns look for whole keys.
 * A JWT is reported only when its payload says `service_role` (the legacy Supabase anon key is a public JWT by design).
 */
import fs from "node:fs";
import path from "node:path";

const patterns = {
  "Supabase secret key": /sb_secret_[A-Za-z0-9_-]{20,}/,
  "database URL with credentials": /postgres(ql)?:\/\/[^\s"'`@/]+:[^\s"'`@/]+@/,
  "JDBC URL": /jdbc:postgresql:/,
  "AWS/R2 access key id": /AKIA[0-9A-Z]{12,}/,
  "private key block": /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/,
  "secret env name": /(SUPABASE_SERVICE_ROLE|R2_SECRET_ACCESS_KEY|SPRING_DATASOURCE_PASSWORD|STRIPE_SECRET_KEY|sk_live_[A-Za-z0-9]{10,}|sk_test_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,})/,
};
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{5,}/g;
const privilegedJwt = (text) => {
  for (const m of text.matchAll(JWT)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
      if (payload?.role === "service_role" || payload?.role === "supabase_admin") return true;
    } catch { /* not a JWT payload */ }
  }
  return false;
};

const args = process.argv.slice(2);
const dir = (args.find((a) => a.startsWith("--dir=")) ?? "--dir=dist").slice(6);
const literals = args.filter((a) => a && !a.startsWith("--"));
if (!fs.existsSync(dir)) { console.error(`${dir} does not exist: run npm run build first`); process.exit(2); }

function* files(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.(js|mjs|css|html|json|txt|map|xml|webmanifest)$|^_headers$|^_redirects$/.test(e.name)) yield p;
  }
}

const found = [];
let scanned = 0;
for (const file of files(dir)) {
  scanned++;
  const text = fs.readFileSync(file, "utf8");
  for (const [name, re] of Object.entries(patterns)) if (re.test(text)) found.push(`${file}: ${name}`);
  if (privilegedJwt(text)) found.push(`${file}: a service-role JWT`);
  for (const lit of literals) if (text.includes(lit)) found.push(`${file}: a supplied secret literal`);
}
console.log(`scanned ${scanned} files in ${dir}`);
if (found.length) {
  console.error(found.join("\n"));
  process.exit(1);
}
console.log("no secret material found in the build output");
