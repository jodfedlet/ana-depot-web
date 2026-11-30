/**
 * The backend's answer to "who is this token?": `GET {API base URL}/api/v1/me` (see lib/api/base-url.ts).
 * Authentication (Supabase Auth) says WHO someone is; this says what Ana Dépôt lets them do. `staff` is true only for
 * members provisioned in the backend (never derived from user-editable metadata). `role` and `permissions` come from the backend's staff table
 * (Owner, Administrator, Manager, Staff); the frontend only ever asks the questions in `authorization.ts`, and only to decide what to SHOW (every endpoint authorizes again).
 */
import { type CurrencyCode, isSupportedCurrency } from "@/lib/money";

export interface Me {
  userId: string;
  email: string;
  emailVerified: boolean;
  staff: boolean;
  /** An active team member whose session still lacks the second factor: not staff yet, they must enroll or verify. */
  mfaRequired: boolean;
  /** This session got in with a recovery code instead of an authenticator (D15): it is time-limited and the member should make new codes. */
  mfaRecovered: boolean;
  /** OWNER | MANAGER | STAFF for an active team member, otherwise null. */
  role: string | null;
  permissions: string[];
  customerProfileId: string | null;
  /** Decided by the store (the API), not by the sign-in provider: a SUSPENDED account keeps its login but the API refuses everything except this answer. */
  accountStatus: AccountStatus;
  /** Name and picture for DISPLAY: the customer record's name, else what the sign-in provider gave (cleaned by the API). Never used for a decision. */
  profile: MeProfile;
  /** What the person chose, stored by the API (`PUT /api/v1/me/preferences`). `null` = no choice yet. */
  preferences: MePreferences;
  /** What the interface may OFFER (the API derives them from the same facts it enforces). Offering is never permission: every endpoint re-checks. */
  capabilities: string[];
}

export type AccountStatus = "ACTIVE" | "SUSPENDED";
export interface MeProfile { displayName: string | null; firstName: string | null; lastName: string | null; avatarUrl: string | null; complete: boolean }
export interface MePreferences { currency: CurrencyCode | null; locale: "fr" | "ht" | null }

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

function parseProfile(v: unknown): MeProfile | null {
  if (v === undefined || v === null) return { displayName: null, firstName: null, lastName: null, avatarUrl: null, complete: false };
  if (typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  const avatar = str(p.avatarUrl);
  return { displayName: str(p.displayName), firstName: str(p.firstName), lastName: str(p.lastName), avatarUrl: avatar !== null && /^https:\/\//.test(avatar) ? avatar : null, complete: p.complete === true };
}

function parsePreferences(v: unknown): MePreferences | null {
  if (v === undefined || v === null) return { currency: null, locale: null };
  if (typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  const currency = str(p.currency);
  const locale = str(p.locale);
  if (currency !== null && !isSupportedCurrency(currency)) return null;
  if (locale !== null && locale !== "fr" && locale !== "ht") return null;
  return { currency: currency as CurrencyCode | null, locale: locale as "fr" | "ht" | null };
}

/** Strict parser: anything unexpected is rejected rather than trusted (a malformed body must never grant access). */
export function parseMe(body: unknown): Me | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.userId !== "string" || typeof b.email !== "string") return null;
  if (typeof b.staff !== "boolean" || typeof b.emailVerified !== "boolean") return null;
  if (!Array.isArray(b.permissions) || !b.permissions.every((p) => typeof p === "string")) return null;
  if (b.role !== undefined && b.role !== null && typeof b.role !== "string") return null;
  if (b.mfaRequired !== undefined && typeof b.mfaRequired !== "boolean") return null;
  const profile = b.customerProfileId;
  if (profile !== null && profile !== undefined && typeof profile !== "string") return null;
  if (b.accountStatus !== undefined && b.accountStatus !== "ACTIVE" && b.accountStatus !== "SUSPENDED") return null;
  if (b.capabilities !== undefined && (!Array.isArray(b.capabilities) || !b.capabilities.every((c) => typeof c === "string"))) return null;
  const shown = parseProfile(b.profile);
  const preferences = parsePreferences(b.preferences);
  if (!shown || !preferences) return null;
  const suspended = b.accountStatus === "SUSPENDED";
  // A suspended account is offered nothing and is never staff, whatever else the body says (deny by default).
  const staff = b.staff && !suspended;
  return {
    userId: b.userId,
    email: b.email,
    emailVerified: b.emailVerified,
    staff,
    mfaRequired: b.mfaRequired === true && !staff && !suspended,
    mfaRecovered: b.mfaRecovered === true && staff,
    role: staff && typeof b.role === "string" ? b.role : null,
    permissions: staff ? (b.permissions as string[]) : [],
    customerProfileId: (profile as string | null | undefined) ?? null,
    accountStatus: suspended ? "SUSPENDED" : "ACTIVE",
    profile: shown,
    preferences,
    capabilities: suspended ? [] : ((b.capabilities as string[] | undefined) ?? []),
  };
}

export type MeResult = { kind: "ok"; me: Me } | { kind: "unauthorized" } | { kind: "unreachable" };

export interface FetchMeOptions {
  apiBaseUrl: string | undefined;
  accessToken: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Calls the backend. Any failure other than a clean 401 is "unreachable": access is denied, never assumed. */
export async function fetchMe({ apiBaseUrl, accessToken, fetchImpl = fetch, timeoutMs = 5000 }: FetchMeOptions): Promise<MeResult> {
  if (!apiBaseUrl) return { kind: "unreachable" };
  try {
    const response = await fetchImpl(`${apiBaseUrl.replace(/\/+$/, "")}/api/v1/me`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 401 || response.status === 403) return { kind: "unauthorized" };
    if (!response.ok) return { kind: "unreachable" };
    const me = parseMe(await response.json());
    return me ? { kind: "ok", me } : { kind: "unreachable" };
  } catch {
    return { kind: "unreachable" };
  }
}
