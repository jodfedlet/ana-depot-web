import type { Page, Request } from "@playwright/test";

/** The API origin the build under test was made with (VITE_API_BASE_URL is inlined at build time). */
export const API_ORIGIN = new URL(process.env.E2E_API_ORIGIN ?? process.env.VITE_API_BASE_URL ?? "https://ana-depot-api-671ab563217a.herokuapp.com").origin;

const json = (body: unknown, status = 200, origin = "*") => ({
  status,
  contentType: status >= 400 ? "application/problem+json" : "application/json",
  headers: { "access-control-allow-origin": origin, "access-control-expose-headers": "x-correlation-id", "x-correlation-id": "e2e-stub" },
  body: JSON.stringify(body),
});

/**
 * STUBBED backend (these suites prove routing, URL construction and UI wiring of the real bundle, NOT the backend): requests that leave the page for the configured
 * API origin are answered here with the shapes the real API returns for an empty catalog (verified against the development API). Supabase's settings endpoint is
 * answered as "e-mail sign-in enabled, no OAuth". Anything else at the API origin answers 503 so the UI's error path is visible rather than silently mocked.
 */
export async function stubBackend(page: Page) {
  await page.route(`${API_ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const origin = (await route.request().headerValue("origin")) ?? "*";
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": origin, "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE" } });
    if (url.pathname === "/api/v1/categories") return route.fulfill(json([], 200, origin));
    if (url.pathname === "/api/v1/products" || url.pathname === "/api/v1/products/search") return route.fulfill(json({ items: [], page: 0, size: 12, totalItems: 0, totalPages: 0 }, 200, origin));
    return route.fulfill(json({ type: "about:blank", title: "Service Unavailable", status: 503, code: "e2e_stub_unavailable", correlationId: "e2e-stub" }, 503, origin));
  });
  await page.route("**/auth/v1/settings*", (route) => route.fulfill(json({ external: { email: true }, disable_signup: false })));
}

/** Every request the page makes, classified: the evidence for "the browser calls Spring Boot directly". */
export function recordRequests(page: Page) {
  const requests: { url: URL; method: string; resourceType: string }[] = [];
  const listener = (r: Request) => requests.push({ url: new URL(r.url()), method: r.method(), resourceType: r.resourceType() });
  page.on("request", listener);
  return {
    requests,
    api: () => requests.filter((r) => r.url.pathname.startsWith("/api/")),
    stop: () => page.off("request", listener),
  };
}
