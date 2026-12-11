
import { Bell, BellRing, ChevronDown, ClipboardList, LayoutDashboard, Mail, Menu, Package, Boxes, Settings, Shield, Tags, UserCog, Users, Wallet, BarChart3, Truck } from "lucide-react";
import { Suspense, createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Wordmark } from "@/components/layout/wordmark";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Skeleton } from "@/components/ui/states";
import { LanguageSelector } from "@/i18n/language-selector";
import { Link } from "@/components/navigation/link";
import { usePathname, useAppRouter } from "@/components/navigation/use-app-router";
import { useT } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/types";
import { type AdminSignals, useAdminSignals } from "@/lib/api/admin/signals";
import { cn } from "@/lib/cn";
import { useSession } from "@/lib/auth/use-session";
import { useAdminSession } from "./admin-identity";
import { StaffAlertsPanel, useStaffAlerts } from "./staff-alerts";
import { holdUpdates } from "@/lib/pwa/busy";
import { canOpenAdminPage } from "@/lib/admin/access";
import { EmptyState } from "@/components/ui/states";
import { ShieldAlert } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { useLocation } from "react-router";
import { loginPath } from "@/lib/auth/paths";

// ---------- unsaved changes guard ----------
interface GuardValue { setDirty: (dirty: boolean) => void; go: (href: string) => void }
const GuardContext = createContext<GuardValue>({ setDirty: () => undefined, go: () => undefined });

/** Pages with editable forms call this so navigation away asks for confirmation (in-app AND browser unload). */
export function useUnsavedChanges(dirty: boolean) {
  const { setDirty } = useContext(GuardContext);
  useEffect(() => {
    setDirty(dirty);
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", handler);
    const release = holdUpdates("unsaved-changes"); // a new deployment is never applied over unsaved work (lib/pwa/busy.ts)
    return () => { window.removeEventListener("beforeunload", handler); release(); };
  }, [dirty, setDirty]);
  useEffect(() => () => setDirty(false), [setDirty]);
}

// ---------- loading (shown while the client confirms the Supabase session and backend context) ----------
export function AdminLoading() {
  const t = useT();
  return <div className="p-8" role="status" aria-label={t("admin.guard.loading")}><Skeleton className="h-8 w-56" /><Skeleton className="mt-4 h-40 w-full" /></div>;
}

// ---------- popover ----------
function Popover({ label, trigger, children, align = "right" }: { label: string; trigger: ReactNode; children: ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 hover:bg-sand-100">{trigger}</button>
      {open && <div className={cn("absolute top-full z-50 mt-2 w-72 rounded-card border border-line bg-surface p-2 shadow-float", align === "right" ? "right-0" : "left-0")}>{children}</div>}
    </div>
  );
}

// ---------- shell ----------
type NavItem = { href: string; key: MessageKey; icon: typeof LayoutDashboard; exact?: boolean; badge?: "pending" | "stock"; alsoActive?: string[] };
const navGroups: { key: MessageKey; items: NavItem[] }[] = [
  { key: "admin.nav.groupToday", items: [
    { href: "/admin/dashboard", key: "admin.nav.dashboard", icon: LayoutDashboard, exact: true },
    { href: "/admin/reservations", key: "admin.nav.reservations", icon: ClipboardList, badge: "pending" },
    { href: "/admin/payments", key: "admin.nav.payments", icon: Wallet },
    { href: "/admin/manual-payments", key: "admin.nav.manualPayments", icon: Wallet },
    { href: "/admin/delivery", key: "adminDelivery.nav", icon: Truck },
  ] },
  { key: "admin.nav.groupCatalog", items: [
    { href: "/admin/products", key: "admin.nav.products", icon: Package },
    { href: "/admin/categories", key: "admin.nav.categories", icon: Tags },
    { href: "/admin/inventory", key: "admin.nav.inventory", icon: Boxes, badge: "stock" },
  ] },
  { key: "admin.nav.groupCustomers", items: [
    { href: "/admin/customers", key: "admin.nav.customers", icon: Users },
    { href: "/admin/reports", key: "admin.nav.reports", icon: BarChart3 },
    { href: "/admin/notifications", key: "adminNotif.nav", icon: Mail },
  ] },
  { key: "admin.nav.groupStore", items: [
    { href: "/admin/settings", key: "admin.nav.storeSettings", icon: Settings, alsoActive: ["/admin/pickup-settings", "/admin/payment-methods"] },
    { href: "/admin/team", key: "adminTeam.nav", icon: UserCog },
    { href: "/admin/security", key: "adminSecurity.nav", icon: Shield },
  ] },
];

const isActive = (pathname: string, { href, exact, alsoActive }: NavItem) => (exact ? pathname === href : pathname.startsWith(href) || (alsoActive ?? []).some((p) => pathname.startsWith(p)));

