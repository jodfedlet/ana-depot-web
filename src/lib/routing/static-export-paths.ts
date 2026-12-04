/** Old (removed) auth URLs -> the Supabase UI block routes. Bookmarks and old e-mails keep working: Cloudflare Pages answers them with a 307. */
export const LEGACY_AUTH_PATHS: Record<string, string> = {
  "/login": "/auth/login",
  "/sign-in": "/auth/login",
  "/admin/sign-in": "/auth/login?next=%2Fadmin",
  "/register": "/auth/sign-up",
  "/sign-up": "/auth/sign-up",
  "/forgot-password": "/auth/forgot-password",
  "/reset-password": "/auth/update-password",
  "/verify-email": "/auth/login",
};

/**
 * Routes whose parameter is only known at run time. The export holds ONE shell per route (the `generateStaticParams` placeholder); the Pages finalizer
 * rewrites every other value to it: the HTML for a direct visit or refresh, and the router's `.txt` payloads so that navigation stays client-side.
 * The browser takes the real parameter from the URL (`use-route-param.ts`).
 */
export const DYNAMIC_ROUTE_SHELLS: readonly { route: string; placeholder: string }[] = [
  { route: "products", placeholder: "produit" },
  { route: "categories", placeholder: "categorie" },
  { route: "reservations", placeholder: "ANA-EXAMPLE" },
  { route: "reserve/confirmation", placeholder: "ANA-EXAMPLE" },
  { route: "admin/products", placeholder: "p-001" },
  { route: "admin/categories", placeholder: "category" },
  { route: "admin/customers", placeholder: "5090000000" },
  { route: "admin/manual-payments", placeholder: "example" },
  { route: "admin/reservations", placeholder: "ANA-EXAMPLE" },
];

