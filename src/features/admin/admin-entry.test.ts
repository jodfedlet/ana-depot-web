import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { locales } from "@/i18n/config";
import { localizeHref } from "@/components/navigation/use-app-router";
import { fr } from "@/i18n/messages/fr";
import { ht } from "@/i18n/messages/ht";

const read = (p: string) => readFileSync(path.resolve(import.meta.dirname, "../..", p), "utf8");

describe("the way into the administration is discoverable and stays safe", () => {
  it("the storefront footer links to /admin for everybody (the API is the authorization boundary)", () => {
    const footer = read("components/layout/footer.tsx");
    expect(footer).toMatch(/<Link href="\/admin"[^>]*>\{t\("footer\.administration"\)\}/);
    expect(footer).not.toContain("next/link");
    // Signed-in visitors see Compte, not Se connecter / Créer un compte (the session store decides).
    expect(footer).toContain("useSession");
    expect(footer).toMatch(/signedIn \?[\s\S]*href="\/account"[\s\S]*:[\s\S]*href="\/auth\/login"/);
  });

  it("the account navigation and the mobile menu offer it only through the staff check", () => {
    for (const file of ["features/account/account-views.tsx", "components/layout/mobile-nav.tsx"]) {
      const src = read(file);
      expect(src, file).toContain("useAdminEntry()");
      expect(src, file).toMatch(/adminEntry/);
    }
    expect(read("features/account/account-views.tsx")).toMatch(/adminEntry \? \[\{ href: "\/admin"/);
    expect(read("components/layout/mobile-nav.tsx")).toMatch(/adminEntry && <li>[\s\S]*href="\/admin"/);
  });

  it("the storefront never imports the staff API or an admin feature to decide that (only /me)", () => {
    const hook = read("lib/auth/use-admin-entry.ts");
    const context = read("lib/auth/use-app-context.ts");
    expect(hook).toContain('from "./use-app-context"');   // the shared application context: ONE /me per user, not a second request
    expect(context).toContain('from "@/lib/api/public"');
    expect(hook + context).not.toMatch(/api\/admin|features\/admin/);
    expect(hook).toContain("canSeeAdminEntry");
  });

  it("the link resolves to the current language and the bare /admin is the same entry point", () => {
    for (const locale of locales) expect(localizeHref("/admin", locale)).toBe(`/${locale}/admin`);
  });

  it("every language labels the entry (footer, account menu, mobile menu) and the invitation link", () => {
    for (const d of [fr, ht]) {
      for (const label of [d.footer.administration, d.nav.administration, d.account.nav.administration, d.admin.guard.joinLink]) expect(label.trim().length).toBeGreaterThan(3);
    }
  });

  it("no public admin sign-up or sign-in route exists in the app tree", () => {
    const pages = readdirSync(path.resolve(import.meta.dirname, "../../app/pages/admin")).map((n) => n.replace(/\.tsx$/, "").toLowerCase());
    const routes = read("app/router/routes.tsx");
    const adminRoutes = routes.slice(routes.indexOf('path: "admin"'));
    for (const forbidden of ["sign-up", "signup", "register", "login", "sign-in", "invite", "bootstrap", "setup"]) {
      expect(pages).not.toContain(forbidden);
      expect(adminRoutes, forbidden).not.toMatch(new RegExp(`path: "${forbidden}"`));
    }
  });
});

describe("the sign-in screens follow the project's real configuration", () => {
  it("login and sign-up read the methods at run time instead of the build variable", () => {
    for (const file of ["app/pages/auth/login.tsx", "app/pages/auth/sign-up.tsx"]) {
      const src = read(file);
      expect(src, file).toContain("useAuthMethods()");
      expect(src, file).not.toMatch(/enabledOAuthProviders|SocialLoginForm/);
    }
  });
  it("a closed registration shows a notice and no form", () => {
    const src = read("app/pages/auth/sign-up.tsx");
    expect(src).toMatch(/methods\.signUp\s*\?\s*<SignUpForm providers=\{methods\.providers\} \/>[\s\S]*<SignUpClosed/);
  });
});
