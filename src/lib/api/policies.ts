import { anonymousApiClient } from "./client";
import { ApiError } from "./http";

/**
 * What the store requires of an order, as the BACKEND states it right now (`GET /api/v1/store/policies`). The terms version and link come from here at run time, never from a
 * build-time variable: whether an order must accept terms is a decision of the store owner, enforced by the server.
 */
export interface StorePoliciesDto {
  termsVersion: string | null;
  termsUrl: string | null;
  termsRequired: boolean;
  payAtPickup: boolean;
  onlineCardEnabled: boolean;
}

export async function getStorePolicies(o: { signal?: AbortSignal } = {}): Promise<StorePoliciesDto> {
  const c = anonymousApiClient();
  if (!c) throw new ApiError({ status: 0, code: "api_not_configured" });
  return c.get<StorePoliciesDto>("/api/v1/store/policies", undefined, o);
}
