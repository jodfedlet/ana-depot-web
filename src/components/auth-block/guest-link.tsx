import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";

/** "Continue as guest": a plain link rendered by the PAGE, outside the Supabase form area. Guests browse and reserve without an account. */
export function GuestLink() {
  const t = useT();
  return (
    <p className="text-label mt-5 px-4 text-center font-normal text-ink-soft">
      {t("auth.login.guestText")}{" "}
      <Link href="/products" className="font-semibold text-brand-700 underline underline-offset-4">{t("auth.login.guestLink")}</Link>
    </p>
  );
}
