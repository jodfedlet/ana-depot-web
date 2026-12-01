import { createCoalescer, requestKey } from "../coalesce";
import { signedInClient } from "../session-client";
import { isAccessRefusal, recheckAccess } from "./access-recheck";

/**
 * Every STAFF call goes through here: the Supabase session's access token is forwarded on each request (read fresh), a missing session FAILS with
 * `session_expired` (never an anonymous call), and the backend decides authorization (401 = no valid session, 403 = signed in but not staff).
 */
type Query = Record<string, string | number | boolean | string[] | undefined>;
type Opts = { signal?: AbortSignal; idempotencyKey?: string };

/** A refused call may mean the person's access changed (role removed, suspended): the open page asks the API who they are now (access-recheck.ts). The error still reaches the caller. */
async function guarded<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (isAccessRefusal(error)) void recheckAccess();
    throw error;
  }
}

/** Identical GETs issued at the same moment (the shell's counters and the page's own data, a remount) are ONE request; nothing is cached after it settles (lib/api/coalesce.ts). */
const reads = createCoalescer();

export const adminApi = {
  get: async <T>(path: string, query?: Query, o?: Opts) => guarded(() => reads.share<T>(requestKey(path, query), async (signal) => (await signedInClient()).get<T>(`/api/v1/admin${path}`, query, { signal }), o?.signal)),
  post: async <T>(path: string, body?: unknown, o?: Opts) => guarded(async () => (await signedInClient()).post<T>(`/api/v1/admin${path}`, body, { idempotencyKey: o?.idempotencyKey, signal: o?.signal })),
  put: async <T>(path: string, body: unknown, o?: Opts) => guarded(async () => (await signedInClient()).put<T>(`/api/v1/admin${path}`, body, { idempotencyKey: o?.idempotencyKey, signal: o?.signal })),
  patch: async <T>(path: string, body: unknown, o?: Opts) => guarded(async () => (await signedInClient()).patch<T>(`/api/v1/admin${path}`, body, { idempotencyKey: o?.idempotencyKey, signal: o?.signal })),
  delete: async <T = void>(path: string, o?: Opts) => guarded(async () => (await signedInClient()).delete<T>(`/api/v1/admin${path}`, { idempotencyKey: o?.idempotencyKey, signal: o?.signal })),
  /** A private receipt. The response is bytes, never a public URL and never a storage path. */
  readBytes: async (path: string, o?: Opts) => guarded(async () => (await signedInClient()).readBytes(`/api/v1/admin${path}`, { signal: o?.signal })),
};
