import { User } from "lucide-react";
import { UserAvatar } from "@/components/ui/user-avatar";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useAppContext } from "@/lib/auth/use-app-context";
import { useSession } from "@/lib/auth/use-session";

export function AccountLink() {
  const t = useT();
  const { status } = useSession();
  const context = useAppContext();
  // While Supabase has not confirmed the session ("loading") we show a neutral link rather than guessing.
  const signedIn = status === "signed_in";
  // The name and picture are the APPLICATION profile (from the backend), shown once it has answered; until then (or if it cannot) the neutral "Account" label.
  const me = context.status === "ready" || context.status === "suspended" ? context.me : null;
  const name = me?.profile.displayName ?? null;
  return (
    <Link href={signedIn ? "/account" : "/auth/login"} aria-busy={(status === "loading" || (signedIn && context.status === "loading")) || undefined} className="text-label inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control px-2 text-ink transition-colors hover:bg-sand-100 lg:px-3">
      {signedIn && me ? <UserAvatar name={name ?? me.email} src={me.profile.avatarUrl} /> : <User aria-hidden className="size-6 lg:size-5" />}
      <span className="sr-only max-w-40 lg:not-sr-only lg:max-w-48 lg:truncate">{status === "loading" ? t("nav.account") : signedIn ? (name ? t("nav.accountOf", { name }) : t("nav.account")) : t("nav.signIn")}</span>
    </Link>
  );
}
