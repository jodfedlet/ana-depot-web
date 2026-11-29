import { describe, expect, it } from "vitest";
import { discoverEnabledProviders, normalizeProviderId, oauthRedirectTo, oauthRequest, parseProviderList, providerLabel, resolveProviders } from "./oauth-providers";

describe("normalizeProviderId / parseProviderList", () => {
  it("trims, lowercases, de-duplicates and keeps the order written", () => {
    expect(parseProviderList(" Google , APPLE,facebook,google ,GitHub").ids).toEqual(["google", "apple", "facebook", "github"]);
  });
  it("no configuration is an empty list, not an error", () => {
    for (const v of [undefined, null, "", " ", ",,,"]) expect(parseProviderList(v)).toEqual({ ids: [], rejected: [] });
  });
  it("maps the names people write to Supabase's identifier", () => {
    expect(parseProviderList("microsoft, azure-ad, linkedin-oidc, slack-oidc").ids).toEqual(["azure", "linkedin_oidc", "slack_oidc"]);
    expect(normalizeProviderId("twitter")).toBe("twitter");
    expect(normalizeProviderId("x")).toBe("x");
  });
  it("any provider the installed SDK knows is accepted (configuration only, no code)", () => {
    for (const id of ["apple", "azure", "bitbucket", "discord", "facebook", "figma", "github", "gitlab", "google", "kakao", "keycloak", "linkedin", "linkedin_oidc", "notion", "slack", "slack_oidc", "spotify", "twitch", "twitter", "x", "workos", "zoom", "fly"]) {
      expect(normalizeProviderId(id), id).toBe(id);
    }
  });
  it("custom OIDC providers are accepted by their Supabase identifier", () => {
    expect(normalizeProviderId("custom:my-sso")).toBe("custom:my-sso");
    expect(normalizeProviderId("custom:")).toBeNull();
    expect(normalizeProviderId("custom:a b")).toBe("custom:ab");
  });
  it("unsupported or malformed identifiers are rejected, reported and never become buttons", () => {
    const parsed = parseProviderList("google,myspace,<script>,__proto__,constructor,toString,email,phone");
    expect(parsed.ids).toEqual(["google"]);
    expect(parsed.rejected).toEqual(["myspace", "<script>", "__proto__", "constructor", "toString", "email", "phone"]);
  });
});

describe("discoverEnabledProviders (GoTrue's `external` map)", () => {
  it("returns only enabled, valid providers, in the default order", () => {
    expect(discoverEnabledProviders({ github: true, google: true, email: true, phone: true, anonymous_users: true, apple: false, snapchat: true, azure: true })).toEqual(["google", "azure", "github"]);
  });
  it("nothing enabled is an empty list", () => {
    expect(discoverEnabledProviders({ email: true, google: false })).toEqual([]);
  });
});

describe("resolveProviders: the owner's list x what Supabase reports", () => {
  it("owner list + Supabase readable: owner's order, only enabled ones", () => {
    expect(resolveProviders(["github", "google", "apple"], ["google", "github"])).toEqual(["github", "google"]);
  });
  it("owner list + Supabase unreadable: as written", () => {
    expect(resolveProviders(["github", "google"], null)).toEqual(["github", "google"]);
  });
  it("no owner list + Supabase readable: everything enabled; unreadable: nothing", () => {
    expect(resolveProviders([], ["google", "apple"])).toEqual(["google", "apple"]);
    expect(resolveProviders([], null)).toEqual([]);
  });
  it("custom providers cannot be discovered, so the owner's word is kept", () => {
    expect(resolveProviders(["google", "custom:sso"], ["google"])).toEqual(["google", "custom:sso"]);
  });
});

describe("labels and OAuth initiation", () => {
  it("known providers have a brand label; any other (custom) one a readable generic label", () => {
    expect(providerLabel("azure")).toBe("Microsoft");
    expect(providerLabel("github")).toBe("GitHub");
    expect(providerLabel("custom:acme-sso")).toBe("Acme Sso");
  });
  it("initiation passes the provider id through unchanged, with this site's locale callback", () => {
    for (const provider of ["google", "apple", "facebook", "github", "azure", "custom:acme"] as const) {
      expect(oauthRequest(provider, { origin: "https://shop.example", locale: "ht", search: "?next=%2Freservations" })).toEqual({
        provider,
        options: { redirectTo: "https://shop.example/ht/auth/callback?next=%2Freservations" },
      });
    }
  });
  it("an open-redirect ?next is replaced by /account; no ?next means /account", () => {
    expect(oauthRequest("google", { origin: "https://s.example", locale: "fr", search: "?next=%2F%2Fevil.example" }).options.redirectTo).toBe("https://s.example/fr/auth/callback?next=%2Faccount");
    expect(oauthRequest("google", { origin: "https://s.example", locale: "fr", search: "?next=https%3A%2F%2Fevil.example" }).options.redirectTo).toBe("https://s.example/fr/auth/callback?next=%2Faccount");
    expect(oauthRequest("apple", { origin: "https://s.example", locale: "fr", search: "" }).options.redirectTo).toBe(oauthRedirectTo("https://s.example", "fr", "/account"));
  });
});
