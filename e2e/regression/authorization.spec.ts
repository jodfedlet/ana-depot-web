/** Who may do what: the screen refuses, and — independently — so does the API. Nothing here trusts the browser. */
import { randomUUID } from "node:crypto";
import { api, newCustomer, signInPassword } from "../framework/api";
import { env } from "../framework/env";
import { admin, adminPages, dict, expect, needsAdmin, needsLocalStack, remoteCustomer, settled, signInThroughTheForm, test } from "./support";

const READS = ["/admin/products?size=1", "/admin/categories?size=1", "/admin/inventory?size=1", "/admin/reservations?size=1", "/admin/customers?size=1", "/admin/settings/pickup", "/admin/staff"];

/** A team member with the lowest role, created on the local stack the way an owner's identity provider would. */
async function newStaff(role: "staff" | "manager") {
  const email = `e2e-${role}-${randomUUID().slice(0, 8)}@ana-depot.test`;
  const password = `Team-${randomUUID()}`;
  const r = await fetch(`${env.supabase}/auth/v1/admin/users`, { method: "POST", headers: { apikey: env.localSecretKey, Authorization: `Bearer ${env.localSecretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true, app_metadata: { roles: [role] } }) });
  expect(r.status).toBe(200);
  return { email, password };
}

test("API: no token and a forged token get 401 on every staff endpoint", async ({ request }) => {
  test.skip(!process.env.API_URL, "NOT VERIFIED: no API origin was given (--api)");
  const forged = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")}.${Buffer.from('{"sub":"x","role":"authenticated"}').toString("base64url")}.${Buffer.from("not-a-signature").toString("base64url")}`;
  for (const path of READS) {
    expect((await request.get(`${process.env.API_URL}/api/v1${path}`)).status(), `anonymous ${path}`).toBe(401);
    expect((await request.get(`${process.env.API_URL}/api/v1${path}`, { headers: { Authorization: `Bearer ${forged}` } })).status(), `forged ${path}`).toBe(401);
  }
});

test("a customer (no team membership) sees no administration page, sends no staff request, and is refused by the API", async ({ page }) => {
  test.setTimeout(300_000);
  const customer = remoteCustomer.email ? remoteCustomer : null;
  needsLocalStackOr(customer);
  const who = customer ?? await newCustomer();
  const staffCalls: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/admin/") && r.method() !== "OPTIONS") staffCalls.push(r.url()); });
  await page.goto("/auth/login?next=%2Fadmin&lang=en");
  await signInThroughTheForm(page, who.email, who.password);
  await expect(page.getByRole("heading", { name: dict.en.admin.guard.forbiddenTitle }), "signing in towards /admin is refused").toBeVisible();
  for (const { path, heading } of adminPages) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: dict.en.admin.guard.forbiddenTitle }), path).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: heading("en"), exact: true })).toHaveCount(0);
  }
  expect(staffCalls, "the gate sends no administration request").toEqual([]);
  if (customer) return;
  const token = await signInPassword(who.email, who.password);
  const me = (await api("/me", { token })).json;
  expect([me.staff, me.permissions]).toEqual([false, []]);
  for (const path of READS) expect((await api(path, { token })).status, `customer ${path}`).toBe(403);
  const write = await api("/admin/categories", { method: "POST", token, idempotent: true, body: { slug: `nope-${Date.now()}`, name: { fr: "x", ht: "x" }, active: false, displayOrder: 1, attributes: [] } });
  expect(write.status, "customer write").toBe(403);
});

function needsLocalStackOr(account: unknown) {
  if (!account) needsLocalStack();
}

test("a team member with the lowest role gets only what the role allows, in the screen and in the API", async ({ page }) => {
  needsLocalStack();
  const member = await newStaff("staff");
  await page.goto("/auth/login?next=%2Fadmin&lang=en");
  await signInThroughTheForm(page, member.email, member.password);
  await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.dashboard.title })).toBeVisible();
  for (const path of ["/admin/settings", "/admin/team", "/admin/products"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: dict.en.adminRole.noAccessTitle }), path).toBeVisible();
  }
  await page.goto("/admin/reservations");
  await expect(page.getByRole("heading", { level: 1, name: dict.en.admin.list.title })).toBeVisible();
  await settled(page);
  const token = await signInPassword(member.email, member.password);
  await api("/me", { token });
  expect((await api("/admin/reservations?size=1", { token })).status).toBe(200);
  for (const path of ["/admin/staff", "/admin/settings/pickup"]) expect((await api(path, { token })).status, path).toBe(403);
  expect((await api("/admin/categories", { method: "POST", token, idempotent: true, body: { slug: `nope-${Date.now()}`, name: { fr: "x", ht: "x" }, active: false, displayOrder: 1, attributes: [] } })).status).toBe(403);
});

test("the administrator is allowed by the API", async () => {
  needsAdmin();
  needsLocalStack();
  const token = await signInPassword(admin.email, admin.password);
  await api("/me", { token });
  for (const path of READS) expect((await api(path, { token })).status, path).toBe(200);
});
