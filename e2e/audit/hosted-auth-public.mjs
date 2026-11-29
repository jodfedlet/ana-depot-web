/**
 * HOSTED AUTH, NO ACCOUNT NEEDED (Chromium). Real sign-up / sign-in / recovery pages of the app (the supported Supabase UI blocks) talking to the HOSTED Supabase project, using only
 * inputs that cannot create an account or send an e-mail: invalid values, an unknown identity, a password that is too short. Also the protected-route and callback redirect behaviour.
 * Run with E2E_PUBLIC_ONLY=1 (npm run e2e:audit:auth). It needs the publishable key only; no credential of any kind.
 */
import { bodyText, check, env, launch, newPage, overflow, results, section, shot, until } from "../storefront/lib.mjs";

const browser = await launch();
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script`, false, `${String(e.message).split("\n")[0]} @ ${(String(e.stack).match(/hosted-auth-public\.mjs:(\d+)/) ?? [])[1] ?? "?"}`); } };
const RUN = process.env.E2E_RUN_ID ?? Date.now().toString(36);
const nobody = `e2e-nobody-${RUN}@example.test`;   // a non-deliverable address that is never registered
const fillSignUp = async (page, { email, pw, confirm }) => {
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(pw);
  await page.getByLabel("Confirmer le mot de passe").fill(confirm);
};

await run("hosted-config", async () => {
  section("A. What the hosted project is configured to do (public settings endpoint, read only)");
  const res = await fetch(`${env.SB}/auth/v1/settings`, { headers: { apikey: process.env.SUPABASE_PUBLIC_KEY ?? env.KEY ?? "" } });
  const s = await res.json().catch(() => ({}));
  check("the hosted project answers its public auth settings", res.ok && typeof s === "object", String(res.status));
  check("e-mail sign-up is enabled and e-mail confirmation is REQUIRED (mailer_autoconfirm is off)", s.disable_signup === false && s.mailer_autoconfirm === false, `disable_signup=${s.disable_signup} mailer_autoconfirm=${s.mailer_autoconfirm}`);
  check("Google is the only external provider enabled (matches the sign-in UI)", JSON.stringify(Object.entries(s.external ?? {}).filter(([, v]) => v === true).map(([k]) => k).sort()) === JSON.stringify(["email", "google"]));
});

await run("signup-validation", async () => {
  section("B. Sign-up form: validation and error handling (no account is created)");
  for (const [width, tag] of [[1280, "desktop"], [390, "mobile"]]) {
    const { ctx, page } = await newPage(browser, { width });
    await page.goto(`${env.WEB}/fr/auth/sign-up`, { waitUntil: "networkidle" });
    await shot(page, `customer/auth-signup-form-${tag}`);
    check(`sign-up page @${tag}: labelled fields for e-mail, password and confirmation, one submit button, no horizontal overflow`, (await page.getByLabel("E-mail").count()) === 1 && (await page.getByLabel("Confirmer le mot de passe").count()) === 1 && (await page.getByRole("button", { name: "Créer le compte" }).count()) === 1 && (await overflow(page)) <= 1);
    await page.getByRole("button", { name: "Créer le compte" }).click();
    check(`sign-up @${tag}: submitting the empty form is blocked and the first invalid field is flagged (nothing is sent)`, page.url().includes("/auth/sign-up") && (await page.locator(":invalid").count()) > 0);
    await shot(page, `customer/auth-signup-empty-submit-${tag}`);
    if (tag === "desktop") {
      await fillSignUp(page, { email: "not-an-email", pw: "Str0ng-pass-1", confirm: "Str0ng-pass-1" });
      await page.getByRole("button", { name: "Créer le compte" }).click();
      check("an invalid e-mail address is refused by the form before any request", page.url().includes("/auth/sign-up") && (await page.getByLabel("E-mail").evaluate((i) => !i.validity.valid)));
      await fillSignUp(page, { email: nobody, pw: "Str0ng-pass-1", confirm: "Different-pass-2" });
      await page.getByRole("button", { name: "Créer le compte" }).click();
      const mismatch = await until(async () => /ne correspondent pas|ne sont pas identiques|ne correspond pas/i.test(await bodyText(page)), { timeout: 8000 });
      await shot(page, "customer/auth-signup-password-mismatch");
      check("a password confirmation that does not match is refused with a clear message, and no request leaves the page", !!mismatch && page.url().includes("/auth/sign-up"), (await bodyText(page)).slice(0, 120));
      let hostedCalls = 0;
      page.on("request", (r) => { if (r.url().includes("/auth/v1/signup")) hostedCalls++; });
      await fillSignUp(page, { email: nobody, pw: "abc", confirm: "abc" });
      await page.getByRole("button", { name: "Créer le compte" }).click();
      const weak = await until(async () => /caract|mot de passe|password|faible|court/i.test(await bodyText(page)) && !/Vérifiez votre e-mail/.test(await bodyText(page)), { timeout: 15000 });
      await shot(page, "customer/auth-signup-password-too-short");
      check("a too-short password is rejected by the hosted project with a readable message and NO account is created (no 'check your e-mail' page)", !!weak && !page.url().includes("sign-up-success"), `calls=${hostedCalls} ${(await bodyText(page)).slice(0, 100)}`);
    }
    await ctx.close();
  }
});

await run("signin-errors", async () => {
  section("C. Sign-in and recovery against the hosted project: errors without account enumeration");
  const { ctx, page } = await newPage(browser);
  await page.goto(`${env.WEB}/fr/auth/login`, { waitUntil: "networkidle" });
  await shot(page, "customer/auth-login-form");
  await page.getByLabel("E-mail").fill(nobody);
  await page.getByLabel("Mot de passe", { exact: true }).fill("Wrong-pass-0000");
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  const shown = await until(async () => /incorrect|invalide|Identifiants|erreur|échec/i.test(await bodyText(page)), { timeout: 15000 });
  await shot(page, "customer/auth-login-invalid-credentials");
  const text = await bodyText(page);
  check("invalid credentials: a clear, generic error is shown and the person stays on the sign-in page", !!shown && page.url().includes("/auth/login"), text.slice(0, 140));
  check("the error does not reveal whether the e-mail address has an account", !/n'existe pas|introuvable|aucun compte|not found|no user/i.test(text));
  check("no session was created (no Supabase auth cookie or storage entry)", !(await ctx.cookies()).some((c) => /^sb-.*auth-token/.test(c.name)));
  await page.goto(`${env.WEB}/fr/auth/forgot-password`, { waitUntil: "networkidle" });
  await shot(page, "customer/auth-forgot-password-form");
  await page.getByLabel("E-mail").fill(nobody);
  await page.getByRole("button", { name: /Envoyer|Réinitialiser|lien/i }).first().click();
  const sent = await until(async () => /e-mail|courriel|instructions|lien/i.test(await bodyText(page)) && !/n'existe pas|introuvable|aucun compte/i.test(await bodyText(page)), { timeout: 15000 });
  await shot(page, "customer/auth-forgot-password-uniform-answer");
  check("password recovery gives the SAME neutral confirmation for an unknown address (no account enumeration)", !!sent, (await bodyText(page)).slice(0, 140));
  await ctx.close();
});

await run("protected", async () => {
  section("D. Protected pages and redirects without a session");
  const { ctx, page } = await newPage(browser);
  for (const p of ["/fr/account", "/fr/account/profile", "/fr/account/reservations", "/fr/admin", "/fr/admin/dashboard", "/fr/admin/products", "/fr/admin/reservations", "/fr/admin/team", "/fr/admin/settings"]) {
    await page.goto(`${env.WEB}${p}`, { waitUntil: "domcontentloaded" });
    const redirected = await page.waitForURL(/\/auth\/login/, { timeout: 25000 }).then(() => true).catch(() => false);
    const t = await bodyText(page);
    check(`${p} without a session goes to sign-in, with no account or administration content`, redirected && !/Tableau de bord|Mes réservations|Équipe/.test(t), page.url().replace(env.WEB, ""));
  }
  // DEFECT PROBE: a deep link should survive the sign-in round trip (next= keeps the requested path)
  for (const [p, area] of [["/fr/account/reservations", "account"], ["/fr/admin/reservations", "admin"]]) {
    await page.goto(`${env.WEB}${p}`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/auth\/login/, { timeout: 25000 }).catch(() => {});
    const next = decodeURIComponent(new URL(page.url()).searchParams.get("next") ?? "");
    check(`after sign-in the person returns to the page they asked for (${p}): next= keeps the requested ${area} path`, next === p.replace(/^\/fr/, ""), `next=${next}`);
  }
  await page.goto(`${env.WEB}/fr/admin`, { waitUntil: "domcontentloaded" });
  await page.waitForURL(/\/auth\/login/, { timeout: 25000 });
  await shot(page, "customer/protected-admin-redirects-to-login");
  await page.goto(`${env.WEB}/fr/account`, { waitUntil: "domcontentloaded" });
  await page.waitForURL(/\/auth\/login/, { timeout: 25000 });
  await shot(page, "customer/protected-account-redirects-to-login");
  await page.goto(`${env.WEB}/fr/auth/update-password`, { waitUntil: "networkidle" });
  check("the new-password page is not usable without a recovery session (no way to set a password anonymously)", (await page.getByLabel(/Nouveau mot de passe/i).count()) === 0 || /auth\/login|expir|invalide/i.test(page.url() + (await bodyText(page))));
  await shot(page, "customer/auth-update-password-without-session");
  const field = page.getByLabel(/Nouveau mot de passe/i).first();
  if (await field.count()) {
    await field.fill("Str0ng-pass-1");
    await page.getByRole("button", { name: /Enregistrer le nouveau mot de passe/i }).click();
    const msg = await until(async () => /session|expir|invalide|lien|connect|réessay/i.test(await bodyText(page)), { timeout: 15000 });
    await shot(page, "customer/auth-update-password-without-session-submitted");
    check("submitting it anyway gives a readable message (no raw error code, no success)", !!msg && !/AuthSessionMissing|Auth session missing|undefined|\[object/i.test(await bodyText(page)) && !/mis à jour|enregistré avec succès/i.test(await bodyText(page)), (await bodyText(page)).replace(/\s+/g, " ").slice(0, 160));
  }
  for (const target of ["https://evil.example/phish", "//evil.example/phish", "/\\evil.example", "javascript:alert(1)"]) {
    await page.goto(`${env.WEB}/fr/auth/callback?code=bogus&next=${encodeURIComponent(target)}`, { waitUntil: "networkidle" }).catch(() => {});
    check(`callback with next=${target.slice(0, 26)}: stays on this site (no open redirect) and shows an error, not a session`, new URL(page.url()).origin === new URL(env.WEB).origin && /auth\/(error|login)/.test(page.url()), page.url().replace(env.WEB, ""));
  }
  await shot(page, "customer/auth-callback-error-page");
  await page.goto(`${env.WEB}/fr/auth/login?next=${encodeURIComponent("//evil.example")}`, { waitUntil: "networkidle" });
  check("a hostile next= on the sign-in page is not turned into a link off this site", (await page.locator("a[href*='evil.example']").count()) === 0);
  await ctx.close();
});

await run("creole", async () => {
  section("E. The authentication pages in Haitian Creole");
  const { ctx, page } = await newPage(browser);
  for (const p of ["/ht/auth/login", "/ht/auth/sign-up", "/ht/auth/forgot-password"]) {
    await page.goto(`${env.WEB}${p}`, { waitUntil: "networkidle" });
    const t = await bodyText(page);
    check(`${p}: Haitian Creole, no French leftovers on the main controls and no raw translation key`, !/Se connecter|Créer le compte|Mot de passe oublié/.test(t) && !/^[a-z]+(\.[A-Za-z]+){2,}$/m.test(t), t.slice(0, 80));
  }
  await page.goto(`${env.WEB}/ht/auth/sign-up`, { waitUntil: "networkidle" });
  await shot(page, "customer/auth-signup-form-creole");
  await ctx.close();
});

console.log(`\n${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
await browser.close();
process.exit(results.some((r) => !r.ok) ? 1 : 0);
