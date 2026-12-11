
import { isLocale } from "@/i18n/config";
import { ChevronRight, LogIn, PackageOpen } from "lucide-react";
import { useState } from "react";
import { LogoutButton } from "@/components/auth-block/logout-button";
import { Alert } from "@/components/ui/alert";
import { ApiErrorState } from "@/components/ui/api-error";
import { Button, ButtonLink } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { MoneyTotals } from "@/components/ui/price";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { PaymentStatusBadge, ReservationProgress, ReservationStatusBadge } from "@/features/reservations/shared";
import type { MessageKey } from "@/i18n/types";
import { dialCodes, market } from "@/config/market";
import { useFormat } from "@/i18n/format";
import { Link } from "@/components/navigation/link";
import { usePathname } from "@/components/navigation/use-app-router";
import { useT } from "@/i18n/provider";
import { cn } from "@/lib/cn";
import { useCustomerProfile } from "@/lib/api/account-hooks";
import { apiErrorKey, fieldProblems, isSessionProblem } from "@/lib/api/errors";
import { savePreferences, saveProfile } from "@/lib/api/public";
import { useMyReservations } from "@/lib/api/reservation-hooks";
import type { CustomerReservation } from "@/lib/reservations/customer-view";
import { useAdminEntry } from "@/lib/auth/use-admin-entry";
import { appContext, useAppContext } from "@/lib/auth/use-app-context";
import { useSession } from "@/lib/auth/use-session";
import { focusFirstInvalid, isBlank, isValidPhone } from "@/lib/validation";
import { loginPath } from "@/lib/auth/paths";

/**
 * Client-side account gate. The page body is rendered ONLY when Supabase has confirmed the user AND the backend's application context
 * (`GET /api/v1/me`) has said the account is active: until then nothing protected is shown and no account request is made (the hooks live in the body, which is not mounted).
 * A suspended account, an unreadable answer and an API that cannot be reached each get their own explanation; none of them grants anything.
 */
export function RequireSession({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { status } = useSession();
  const context = useAppContext();
  const loading = (
    <div role="status" aria-label={t("common.loading")}><Skeleton className="h-8 w-56" /><Skeleton className="mt-4 h-40 w-full" /></div>
  );
  if (status === "loading") return loading;
  if (status === "signed_out") {
    return (
      <EmptyState icon={<LogIn aria-hidden />} title={t("account.gate.title")} description={t("account.gate.text")}>
        <ButtonLink href="/auth/login">{t("nav.signIn")}</ButtonLink>
        <ButtonLink href="/auth/sign-up" variant="outline">{t("footer.createAccount")}</ButtonLink>
      </EmptyState>
    );
  }
  switch (context.status) {
    case "ready":
      return <>{children}</>;
    case "suspended":
      return (
        <Alert tone="warning" live="polite" title={t("account.suspended.title")}>
          <p>{t("account.suspended.text")}</p>
          <div className="mt-3"><LogoutButton variant="outline">{t("account.nav.signOut")}</LogoutButton></div>
        </Alert>
      );
    case "unauthorized":
      return (
        <Alert tone="warning" live="polite" title={t("apiErrors.session_expired")}>
          <SignInAgain />
        </Alert>
      );
    case "unavailable":
      return (
        <Alert tone="danger" live="polite" title={t("account.context.unavailableTitle")}>
          <p>{t("account.context.unavailableText")}</p>
          <div className="mt-3"><Button variant="outline" onClick={() => void appContext.refresh()}>{t("account.context.retry")}</Button></div>
        </Alert>
      );
    default:
      return loading;
  }
}

/** Sign in again and come back to this account page. */
function SignInAgain() {
  const t = useT();
  const pathname = usePathname();
  return <Link href={loginPath(pathname)} className="font-semibold underline underline-offset-2">{t("nav.signIn")}</Link>;
}

export function AccountNav() {
  const t = useT();
  const pathname = usePathname();
  const { session } = useSession();
  const adminEntry = useAdminEntry();
  const items = [
    { href: "/account", label: t("account.nav.overview"), exact: true },
    { href: "/account/reservations", label: t("account.nav.reservations") },
    { href: "/account/profile", label: t("account.nav.profile") },
    // Team members only (the answer comes from the backend's /me); the link leads to /admin, which is gated on the server anyway.
    ...(adminEntry ? [{ href: "/admin", label: t("account.nav.administration") }] : []),
  ];
  return (
    <nav aria-label={t("account.nav.label")} className="no-scrollbar -mx-4 overflow-x-auto border-b border-ink px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-4 sm:gap-6">
        {items.map((i) => {
          const active = i.exact ? pathname === i.href : pathname.startsWith(i.href);
          return (
            <li key={i.href} className="shrink-0">
              <Link href={i.href} aria-current={active ? "page" : undefined} className={cn("text-label flex min-h-12 items-center border-b-3 transition-colors", active ? "border-brand-700 font-semibold text-ink" : "border-transparent text-ink-soft hover:text-ink")}>{i.label}</Link>
            </li>
          );
        })}
        {session && (
          <li className="ml-auto shrink-0">
            <LogoutButton variant="ghost" className="text-label min-h-12 px-2 font-normal text-ink-soft">{t("account.nav.signOut")}</LogoutButton>
          </li>
        )}
      </ul>
    </nav>
  );
}

/** A failed account call: an expired session says so and offers to sign in again (it is never retried as a guest); anything else gets a retry. */
function AccountError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useT();
  if (isSessionProblem(error)) {
    return (
      <Alert tone="warning" live="polite" title={t("apiErrors.session_expired")}>
        <SignInAgain />
      </Alert>
    );
  }
  return <ApiErrorState error={error} onRetry={onRetry} />;
}

