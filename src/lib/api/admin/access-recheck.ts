import type { MeDto } from "../dto";
import { ApiError } from "../http";

/**
 * When the API refuses an administration call (401/403) the person's access may have changed since the page was opened: their administrator role was removed in the sign-in
 * provider's dashboard, they were suspended, or their role changed. The server-side gate (`features/admin/admin-gate.tsx`) only runs when a page is first requested, so the open page
 * asks the API who this person is NOW and acts on the answer: leave (the gate then shows the sign-in or access-denied state), reload (permissions changed: the menu must follow),
 * or stay (the refusal was about one action). Hiding the menu is never the protection: the API refused the call that triggered this.
 */
export type Verdict = "leave" | "reload" | "stay";
export type WhoAmI = { kind: "me"; me: MeDto } | { kind: "unauthenticated" } | { kind: "unreachable" };
export interface KnownAccess { role: string | null; permissions: string[] }

const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().every((p, i) => p === [...b].sort()[i]);

export function verdictAfterRefusal(who: WhoAmI, known: KnownAccess): Verdict {
  if (who.kind === "unauthenticated") return "leave";
  if (who.kind === "unreachable") return "stay"; // cannot tell: never throw the person out because the network blinked
  const { me } = who;
  if (!me.staff || me.accountStatus === "SUSPENDED") return "leave"; // role removed, second factor missing, or suspended: the gate decides what to show
  if ((me.role ?? null) !== known.role || !same(me.permissions ?? [], known.permissions)) return "reload"; // still staff, but with different rights
  return "stay";
}

/** An administration call refused because of who the caller is (not a validation or conflict). */
export const isAccessRefusal = (error: unknown): boolean => error instanceof ApiError && (error.problem.status === 401 || error.problem.status === 403);

const RELOAD_KEY = "ana.admin.access-reload";
const RELOAD_MIN_GAP_MS = 30_000;

let known: KnownAccess | null = null;
let inFlight: Promise<void> | null = null;

/** The identity the page was rendered with (set by the provider; display data from the server-side gate). */
export function rememberAccess(access: KnownAccess) {
  known = access;
}

function localeOfPath(): string {
  const first = window.location.pathname.split("/")[1];
  return first === "ht" ? "ht" : "fr";
}

async function whoAmI(): Promise<WhoAmI> {
  try {
    const { getMe } = await import("../public");
    return { kind: "me", me: await getMe() };
  } catch (e) {
    return e instanceof ApiError && e.problem.status === 401 ? { kind: "unauthenticated" } : { kind: "unreachable" };
  }
}

/** Called when an administration call was refused. One check at a time; a page is reloaded at most once per 30 seconds, so a permission the screen still asks for can never loop. */
export function recheckAccess(): Promise<void> {
  if (typeof window === "undefined" || !known) return Promise.resolve();
  if (inFlight) return inFlight;
  const snapshot = known;
  inFlight = (async () => {
    const verdict = verdictAfterRefusal(await whoAmI(), snapshot);
    if (verdict === "leave") {
      // A FULL page load on purpose: client-side navigation does not re-run the server-side gate (layouts persist), and the gate is what decides between sign-in, access-denied and the dashboard.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/${localeOfPath()}/admin`);
    } else if (verdict === "reload") {
      let last = 0;
      try { last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0); } catch { /* storage blocked: reload anyway, once */ }
      if (Date.now() - last > RELOAD_MIN_GAP_MS) {
        try { window.sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* ignore */ }
        window.location.reload();
      }
    }
  })().finally(() => { inFlight = null; });
  return inFlight;
}
