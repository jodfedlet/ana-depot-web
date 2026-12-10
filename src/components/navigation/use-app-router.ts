import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router";

/** Imperative navigation between the app's own pages. */
export function useAppRouter() {
  const navigate = useNavigate();
  return useMemo(
    () => ({
      push: (href: string) => void navigate(href),
      /** `scroll: false` keeps the scroll position (filters, pagination of a list in place). */
      replace: (href: string, options?: { scroll?: boolean }) => void navigate(href, { replace: true, preventScrollReset: options?.scroll === false }),
      back: () => void navigate(-1),
    }),
    [navigate],
  );
}

/** The current path without a trailing slash (`/admin/products/` and `/admin/products` are the same page). */
export function usePathname(): string {
  const { pathname } = useLocation();
  return pathname.replace(/(.)\/+$/, "$1");
}
