"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps, FocusEvent, MouseEvent, TouchEvent } from "react";
import { localizeHref } from "./navigation";
import { useLocale } from "./provider";

/**
 * Routes that belong to ONE person (administration, account, sign-in flows, reservation tracking, payment return): their pages are dynamic and, for the administration,
 * sit behind the server-side access check. Prefetching every such link as soon as it scrolls into view costs a proxy run and a server render per link per page (measured: ~60 `_rsc`
 * requests on one storefront page, ~30 on the administration dashboard) for pages most visitors never open. They are prefetched on INTENT instead: hovering, focusing or touching the link.
 * Catalog and static pages keep Next's default viewport prefetch (they are cheap and cached).
 */
const INTENT_ONLY = /^\/(admin|account|auth|reservations|payment)(\/|\?|#|$)/;
export const prefetchesOnIntentOnly = (href: string): boolean => INTENT_ONLY.test(href);

/** Drop-in replacement for next/link: pass locale-less hrefs ("/products"); the current locale is added. */
export function Link({ href, prefetch, onMouseEnter, onFocus, onTouchStart, ...props }: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string }) {
  const locale = useLocale();
  const router = useRouter();
  const target = localizeHref(href, locale);
  const onIntent = prefetch === undefined && prefetchesOnIntentOnly(href);
  const warm = () => { if (onIntent) router.prefetch(target); };
  return (
    <NextLink
      href={target}
      prefetch={onIntent ? false : prefetch}
      onMouseEnter={(e: MouseEvent<HTMLAnchorElement>) => { onMouseEnter?.(e); warm(); }}
      onFocus={(e: FocusEvent<HTMLAnchorElement>) => { onFocus?.(e); warm(); }}
      onTouchStart={(e: TouchEvent<HTMLAnchorElement>) => { onTouchStart?.(e); warm(); }}
      {...props}
    />
  );
}