const itemCount = (r: CustomerReservation) => r.lines.reduce((n, l) => n + l.quantity, 0);

function ReservationRow({ r }: { r: CustomerReservation }) {
  const t = useT();
  const fmt = useFormat();
  return (
      <Link href={`/reservations/${encodeURIComponent(r.reference)}?mine=${encodeURIComponent(r.id)}`} className="flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-4 transition-colors hover:bg-sand-50 sm:flex-nowrap sm:gap-x-4">
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <p className="text-label font-semibold" translate="no">{r.reference}</p>
          <p className="text-caption text-ink-soft">{fmt.date(r.createdAt, "short")} · {t("account.reservations.items", { count: itemCount(r) })}</p>
          <p className="text-caption mt-1 text-ink-soft">{t(`statusPanel.nextText.${r.status}` as MessageKey)}</p>
        </div>
        <div className="hidden sm:block"><PaymentStatusBadge status={r.payment.status} due={{ method: r.order?.paymentMethod, order: r.status }} /></div>
        <ReservationStatusBadge status={r.status} order={r.order} />
        <p className="text-label hidden w-32 text-right sm:block"><MoneyTotals totals={r.totals} /></p>
        <ChevronRight aria-hidden className="ml-auto size-4 shrink-0 text-ink-muted sm:ml-0" />
      </Link>
  );
}

export function OverviewView() {
  return <RequireSession><OverviewBody /></RequireSession>;
}

function OverviewBody() {
  const t = useT();
  const context = useAppContext();
  const profile = useCustomerProfile();
  const recent = useMyReservations(0, 3);
  // The greeting uses the APPLICATION profile (the backend's answer), never the provider's metadata.
  const name = (context.status === "ready" ? context.me.profile.firstName ?? context.me.profile.displayName : null) ?? profile.data?.firstName ?? "";
  const failure = profile.error ?? recent.error;
  return (
    <>
      <h1 className="text-h1 text-balance break-words">{name ? t("account.overview.hello", { name }) : t("account.overview.hello", { name }).replace(/[\s,]+$/, "")}</h1>
      <p className="text-body mt-1 text-ink-soft">{t("account.overview.intro")}</p>
      {failure != null && <div className="mt-5"><AccountError error={failure} onRetry={() => { profile.reload(); recent.reload(); }} /></div>}
      <section className="mt-8" aria-labelledby="recent-title">
        <div className="mb-3 flex items-end justify-between gap-4"><h2 id="recent-title" className="text-h2">{t("account.overview.recent")}</h2><Link href="/account/reservations" className="text-label inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">{t("account.overview.viewAll")}</Link></div>
        {recent.loading && !recent.items.length ? <Skeleton className="h-40 w-full" /> : recent.items.length === 0 ? (
          <div className="border-y border-line py-8">
            <p className="text-body text-ink-soft">{t("account.reservations.empty")}</p>
            <ButtonLink href="/products" className="mt-4">{t("cart.continueBrowsing")}</ButtonLink>
          </div>
        ) : (
          <>
            {/* The latest one is the one people come for: its stages are drawn out. */}
            <div className="ticket">
              <ReservationRow r={recent.items[0]} />
              <ReservationProgress status={recent.items[0].status} order={recent.items[0].order} className="border-t border-dashed border-line-strong px-3 py-5 sm:px-6" />
            </div>
            {recent.items.length > 1 && <ul className="mt-3 divide-y divide-line border-b border-line">{recent.items.slice(1).map((r) => <li key={r.id}><ReservationRow r={r} /></li>)}</ul>}
          </>
        )}
      </section>
      <div className="mt-10 grid gap-8 sm:grid-cols-2">
        <section className="border-t border-ink pt-4">
          <h2 className="text-h3">{t("account.overview.profileCard")}</h2>
          {profile.data ? (
            profile.data.firstName || profile.data.lastName ? (
              <p className="text-body mt-2 break-words text-ink-soft">{profile.data.firstName} {profile.data.lastName}<br />{profile.data.email}<br />{[profile.data.dialCode, profile.data.phone].filter(Boolean).join(" ")}</p>
            ) : (
              <p className="text-body mt-2 break-words text-ink-soft">{profile.data.email}<br />{t("account.profile.incomplete")}</p>
            )
          ) : <Skeleton className="mt-3 h-12 w-3/4" />}
          <Link href="/account/profile" className="text-label mt-2 inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">{t("account.overview.editProfile")}</Link>
        </section>
        <section className="border-t border-ink pt-4">
          <h2 className="text-h3">{t("nav.trackReservation")}</h2>
          <p className="text-body mt-2 text-ink-soft">{t("track.lookup.intro")}</p>
          <Link href="/reservations" className="text-label mt-2 inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4">{t("account.overview.track")}</Link>
        </section>
      </div>
    </>
  );
}

