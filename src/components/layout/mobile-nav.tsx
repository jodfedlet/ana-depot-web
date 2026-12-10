
import { ChevronRight, LayoutDashboard, Menu, PackageSearch, ShoppingBag, User } from "lucide-react";
import { useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { CurrencySelector } from "@/components/layout/currency-selector";
import { LanguageSelector } from "@/i18n/language-selector";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useAdminEntry } from "@/lib/auth/use-admin-entry";
import { useSession } from "@/lib/auth/use-session";
import { useNavItems } from "./use-nav-items";

const heading = "text-eyebrow border-b border-ink px-1 pb-2 text-ink-muted";
const row = "flex min-h-12 items-center justify-between gap-3 border-b border-line px-1 text-[1.0625rem] font-medium text-ink transition-colors hover:bg-sand-50 active:bg-sand-100";
const department = "flex min-h-13 items-center justify-between gap-3 border-b border-line px-1 font-display text-xl font-semibold tracking-tight text-ink hover:bg-sand-50";

/** Phone/tablet menu: shop shortcuts, categories, reservation & account links and the language switch, in one left drawer. */
export function MobileNav() {
  const t = useT();
  const nav = useNavItems();
  const adminEntry = useAdminEntry();
  const { status } = useSession();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const shortcuts = nav.slice(0, 3);
  const categories = nav.slice(3);
  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-label={t("nav.openMenu")} aria-haspopup="dialog" className="-ml-2 grid size-11 place-items-center rounded-control text-ink hover:bg-sand-100">
        <Menu aria-hidden className="size-6" />
      </button>
      <Drawer open={open} onClose={close} title={t("nav.menu")} side="left">
        <nav aria-label={t("nav.mobile")} className="space-y-7">
          {status === "signed_out" && (
            <div className="grid grid-cols-2 gap-2">
              <Link href="/auth/login" onClick={close} className={buttonClasses({ size: "md" })}>{t("nav.signIn")}</Link>
              <Link href="/auth/sign-up" onClick={close} className={buttonClasses({ variant: "outline", size: "md" })}>{t("nav.createAccount")}</Link>
            </div>
          )}
          {categories.length > 0 && (
            <div>
              <p className={heading}>{t("nav.categories")}</p>
              <ul>
                {categories.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} onClick={close} className={department}>
                      {item.label}
                      <ChevronRight aria-hidden className="size-4 text-ink-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <p className={heading}>{t("nav.browse")}</p>
            <ul>
              {shortcuts.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={close} className={row}>
                    <span className="inline-flex items-center gap-2">
                      {item.href.includes("wholesale") && <span aria-hidden className="size-2 bg-ochre-300" />}
                      {item.label}
                    </span>
                    <ChevronRight aria-hidden className="size-4 text-ink-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className={heading}>{t("nav.mySpace")}</p>
            <ul>
              <li><Link href="/reservations" onClick={close} className={row}><span className="inline-flex items-center gap-3"><PackageSearch aria-hidden className="size-5 text-brand-700" /> {t("nav.trackReservation")}</span></Link></li>
              <li><Link href="/cart" onClick={close} className={row}><span className="inline-flex items-center gap-3"><ShoppingBag aria-hidden className="size-5 text-brand-700" /> {t("footer.cart")}</span></Link></li>
              <li><Link href="/account" onClick={close} className={row}><span className="inline-flex items-center gap-3"><User aria-hidden className="size-5 text-brand-700" /> {t("nav.account")}</span></Link></li>
              {adminEntry && <li><Link href="/admin" onClick={close} className={row}><span className="inline-flex items-center gap-3"><LayoutDashboard aria-hidden className="size-5 text-brand-700" /> {t("nav.administration")}</span></Link></li>}
            </ul>
          </div>
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="text-label text-ink-soft">{t("currencySwitch.label")}</span>
            <CurrencySelector />
          </div>
          <div className="!mt-3 flex items-center justify-between gap-3 px-1">
            <span className="text-label text-ink-soft">{t("common.language")}</span>
            <LanguageSelector />
          </div>
        </nav>
      </Drawer>
    </div>
  );
}