/** Where the person is, as "group / section", said in the top bar. */
function Context() {
  const t = useT();
  const pathname = usePathname();
  for (const group of navGroups) {
    const item = group.items.find((i) => isActive(pathname, i));
    if (item) return (
      <p className="text-label hidden min-w-0 truncate font-normal text-ink-muted sm:block">
        <span>{t(group.key)}<span aria-hidden className="mx-2 text-line-strong">/</span></span>
        <span className="font-semibold text-ink">{t(item.key)}</span>
      </p>
    );
  }
  return <p className="text-label hidden min-w-0 truncate font-semibold sm:block">{t("admin.brand")}</p>;
}

/** `deep` is the sidebar on the brand surface; the phone drawer uses the light one. */
function NavList({ onNavigate, signals, deep = false }: { onNavigate?: () => void; signals: AdminSignals; deep?: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const { go } = useContext(GuardContext);
  const { permissions } = useAdminSession();
  const badges = { pending: signals.pending ?? 0, stock: signals.stockAttention ?? 0 }; // unknown (loading/failed) shows no badge, never an invented number
  return (
    <nav aria-label={t("admin.nav.label")} className="space-y-5">
      {navGroups.map((group) => {
        const items = group.items.filter((item) => canOpenAdminPage(permissions, item.href));
        if (!items.length) return null;
        return (
          <div key={group.key}>
            <p className={cn("text-eyebrow px-3", deep ? "text-brand-200" : "text-ink-muted")}>{t(group.key)}</p>
            <ul className="mt-1 space-y-px">
              {items.map((item) => {
                const { href, key, icon: Icon, badge } = item;
                const active = isActive(pathname, item);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      onClick={(e) => { e.preventDefault(); onNavigate?.(); go(href); }}
                      className={cn(
                        "text-label flex min-h-11 items-center gap-3 rounded-control px-3 transition-colors lg:min-h-10",
                        deep
                          ? active ? "bg-canvas font-semibold text-brand-900" : "font-normal text-brand-50 hover:bg-white/10 hover:text-white"
                          : active ? "bg-brand-900 font-semibold text-white" : "font-normal text-ink-soft hover:bg-sand-100 hover:text-ink",
                      )}
                    >
                      <Icon aria-hidden className="size-[1.125rem] shrink-0" />
                      <span className="flex-1">{t(key)}</span>
                      {badge && badges[badge] > 0 && <span className="grid min-w-5 place-items-center rounded-[0.1875rem] bg-accent-600 px-1.5 text-xs font-bold text-white"><span aria-hidden>{badges[badge]}</span></span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

/** A page the role may not open shows an explanation instead of screens whose API calls the server would refuse. The server is the real gate (D14). */
function PageAccess({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const { permissions, role } = useAdminSession();
  if (canOpenAdminPage(permissions, pathname)) return <>{children}</>;
  return (
    <EmptyState icon={<ShieldAlert aria-hidden />} title={t("adminRole.noAccessTitle")} description={t("adminRole.noAccessText", { role: role ? t(`adminRole.role.${role as "OWNER" | "ADMIN" | "MANAGER" | "STAFF"}`) : "—" })}>
      <ButtonLink href="/admin/dashboard" variant="outline">{t("adminRole.backToDashboard")}</ButtonLink>
    </EmptyState>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const t = useT();
  const router = useAppRouter();
  const { session, signOut, mfaRecovered } = useAdminSession();
  const auth = useSession();
  const signals = useAdminSignals(session?.permissions ?? []);
  const pending = signals.recent;
  const pendingCount = signals.pending ?? 0;
  const staffAlerts = useStaffAlerts();
  const alertCount = staffAlerts.count ?? 0;
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const dirtyRef = useRef(false);
  const signingOut = useRef(false);   // the person pressed "sign out": that is not an expired session

  const setDirty = useCallback((d: boolean) => { dirtyRef.current = d; }, []);
  const go = (href: string) => {
    if (dirtyRef.current) setLeaveTo(href);
    else router.push(href);
  };
  const guard = { setDirty, go };

  // If the Supabase session ends while the page is open (expiry, revocation, sign-out in another tab), leave the admin.
  const authStatus = auth.status;
  const { pathname, search } = useLocation();
  useEffect(() => {
    if (authStatus === "signed_out" && !signingOut.current) router.replace(loginPath(`${pathname}${search}`, "expired")); // sign-in returns to this page
  }, [authStatus, router, pathname, search]);

  return (
    <GuardContext.Provider value={guard}>
      <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        {/* the column keeps its colour for the whole page; its content stays in view */}
        <aside className="on-deep hidden bg-brand-900 text-white lg:block">
          <div className="sticky top-0 flex h-dvh flex-col gap-6 overflow-y-auto p-3">
          <div className="px-2 pt-3"><Wordmark href="/admin/dashboard" tone="light" /><p className="text-caption mt-2 pl-[2.625rem] text-brand-200">{t("admin.brand")}</p></div>
          <Suspense fallback={<Skeleton className="h-40 w-full bg-white/10" />}><NavList signals={signals} deep /></Suspense>
          <div className="mt-auto border-t border-white/15 pt-2"><Link href="/" className="text-label inline-flex min-h-11 items-center px-3 font-semibold text-white underline-offset-4 hover:underline">{t("admin.nav.viewStore")} →</Link></div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface px-3 sm:px-6 lg:px-8">
            <button type="button" onClick={() => setMenuOpen(true)} aria-label={t("admin.nav.openMenu")} aria-haspopup="dialog" className="-ml-1 grid size-11 shrink-0 place-items-center rounded-control hover:bg-sand-100 lg:hidden"><Menu aria-hidden className="size-6" /></button>
            <Context />
            <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-2">
              <LanguageSelector />
              <Popover label={alertCount > 0 ? `${t("adminAlerts.label")} (${alertCount})` : t("adminAlerts.label")} trigger={<><BellRing aria-hidden className="size-5" />{alertCount > 0 && <span aria-hidden data-count={alertCount} className="grid min-w-5 place-items-center rounded-[0.1875rem] bg-accent-600 px-1.5 text-xs font-bold text-white after:content-[attr(data-count)]" />}</>}>
                <StaffAlertsPanel alerts={staffAlerts} />
              </Popover>
              <Popover label={pendingCount > 0 ? `${t("admin.topbar.notifications")} (${pendingCount})` : t("admin.topbar.notifications")} trigger={<><Bell aria-hidden className="size-5" />{pendingCount > 0 && <span aria-hidden data-count={pendingCount} className="grid min-w-5 place-items-center rounded-[0.1875rem] bg-accent-600 px-1.5 text-xs font-bold text-white after:content-[attr(data-count)]" />}</>}>
                <p className="text-label px-2 py-1.5 font-semibold">{t("admin.topbar.notifications")}</p>
                {pendingCount === 0 ? <p className="text-label px-2 py-2 font-normal text-ink-soft">{t("admin.topbar.none")}</p> : (
                  <ul>
                    <li className="text-label px-2 py-1 font-normal text-ink-soft" role="status">{t("admin.topbar.pending", { count: pendingCount })}</li>
                    {pending.slice(0, 4).map((r) => (
                      <li key={r.id}><Link href={`/admin/reservations/${r.reference}`} className="text-label flex min-h-11 items-center justify-between rounded-control px-2 hover:bg-sand-50"><span translate="no" className="font-semibold">{r.reference}</span><span className="text-ink-soft">{r.contact.firstName}</span></Link></li>
                    ))}
                    <li><Link href="/admin/reservations?status=pending_review" className="text-label flex min-h-11 items-center rounded-control px-2 font-semibold text-brand-700 hover:bg-sand-50">{t("admin.dashboard.viewAll")}</Link></li>
                  </ul>
                )}
              </Popover>
              <Popover label={t("admin.topbar.account")} trigger={<><span className="grid size-8 place-items-center rounded-control bg-brand-900 text-sm font-semibold text-white">{session?.name.charAt(0)}</span><ChevronDown aria-hidden className="size-4" /></>}>
                <p className="text-label px-2 py-1.5 font-normal text-ink-soft">{t("admin.topbar.signedInAs", { name: session?.name ?? "" })}</p>
                <Link href="/admin/security" className="text-label flex min-h-11 w-full items-center rounded-control px-2 hover:bg-sand-50">{t("adminSecurity.nav")}</Link>
                <button type="button" className="text-label flex min-h-11 w-full items-center rounded-control px-2 text-left hover:bg-sand-50" onClick={() => { signingOut.current = true; void signOut(); }}>{t("admin.topbar.signOut")}</button>
              </Popover>
            </div>
          </header>
          <main id="main" className="mx-auto w-full min-w-0 max-w-[90rem] flex-1 p-4 sm:p-6 lg:p-8">{mfaRecovered && <Alert tone="warning" className="mb-4"><span>{t("adminSecurity.recoveredBanner")} </span><Link href="/admin/security" className="font-semibold underline">{t("adminSecurity.recoveredLink")}</Link></Alert>}<Suspense fallback={<AdminLoading />}><PageAccess>{children}</PageAccess></Suspense></main>
        </div>
      </div>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title={t("admin.nav.menu")} side="left"><Suspense fallback={<Skeleton className="h-40 w-full" />}><NavList onNavigate={() => setMenuOpen(false)} signals={signals} /></Suspense></Drawer>

      <Drawer
        open={leaveTo !== null}
        onClose={() => setLeaveTo(null)}
        title={t("admin.pickupSettings.unsaved.leaveTitle")}
        side="center"
        footer={<div className="flex justify-end gap-3"><Button variant="ghost" onClick={() => setLeaveTo(null)}>{t("admin.pickupSettings.unsaved.stay")}</Button><Button variant="danger" onClick={() => { const to = leaveTo; setLeaveTo(null); setDirty(false); if (to) router.push(to); }}>{t("admin.pickupSettings.unsaved.leave")}</Button></div>}
      >
        <p className="text-label font-normal text-ink-soft">{t("admin.pickupSettings.unsaved.leaveText")}</p>
      </Drawer>
    </GuardContext.Provider>
  );
}