const PAGE_SIZE = 10;

export function ReservationsView() {
  return <RequireSession><ReservationsBody /></RequireSession>;
}

function ReservationsBody() {
  const t = useT();
  const [page, setPage] = useState(0);
  const mine = useMyReservations(page, PAGE_SIZE);
  return (
    <>
      <h1 className="text-h1">{t("account.reservations.title")}</h1>
      {mine.error != null ? (
        <div className="mt-6"><AccountError error={mine.error} onRetry={mine.reload} /></div>
      ) : mine.loading && !mine.items.length ? (
        <div role="status" aria-label={t("common.loading")} className="mt-6"><Skeleton className="h-16 w-full" /></div>
      ) : mine.items.length === 0 && page === 0 ? (
        <EmptyState icon={<PackageOpen aria-hidden />} title={t("account.reservations.empty")} description={t("account.reservations.emptyText")}><ButtonLink href="/products">{t("cart.continueBrowsing")}</ButtonLink></EmptyState>
      ) : (
        <>
          <ul className="mt-6 space-y-4">{mine.items.map((r) => (
            <li key={r.id} className="overflow-hidden rounded-panel border border-line bg-surface">
              <ReservationRow r={r} />
              <ReservationProgress status={r.status} order={r.order} className="border-t border-dashed border-line-strong px-3 py-5" />
            </li>
          ))}</ul>
          {mine.totalPages > 1 && (
            <nav aria-label={t("catalog.pagination")} className="mt-4 flex items-center justify-between gap-3">
              <Button variant="outline" disabled={page === 0 || mine.loading} onClick={() => setPage((p) => Math.max(0, p - 1))}>{t("catalog.previous")}</Button>
              <p className="text-label font-normal text-ink-soft">{t("catalog.page", { n: page + 1 })} / {mine.totalPages}</p>
              <Button variant="outline" disabled={page + 1 >= mine.totalPages || mine.loading} onClick={() => setPage((p) => p + 1)}>{t("catalog.next")}</Button>
            </nav>
          )}
        </>
      )}
    </>
  );
}

export function ProfileView() {
  return <RequireSession><ProfileBody /></RequireSession>;
}

function ProfileBody() {
  const t = useT();
  const profile = useCustomerProfile();
  return (
    <>
      <h1 className="text-h1">{t("account.profile.title")}</h1>
      {profile.error != null ? <div className="mt-6"><AccountError error={profile.error} onRetry={profile.reload} /></div>
        : profile.data ? <ProfileForm initial={profile.data} />
        : <div role="status" aria-label={t("common.loading")} className="mt-6"><Skeleton className="h-64 max-w-xl" /></div>}
      <PreferencesForm />
    </>
  );
}

/**
 * The preferred currency. It is stored by the API (`PUT /api/v1/me/preferences`) and what the form shows afterwards is the API's answer; nothing is kept in the browser. Choosing
 * a currency never converts a price: it only picks which of a product's own prices is shown first, where the product has one in that currency.
 */
