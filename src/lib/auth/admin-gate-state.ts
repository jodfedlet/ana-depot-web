import type { AppContextState } from "./app-context";
import { canAccessAdmin } from "./authorization";

export type AdminGateState = "loading" | "login" | "expired" | "unavailable" | "mfa" | "forbidden" | "allowed";

export function adminGateState(context: AppContextState): AdminGateState {
  switch (context.status) {
    case "loading":
      return "loading";
    case "guest":
      return "login";
    case "unauthorized":
      return "expired";
    case "unavailable":
      return "unavailable";
    case "suspended":
      return "forbidden";
    case "ready":
      if (context.me.mfaRequired) return "mfa";
      return canAccessAdmin(context.me) ? "allowed" : "forbidden";
  }
}
