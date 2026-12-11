import { Navigate, type RouteObject, useLocation } from "react-router";
import { AdminLayout, adminLoader } from "../layouts/admin-layout";
import { AccountLayout } from "../layouts/account-layout";
import { EmbedLayout } from "../layouts/embed-layout";
import { RootLayout } from "../layouts/root-layout";
import { StoreLayout } from "../layouts/store-layout";
import { LEGACY_AUTH_PATHS, LEGACY_PREFIXES, PATH_ALIASES } from "./legacy";
import { aliasLoader, legacyAuthLoader, legacyLocaleLoader, rootLoader } from "./loaders";
import { RouteError } from "./route-error";

/**
 * The route table: ONE URL per page, the same in every language (the language is application state, src/i18n/locale-store.ts). Every screen is a lazily-loaded
 * chunk, so the home page never downloads the administration and the administration's dictionary is only loaded under /admin.
 *
 * The static host's files and rewrite rules are derived from this table (src/app/router/shell-paths.ts, vite/hosting.ts): a page added here is served on a
 * direct visit and everything else stays a real 404. `handle.redirect` marks the addresses that only forward to a canonical one.
 *
 * Route protection (account, admin) is a UX mechanism: Spring Boot authorizes every protected API operation independently.
 */
const page = (load: () => Promise<{ Component: React.ComponentType }>): Pick<RouteObject, "lazy"> => ({ lazy: load });

/** `/admin` -> `/admin/dashboard`, keeping the query (an old `/ht/admin?...` link must not lose it). */
function AdminIndex() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: "dashboard", search, hash }} replace />;
}

const redirectRoute = (path: string, loader: RouteObject["loader"]): RouteObject => ({ path, loader, element: null, handle: { redirect: true } });

/** `/fr/*`, `/ht/*`, `/en/*`: the former locale-prefixed addresses. */
const legacyLocaleRoutes: RouteObject[] = LEGACY_PREFIXES.map((l) => ({ ...redirectRoute(`/${l}/*`, legacyLocaleLoader), errorElement: <RouteError />, hydrateFallbackElement: null }));

export const routes: RouteObject[] = [
  ...legacyLocaleRoutes,
  {
    path: "/",
    loader: rootLoader,
    // the loader only answers `?lang=` and loads the dictionary: moving between pages or filtering a list does not need it again
    shouldRevalidate: ({ nextUrl }) => nextUrl.searchParams.has("lang"),
    element: <RootLayout />,
    errorElement: <RouteError />,
    hydrateFallbackElement: null,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          {
            element: <StoreLayout />,
            children: [
              { index: true, ...page(() => import("../pages/home")) },
              { path: "products", ...page(() => import("../pages/products")) },
              { path: "products/:slug", ...page(() => import("../pages/product")) },
              { path: "categories", ...page(() => import("../pages/categories")) },
              { path: "categories/:slug", ...page(() => import("../pages/category")) },
              { path: "search", ...page(() => import("../pages/search")) },
              { path: "cart", ...page(() => import("../pages/cart")) },
              { path: "reserve", ...page(() => import("../pages/reserve")) },
              { path: "reserve/confirmation/:reference", ...page(() => import("../pages/reserve-confirmation")) },
              { path: "reservations", ...page(() => import("../pages/reservations")) },
              { path: "reservations/:reference", ...page(() => import("../pages/reservation-detail")) },
              { path: "info/:slug", ...page(() => import("../pages/info")) },
              { path: "payment/return", ...page(() => import("../pages/payment-return")) },
              { path: "payment/cancelled", ...page(() => import("../pages/payment-cancelled")) },
              {
                path: "account",
                element: <AccountLayout />,
                children: [
                  { index: true, ...page(() => import("../pages/account/overview")) },
                  { path: "profile", ...page(() => import("../pages/account/profile")) },
                  { path: "reservations", ...page(() => import("../pages/account/reservations")) },
                  { path: "join-team", ...page(() => import("../pages/account/join-team")) },
                ],
              },
              { path: "auth/login", ...page(() => import("../pages/auth/login")) },
              { path: "auth/sign-up", ...page(() => import("../pages/auth/sign-up")) },
              { path: "auth/sign-up-success", ...page(() => import("../pages/auth/sign-up-success")) },
              { path: "auth/forgot-password", ...page(() => import("../pages/auth/forgot-password")) },
              { path: "auth/update-password", ...page(() => import("../pages/auth/update-password")) },
              { path: "auth/error", ...page(() => import("../pages/auth/error")) },
            ],
          },
          { path: "auth/callback", ...page(() => import("../pages/auth/callback")) },
          { path: "embed", element: <EmbedLayout />, children: [{ path: "catalog", ...page(() => import("../pages/embed-catalog")) }] },
          {
            path: "admin",
            loader: adminLoader,
            element: <AdminLayout />,
            children: [
              { index: true, element: <AdminIndex /> },
              { path: "dashboard", ...page(() => import("../pages/admin/dashboard")) },
              { path: "products", ...page(() => import("../pages/admin/products")) },
              { path: "products/new", ...page(() => import("../pages/admin/product-new")) },
              { path: "products/:id", ...page(() => import("../pages/admin/product-edit")) },
              { path: "categories", ...page(() => import("../pages/admin/categories")) },
              { path: "categories/new", ...page(() => import("../pages/admin/category-new")) },
              { path: "categories/:id", ...page(() => import("../pages/admin/category-edit")) },
              { path: "inventory", ...page(() => import("../pages/admin/inventory")) },
              { path: "reservations", ...page(() => import("../pages/admin/reservations")) },
              { path: "reservations/:reference", ...page(() => import("../pages/admin/reservation-detail")) },
              { path: "delivery", ...page(() => import("../pages/admin/delivery")) },
              { path: "delivery/new", ...page(() => import("../pages/admin/delivery-zone-new")) },
              { path: "delivery/:id", ...page(() => import("../pages/admin/delivery-zone")) },
              { path: "customers", ...page(() => import("../pages/admin/customers")) },
              { path: "customers/:key", ...page(() => import("../pages/admin/customer-detail")) },
              { path: "payments", ...page(() => import("../pages/admin/payments")) },
              { path: "manual-payments", ...page(() => import("../pages/admin/manual-payments")) },
              { path: "manual-payments/:id", ...page(() => import("../pages/admin/manual-payment-detail")) },
              { path: "notifications", ...page(() => import("../pages/admin/notifications")) },
              { path: "reports", ...page(() => import("../pages/admin/reports")) },
              { path: "settings", ...page(() => import("../pages/admin/settings")) },
              { path: "pickup-settings", ...page(() => import("../pages/admin/pickup-settings")) },
              /** Compatibility address: configuration lives in store settings. */
              { path: "payment-methods", element: <Navigate to="../settings#payment-methods" replace relative="path" /> },
              { path: "security", ...page(() => import("../pages/admin/security")) },
              { path: "team", ...page(() => import("../pages/admin/team")) },
            ],
          },
          ...Object.keys(LEGACY_AUTH_PATHS).map((from) => redirectRoute(from.slice(1), legacyAuthLoader(from))),
          ...Object.keys(PATH_ALIASES).map((from) => redirectRoute(from.slice(1), aliasLoader(from))),
          { path: "missing", ...page(() => import("../pages/not-found")) },
          { path: "*", ...page(() => import("../pages/not-found")) },
        ],
      },
    ],
  },
];
