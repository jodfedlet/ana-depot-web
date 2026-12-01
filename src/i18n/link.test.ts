import { describe, expect, it } from "vitest";
import { prefetchesOnIntentOnly } from "./link";

describe("which links are prefetched only on intent", () => {
  it("private and authenticated routes wait for hover/focus/touch; catalog pages keep viewport prefetch", () => {
    for (const href of ["/admin", "/admin/dashboard", "/admin/reservations?status=pending_review", "/account", "/account/profile", "/auth/login", "/auth/sign-up", "/reservations", "/reservations/ANA-1", "/payment/return"]) expect(prefetchesOnIntentOnly(href), href).toBe(true);
    for (const href of ["/", "/products", "/products/lamp", "/categories/tools", "/cart", "/info/pickup", "/search?q=x", "/reserve", "/administration-of-things"]) expect(prefetchesOnIntentOnly(href), href).toBe(false);
  });
});
