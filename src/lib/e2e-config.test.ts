import { describe, expect, it } from "vitest";
import { describeE2e, projectRef, withApplicationConfig } from "../../e2e/config.mjs";

const REF = "abcdefghij0123456789";
const surface = { WEB_URL: "http://127.0.0.1:3106", API_URL: "http://127.0.0.1:8086", E2E_TARGET_CONFIRM: "http://127.0.0.1:8086" };
const hosted = { SUPABASE_URL: `https://${REF}.supabase.co`, SUPABASE_PUBLIC_KEY: "sb_publishable_x", E2E_HOSTED_SUPABASE_PROJECT: REF, E2E_SUPABASE_DEDICATED_TEST_PROJECT: "yes" };
const staff = { STAFF_EMAIL: "e2e-staff@example.org", STAFF_PASSWORD: "pw" };
const full = { ...surface, ...hosted, ...staff, E2E_SUPABASE_SECRET_KEY: "sb_secret_x", E2E_INBOX_COMMAND: "/bin/true", E2E_CUSTOMER_EMAIL_TEMPLATE: "e2e+{run}@example.org" };
const names = (d: { blocked: { scenario: string }[] }) => d.blocked.map((b) => b.scenario);

describe("E2E configuration for the hosted Supabase platform", () => {
  it("with nothing configured every group is blocked and nothing is assumed (no default project, key or address)", () => {
    const d = describeE2e({});
    expect(Object.values(d.capabilities)).toEqual([false, false, false, false, false]);
    expect(d.environment.hostedSupabaseProject).toBe("(not set)");
    expect(d.blocked.length).toBe(5);
  });

  it("a fully configured environment blocks nothing", () => {
    const d = describeE2e(full);
    expect(d.problems).toEqual([]);
    expect(d.blocked).toEqual([]);
    expect(d.environment.hostedSupabaseProject).toBe(REF);
    expect(d.environment.hostedProjectConfirmedDedicatedTest).toBe(true);
  });

  it("names exactly what is missing for each scenario group", () => {
    const d = describeE2e({ ...surface, ...hosted });
    const staffNeeds = d.blocked.find((b: { scenario: string }) => /every staff journey/.test(b.scenario));
    expect(staffNeeds?.needs).toEqual(["STAFF_EMAIL", "STAFF_PASSWORD"]);
    expect(d.capabilities.publicSurface).toBe(true);
    expect(d.capabilities.staffJourneys).toBe(false);
  });

  it("the hosted project is never used until it is named and declared a dedicated test project", () => {
    const noConfirm = describeE2e({ ...full, E2E_SUPABASE_DEDICATED_TEST_PROJECT: undefined });
    expect(noConfirm.capabilities.staffJourneys).toBe(false);
    expect(noConfirm.blocked[0].needs.join(" ")).toMatch(/E2E_SUPABASE_DEDICATED_TEST_PROJECT/);
    expect(describeE2e({ ...full, E2E_SUPABASE_DEDICATED_TEST_PROJECT: "true" }).capabilities.staffJourneys).toBe(false);
    expect(describeE2e({ ...full, E2E_HOSTED_SUPABASE_PROJECT: "anotherproject00000" }).problems.join()).toMatch(/does not match/);
  });

  it("the customer journey can use either a test inbox or the server-side key; registration by e-mail needs the inbox", () => {
    const noInboxNoKey = { ...full, E2E_SUPABASE_SECRET_KEY: undefined, E2E_INBOX_COMMAND: undefined, E2E_CUSTOMER_EMAIL_TEMPLATE: undefined };
    expect(describeE2e(noInboxNoKey).capabilities.customerAccountJourney).toBe(false);
    const keyOnly = describeE2e({ ...noInboxNoKey, E2E_SUPABASE_SECRET_KEY: "sb_secret_x" });
    expect(keyOnly.capabilities.customerAccountJourney).toBe(true);
    expect(keyOnly.capabilities.customerRegistrationByEmail).toBe(false);
    expect(names(keyOnly).join()).toMatch(/REGISTRATION/);
    const inboxOnly = describeE2e({ ...noInboxNoKey, E2E_INBOX_COMMAND: "/bin/true", E2E_CUSTOMER_EMAIL_TEMPLATE: "e2e+{run}@example.org" });
    expect(inboxOnly.capabilities.customerRegistrationByEmail).toBe(true);
    expect(inboxOnly.capabilities.rolesAndIsolation).toBe(false);
  });

  it("refuses a customer address template that could hit real people", () => {
    expect(describeE2e({ ...full, E2E_CUSTOMER_EMAIL_TEMPLATE: "e2e@example.org" }).problems.join()).toMatch(/\{run\}/);
    expect(describeE2e({ ...full, E2E_CUSTOMER_EMAIL_TEMPLATE: "qa+{run}@example.org" }).problems.join()).toMatch(/e2e/);
  });

  it("refuses a secret key where only the publishable key belongs, in the runner or in any NEXT_PUBLIC variable", () => {
    expect(describeE2e({ ...full, SUPABASE_PUBLIC_KEY: "sb_secret_abc" }).problems.join()).toMatch(/SECRET key/);
    expect(describeE2e({ ...full, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_abc" }).problems.join()).toMatch(/SECRET key/);
    expect(describeE2e({ ...full, NEXT_PUBLIC_ANYTHING: "sb_secret_abc" }).problems.join()).toMatch(/never reach a browser/);
  });

  it("never prints a secret value in its description", () => {
    expect(JSON.stringify(describeE2e({ ...full, E2E_SUPABASE_SECRET_KEY: "sb_secret_TOPSECRET", STAFF_PASSWORD: "TOPSECRET-PW" }))).not.toMatch(/TOPSECRET/);
  });

  it("reads the application's own configuration for the project URL and publishable key, with explicit variables winning", () => {
    const dot = `NEXT_PUBLIC_SUPABASE_URL=https://${REF}.supabase.co\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_dot"\n`;
    expect(withApplicationConfig({}, dot).SUPABASE_URL).toBe(`https://${REF}.supabase.co`);
    expect(withApplicationConfig({}, dot).SUPABASE_PUBLIC_KEY).toBe("sb_publishable_dot");
    expect(withApplicationConfig({ SUPABASE_URL: "https://explicit0000000000.supabase.co" }, dot).SUPABASE_URL).toBe("https://explicit0000000000.supabase.co");
    expect(projectRef("http://127.0.0.1:54321")).toBeNull();
  });
});
