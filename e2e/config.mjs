/**
 * E2E configuration for the HOSTED Supabase platform. Pure functions (unit-tested in src/lib/e2e-config.test.ts): no network, no secrets printed.
 *
 * What the suites need, and which four environments they distinguish:
 *   1. Hosted Supabase Auth      SUPABASE_URL (https://<ref>.supabase.co) + SUPABASE_PUBLIC_KEY (publishable). Identities only. Named and declared a dedicated TEST project:
 *                                E2E_HOSTED_SUPABASE_PROJECT=<ref>, E2E_SUPABASE_DEDICATED_TEST_PROJECT=yes (see scripts/e2e-target-guard.mjs).
 *   2. Frontend under test       WEB_URL (a production build served locally).
 *   3. API under test            API_URL + E2E_TARGET_CONFIRM (a dedicated local API).
 *   4. Isolated test data        the dedicated local PostgreSQL behind that API (business data never touches the hosted project).
 * Credentials: STAFF_EMAIL / STAFF_PASSWORD (a dedicated, confirmed staff account of the hosted test project: the API's first administrator is that identity);
 * E2E_SUPABASE_SECRET_KEY (optional, SERVER-SIDE in the runner only, never sent to a browser: creates and removes dedicated test identities and assigns trusted roles);
 * a test inbox for the sign-up e-mail: E2E_INBOX_COMMAND (an executable that prints the verification link) and E2E_CUSTOMER_EMAIL_TEMPLATE (a dedicated address pattern with {run}).
 *
 * Nothing here has a default project, key, password or address: an unset variable blocks the scenarios that need it, and the report says which.
 */
export const REQUIRED_FOR = {
  surface: ["WEB_URL", "API_URL", "E2E_TARGET_CONFIRM"],
  hostedAuth: ["SUPABASE_URL", "SUPABASE_PUBLIC_KEY", "E2E_HOSTED_SUPABASE_PROJECT", "E2E_SUPABASE_DEDICATED_TEST_PROJECT"],
  staff: ["STAFF_EMAIL", "STAFF_PASSWORD"],
  privileged: ["E2E_SUPABASE_SECRET_KEY"],
  inbox: ["E2E_INBOX_COMMAND", "E2E_CUSTOMER_EMAIL_TEMPLATE"],
};

const clean = (v) => (v ?? "").trim();
export const projectRef = (url) => { try { const h = new URL(url).hostname; return /\.supabase\.(co|in)$/i.test(h) ? h.split(".")[0] : null; } catch { return null; } };
const missing = (env, names) => names.filter((n) => !clean(env[n]));

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ environment: Record<string, string | boolean>, capabilities: Record<string, boolean>, blocked: { scenario: string, needs: string[] }[], problems: string[] }}
 */
