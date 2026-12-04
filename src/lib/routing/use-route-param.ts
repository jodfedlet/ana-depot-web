"use client";

import { usePathname } from "next/navigation";

/**
 * The value of a route's LAST segment (`/fr/products/<slug>`, `/fr/admin/reservations/<reference>`), taken from the URL.
 * `useParams()` is not usable here: the static export serves one shell per dynamic route, so the router's params hold the build-time placeholder.
 * `usePathname()` is the real URL on a direct visit and follows client-side navigation (including between two values of the same route).
 */
export function useRouteParam(): string {
  const last = usePathname().split("/").filter(Boolean).at(-1) ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}
