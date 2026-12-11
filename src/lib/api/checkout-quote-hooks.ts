import { useEffect, useState } from "react";
import { ApiError } from "./http";
import { toCheckoutQuote } from "./map-checkout";
import { quoteCheckout, type ReservationRequest } from "./public";
import { useApiResource } from "./use-resource";
import type { CheckoutQuote } from "../delivery/types";

export interface QuoteDestination { department: string; commune: string; locality?: string }

/**
 * The server's price for the lines being bought, to a destination (null = pickup). The destination is typed by hand, so asking waits for a short pause.
 * `quote` is only ever the answer to the CURRENT question: an older answer is never shown as the price of a new address. `request` null = do not ask.
 */
export function useCheckoutQuote(request: { lines: ReservationRequest["lines"]; delivery?: QuoteDestination } | null) {
  const wanted = request ? JSON.stringify(request) : null;
  const [asked, setAsked] = useState(wanted);
  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(wanted), 350);
    return () => window.clearTimeout(timer);
  }, [wanted]);
  const res = useApiResource<CheckoutQuote>(asked ? `quote:${asked}` : null, async (signal) => {
    const quote = toCheckoutQuote(await quoteCheckout(JSON.parse(asked!) as Parameters<typeof quoteCheckout>[0], { signal }));
    if (!quote) throw new ApiError({ status: 200, code: "invalid_response" });
    return quote;
  });
  const current = wanted !== null && wanted === asked && !res.loading;
  return {
    quote: current && res.error == null ? res.data : undefined,
    loading: wanted !== null && !current,
    error: current ? res.error : undefined,
    reload: res.reload,
  };
}
