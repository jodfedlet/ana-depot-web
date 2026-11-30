"use client";

import { readTermsConfig, type TermsConfig } from "@/config/terms";
import { getStorePolicies } from "./policies";
import { useApiResource } from "./use-resource";

/**
 * The order terms the customer must accept, from the backend. `terms` is null when the store published none (then nothing is asked and nothing blocks the order); `error` is set when the
 * answer could not be read (then the order form says so and offers a retry: it neither guesses that terms exist nor that they do not).
 */
export function useTermsPolicy() {
  const res = useApiResource("store-policies", (signal) => getStorePolicies({ signal }));
  const terms: TermsConfig | null = res.data?.termsRequired ? readTermsConfig({ version: res.data.termsVersion ?? undefined, url: res.data.termsUrl ?? undefined }) : null;
  return { terms, loading: res.loading && !res.data, error: res.data ? null : res.error, reload: res.reload };
}
