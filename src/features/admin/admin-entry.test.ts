import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { locales } from "@/i18n/config";
import { localizeHref } from "@/i18n/navigation";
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
    const adminDir = path.resolve(import.meta.dirname, "../../app/[locale]/admin");
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(path.join(dir, n)).isDirectory() ? [n, ...walk(path.join(dir, n))] : []));
    const folders = walk(adminDir).map((n) => n.toLowerCase());
    for (const forbidden of ["sign-up", "signup", "register", "login", "sign-in", "invite", "bootstrap", "setup"]) expect(folders).not.toContain(forbidden);
  });
});

describe("the sign-in screens follow the project's real configuration", () => {
  it("login and sign-up read Supabase's public auth settings in the browser", () => {
    for (const file of ["app/[locale]/(store)/auth/login/page.tsx", "app/[locale]/(store)/auth/sign-up/page.tsx"]) {
      const src = read(file);
      expect(src, file).toContain("AuthMethodsClient");
      expect(src, file).not.toMatch(/enabledOAuthProviders|SocialLoginForm/);
    }
    const client = read("components/auth-block/auth-methods-client.tsx");
    expect(client).toContain("getAuthMethods");
  });
  it("a closed registration shows a notice and no form", () => {
    const src = read("components/auth-block/auth-methods-client.tsx");
    expect(src).toMatch(/methods\.signUp\)\s*return <SignUpForm providers=\{methods\.providers\} \/>/);
    expect(src).toContain("return <SignUpClosed />");
  });
});
