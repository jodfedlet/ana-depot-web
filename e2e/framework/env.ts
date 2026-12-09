/**
 * Environment of the journey suites (e2e/journeys): the disposable LOCAL stack written by e2e/stack/up.sh (testing/run.mjs loads it).
 * Every URL must be a loopback address: a journey creates data, so it never runs against a shared or hosted environment.
 */
const LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/;
const trim = (v: string | undefined) => (v ?? "").replace(/\/+$/, "");

export const env = {
  web: trim(process.env.WEB_URL),
  api: trim(process.env.API_URL),
  supabase: trim(process.env.SUPABASE_URL),
  publicKey: process.env.SUPABASE_PUBLIC_KEY ?? "",
  staffEmail: process.env.STAFF_EMAIL ?? "",
  staffPassword: process.env.STAFF_PASSWORD ?? "",
  dbContainer: process.env.E2E_DB_CONTAINER ?? "",
  assetBase: trim(process.env.E2E_ASSET_BASE_URL),
  /** The LOCAL Supabase stack's secret key (e2e/stack/local-supabase.sh), used only to create throwaway test identities on that disposable stack. Never a hosted key. */
  localSecretKey: process.env.E2E_SUPABASE_SECRET_KEY ?? "",
};

/** Why the journeys cannot run here, or null. Tests skip with this reason: they are reported as NOT verified, never as passed. */
export const notReady = (): string | null => {
  const missing = Object.entries({ WEB_URL: env.web, API_URL: env.api, SUPABASE_URL: env.supabase, SUPABASE_PUBLIC_KEY: env.publicKey, STAFF_EMAIL: env.staffEmail, STAFF_PASSWORD: env.staffPassword, E2E_DB_CONTAINER: env.dbContainer })
    .filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return `local stack not configured (${missing.join(", ")}): run through testing/run.mjs or source the stack's env.sh`;
  const remote = [env.web, env.api, env.supabase].filter((u) => !LOOPBACK.test(u));
  if (remote.length) return `refusing non-loopback targets (${remote.join(", ")}): journeys create data and run only on the local test stack`;
  return null;
};