function PreferencesForm() {
  const t = useT();
  const toast = useToast();
  const context = useAppContext();
  const stored = context.status === "ready" ? context.me.preferences : null;
  const canEdit = context.status === "ready" && context.me.capabilities.includes("EDIT_PREFERENCES");
  const [choice, setChoice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  if (!stored || !canEdit) return null;
  const value = choice ?? stored.currency ?? "";
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setFailure(undefined);
    try {
      const saved = await savePreferences({ currency: value || null, locale: stored.locale });
      appContext.applyPreferences({ currency: saved.currency === "HTG" || saved.currency === "USD" ? saved.currency : null, locale: isLocale(saved.locale) ? saved.locale : null });
      setChoice(null);
      toast.show({ tone: "success", message: t("account.preferences.saved") });
    } catch (err) {
      setFailure(err);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form method="post" onSubmit={submit} className="mt-10 grid max-w-2xl gap-4 border-t border-ink pt-5" aria-labelledby="prefs-title">
      <h2 id="prefs-title" className="text-h3">{t("account.preferences.title")}</h2>
      {failure != null && (isSessionProblem(failure) ? <AccountError error={failure} onRetry={() => setFailure(undefined)} /> : <Alert tone="danger" live="assertive">{t(apiErrorKey(failure))}</Alert>)}
      <SelectField label={t("account.preferences.currencyLabel")} hint={t("account.preferences.currencyHint")} value={value} onChange={(e) => setChoice(e.target.value)}>
        <option value="">{t("account.preferences.currencyNone")}</option>
        {market.currencies.map((c) => <option key={c} value={c}>{c}</option>)}
      </SelectField>
      <div><Button type="submit" loading={saving} disabled={value === (stored.currency ?? "")}>{t("account.preferences.save")}</Button></div>
    </form>
  );
}

/** Mounted once the profile has loaded. Saving calls the API; the saved record it answers with is what is shown, nothing is "saved" locally. */
function ProfileForm({ initial }: { initial: { firstName: string | null; lastName: string | null; dialCode: string | null; phone: string | null; email: string | null } }) {
  const t = useT();
  const toast = useToast();
  const [draft, setDraft] = useState({ firstName: initial.firstName ?? "", lastName: initial.lastName ?? "", dialCode: initial.dialCode ?? dialCodes[0], phone: initial.phone ?? "" });
  const email = initial.email ?? "";
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const next: Record<string, string> = {};
    if (isBlank(draft.firstName)) next.firstName = t("validation.firstName");
    if (isBlank(draft.lastName)) next.lastName = t("validation.lastName");
    if (!isValidPhone(draft.phone)) next.phone = t("validation.phone");
    setErrors(next);
    setFailure(undefined);
    if (Object.keys(next).length) { window.setTimeout(() => focusFirstInvalid(form)); return; }
    setSaving(true);
    try {
      const saved = await saveProfile({ firstName: draft.firstName.trim(), lastName: draft.lastName.trim(), dialCode: draft.dialCode, phone: draft.phone.trim(), email: email || undefined });
      setDraft({ firstName: saved.firstName ?? "", lastName: saved.lastName ?? "", dialCode: saved.dialCode ?? draft.dialCode, phone: saved.phone ?? "" });
      toast.show({ tone: "success", message: t("account.profile.saved") });
      void appContext.refresh();   // the header and greeting show the NAME the backend now holds
    } catch (err) {
      const fields = fieldProblems(err);
      const mapped: Record<string, string> = {};
      if (fields.firstName) mapped.firstName = t("validation.firstName");
      if (fields.lastName) mapped.lastName = t("validation.lastName");
      if (fields.phone || fields.dialCode) mapped.phone = t("validation.phone");
      setErrors(mapped);
      setFailure(err);
    } finally {
      setSaving(false);
    }
  };
  const edit = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setDraft({ ...draft, [k]: e.target.value }); setErrors((x) => ({ ...x, [k]: "" })); };
  return (
    <form method="post" onSubmit={submit} noValidate className="mt-6 grid max-w-2xl gap-4 sm:grid-cols-2">
      {failure != null && <div className="sm:col-span-2">{isSessionProblem(failure) ? <AccountError error={failure} onRetry={() => setFailure(undefined)} /> : <Alert tone="danger" live="assertive">{t(apiErrorKey(failure))}</Alert>}</div>}
      <TextField label={t("account.profile.firstName")} autoComplete="given-name" value={draft.firstName} onChange={edit("firstName")} error={errors.firstName} />
      <TextField label={t("account.profile.lastName")} autoComplete="family-name" value={draft.lastName} onChange={edit("lastName")} error={errors.lastName} />
      <TextField label={t("account.profile.email")} className="sm:col-span-2" type="email" value={email} readOnly hint={t("account.profile.emailHint")} />
      <div className="grid grid-cols-[7.5rem_1fr] gap-3 sm:col-span-2">
        <SelectField label={t("account.profile.dialCode")} value={draft.dialCode} onChange={edit("dialCode")}>{dialCodes.map((d) => <option key={d}>{d}</option>)}</SelectField>
        <TextField label={t("account.profile.phone")} type="tel" autoComplete="tel-national" value={draft.phone} onChange={edit("phone")} error={errors.phone} />
      </div>
      <div className="sm:col-span-2"><Button type="submit" size="lg" loading={saving}>{t("account.profile.save")}</Button></div>
    </form>
  );
}