export function describeE2e(env) {
  const problems = [];
  const url = clean(env.SUPABASE_URL);
  const ref = projectRef(url);
  const template = clean(env.E2E_CUSTOMER_EMAIL_TEMPLATE);
  if (url && !ref && !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url)) problems.push("SUPABASE_URL is neither a hosted project URL (https://<ref>.supabase.co) nor a loopback address");
  if (url && ref && clean(env.E2E_HOSTED_SUPABASE_PROJECT) && clean(env.E2E_HOSTED_SUPABASE_PROJECT) !== ref) problems.push("E2E_HOSTED_SUPABASE_PROJECT does not match the project in SUPABASE_URL");
  if (template && !template.includes("{run}")) problems.push("E2E_CUSTOMER_EMAIL_TEMPLATE must contain {run} (a unique value per run), for example e2e+{run}@<your dedicated test domain>");
  if (template && !/e2e/i.test(template)) problems.push("E2E_CUSTOMER_EMAIL_TEMPLATE must visibly be a test address (contain \"e2e\"): real customers' addresses are never used");
  if (/^sb_secret_|service_role/i.test(clean(env.SUPABASE_PUBLIC_KEY)) || /^sb_secret_/i.test(clean(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY))) problems.push("SUPABASE_PUBLIC_KEY holds a SECRET key: only the publishable key may be used by the application and the browser");
  for (const [name, value] of Object.entries(env)) {
    if (/^NEXT_PUBLIC_/.test(name) && /^sb_secret_|service_role/i.test(clean(value))) problems.push(`${name} holds a secret key: a secret must never reach a browser bundle`);
  }

  const has = {
    surface: missing(env, REQUIRED_FOR.surface).length === 0,
    hostedAuth: missing(env, REQUIRED_FOR.hostedAuth).length === 0 && clean(env.E2E_SUPABASE_DEDICATED_TEST_PROJECT) === "yes",
    staff: missing(env, REQUIRED_FOR.staff).length === 0,
    privileged: missing(env, REQUIRED_FOR.privileged).length === 0,
    inbox: missing(env, REQUIRED_FOR.inbox).length === 0,
  };
  // what is missing for a group; a literal string that is not a group name is reported as written
  const need = (...groups) => groups.flatMap((g) => {
    if (!REQUIRED_FOR[g]) return [g];
    const out = missing(env, REQUIRED_FOR[g]);
    if (g === "hostedAuth" && !missing(env, ["E2E_SUPABASE_DEDICATED_TEST_PROJECT"]).length && clean(env.E2E_SUPABASE_DEDICATED_TEST_PROJECT) !== "yes") out.push("E2E_SUPABASE_DEDICATED_TEST_PROJECT (must be exactly: yes)");
    return out;
  });
  const capabilities = {
    publicSurface: has.surface,
    staffJourneys: has.surface && has.hostedAuth && has.staff,
    customerAccountJourney: has.surface && has.hostedAuth && has.staff && (has.privileged || has.inbox),
    customerRegistrationByEmail: has.surface && has.hostedAuth && has.staff && has.inbox,
    rolesAndIsolation: has.surface && has.hostedAuth && has.staff && has.privileged,
  };
  const blocked = [];
  const block = (scenario, ok, ...groups) => { if (!ok) blocked.push({ scenario, needs: need(...groups) }); };
  block("Public storefront, legal pages, payment-at-pickup messaging", has.surface, "surface");
  block("Catalog seeding and every staff journey (products, inventory, reservations, settings, launch checklist)", capabilities.staffJourneys, "surface", "hostedAuth", "staff");
  block("Customer account-to-purchase journey (sign-in, reservation, staff accept/ready/complete, inventory)", capabilities.customerAccountJourney, "surface", "hostedAuth", "staff", has.inbox || has.privileged ? "" : "a test inbox (E2E_INBOX_COMMAND + E2E_CUSTOMER_EMAIL_TEMPLATE) OR the server-side E2E_SUPABASE_SECRET_KEY");
  block("Customer REGISTRATION through the real sign-up UI with real e-mail verification", capabilities.customerRegistrationByEmail, "surface", "hostedAuth", "staff", "inbox");
  block("Role matrix (owner / manager / staff / customer), identity-managed members, revoked-token and reconciliation scenarios", capabilities.rolesAndIsolation, "surface", "hostedAuth", "staff", "privileged");
  return {
    environment: {
      hostedSupabaseProject: ref ?? (url ? "(not a hosted project URL)" : "(not set)"),
      hostedProjectConfirmedDedicatedTest: has.hostedAuth,
      frontendUnderTest: clean(env.WEB_URL) || "(not set)",
      apiUnderTest: clean(env.API_URL) || "(not set)",
      testDataEnvironment: "dedicated local PostgreSQL behind the API under test (business data never reaches the hosted project)",
      inbox: has.inbox ? "operator-supplied command" : "(none)",
      privilegedKeyPresent: has.privileged,
    },
    capabilities, blocked: blocked.map((b) => ({ ...b, needs: [...new Set(b.needs)].filter(Boolean) })), problems,
  };
}

/** Variables the runner reads from the web app's own configuration when they are not set explicitly (same names the application uses). */
export function withApplicationConfig(env, dotEnvLocal = "") {
  const parsed = Object.fromEntries(dotEnvLocal.split("\n").map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]));
  const pick = (...vals) => vals.find((v) => clean(v));
  return {
    ...env,
    SUPABASE_URL: pick(env.SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_URL, parsed.NEXT_PUBLIC_SUPABASE_URL),
    SUPABASE_PUBLIC_KEY: pick(env.SUPABASE_PUBLIC_KEY, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, parsed.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  };
}
