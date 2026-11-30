import { adminApi } from "./client";

/** The order conditions the owner publishes (`/api/v1/admin/settings/terms`, Owner). Publishing makes the SERVER require acceptance on every order; unpublishing stops asking. */
export interface OrderTermsDto { version: string | null; url: string | null; published: boolean; source: "STORE" | "CONFIGURATION" | "NONE"; storedVersion: number | null; updatedAt: string | null }
type Opts = { signal?: AbortSignal };

export const getOrderTerms = (o?: Opts) => adminApi.get<OrderTermsDto>("/settings/terms", undefined, o);
export const publishOrderTerms = (body: { version: string; url?: string; storedVersion: number | null }, o?: Opts) => adminApi.put<OrderTermsDto>("/settings/terms", body, o);
export const unpublishOrderTerms = (storedVersion: number | null, o?: Opts) => adminApi.delete<OrderTermsDto>(`/settings/terms${storedVersion === null ? "" : `?storedVersion=${storedVersion}`}`, o);
