import { type ComponentProps, forwardRef } from "react";
import { Link as RouterLink } from "react-router";

type Props = Omit<ComponentProps<typeof RouterLink>, "to" | "prefetch"> & {
  href: string;
  /** Accepted for call-site compatibility and ignored: there is no server render to prefetch; route code chunks load on navigation. */
  prefetch?: boolean;
  /** `false` keeps the scroll position (same as react-router's `preventScrollReset`). */
  scroll?: boolean;
};

/** The app's link: internal paths ("/products") navigate client-side; external, hash, mailto: and tel: hrefs are plain anchors. */
export const Link = forwardRef<HTMLAnchorElement, Props>(function Link({ href, prefetch: _prefetch, scroll, ...props }, ref) {
  if (!href.startsWith("/") || href.startsWith("//")) {
    const { replace: _replace, state: _state, reloadDocument: _reload, preventScrollReset: _psr, relative: _relative, viewTransition: _vt, discover: _discover, ...anchor } = props;
    return <a ref={ref} href={href} {...anchor} />;
  }
  return <RouterLink ref={ref} to={href} preventScrollReset={scroll === false || undefined} {...props} />;
});
