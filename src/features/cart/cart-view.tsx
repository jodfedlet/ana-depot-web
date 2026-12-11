
import { ArrowLeft, Banknote, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import { ProductImage } from "@/components/ui/product-image";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { MoneyRows, MoneyText, Price, useUnitLabel } from "@/components/ui/price";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { Link } from "@/components/navigation/link";
import { useLocale, useT } from "@/i18n/provider";
import { lineTotal, sharedRoom } from "@/lib/cart";
import { unitPriceFor } from "@/lib/catalog/pricing";
import { useCartCheck } from "@/lib/api/cart-check";
import { formatMoney } from "@/lib/money";
import { useCart } from "@/lib/stores/cart-store";
import { useOnline } from "@/lib/pwa/store";
import { PaymentNotice } from "@/features/reservations/payment-notice";
import { OrderingClosedNotice, useOrdering } from "@/features/reservations/ordering";

export function CartView() {
  const t = useT();
  const locale = useLocale();
  const unitLabel = useUnitLabel();
  const cart = useCart();
  const toast = useToast();
  const check = useCartCheck(cart.lines);
  const online = useOnline();
  const ordering = useOrdering();
  const issues = check.issues;

  if (!cart.ready) return <CartSkeleton />;

  if (cart.lines.length === 0) {
    return (
      <EmptyState icon={<ShoppingBag aria-hidden />} title={t("cart.empty")} description={t("cart.emptyText")}>
        <ButtonLink href="/products">{t("cart.continueBrowsing")}</ButtonLink>
      </EmptyState>
    );
  }

  const blocked = Object.keys(issues).length > 0 || cart.mixedCurrency || ordering.closed;
  const currencies = [...new Set(cart.lines.map((line) => line.unitPrice.currency))];
  const changed = Object.values(issues).some((i) => i.kind === "changed");
  const shortage = Object.values(issues).some((i) => i.kind === "unavailable" || i.kind === "insufficient");

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-12">
      <div>
        {cart.mixedCurrency && (
          <Alert tone="warning" title={t("cart.mixedTitle")} className="mb-4">
            {t("cart.mixedText")}
            <div className="mt-3 flex flex-wrap gap-2">
              {currencies.map((code) => (
                <Button key={code} size="sm" variant="outline" onClick={() => cart.replace(cart.lines.filter((line) => line.unitPrice.currency === code))}>{t("cart.keepCurrency", { currency: code })}</Button>
              ))}
            </div>
          </Alert>
        )}
        {check.loading && !check.checked && <p role="status" className="text-caption mb-4 text-ink-soft">{t("cart.checking")}</p>}
        {!online && <Alert tone="warning" live="polite" className="mb-4">{t("pwa.cartOffline")}</Alert>}
        {online && check.error != null && <Alert tone="info" live="polite" className="mb-4">{t("cart.checkFailed")}</Alert>}
        {shortage && <Alert tone="warning" live="polite" title={t("cart.issuesTitle")} className="mb-4">{t("cart.issuesText")}</Alert>}
        {changed && (
          <Alert tone="warning" live="polite" title={t("cart.changedTitle")} className="mb-4">
            {t("cart.changedText")}
            <Button size="sm" variant="outline" className="mt-3" onClick={() => cart.replace(check.refreshed)}>{t("cart.updatePrices")}</Button>
          </Alert>
        )}
        <ul className="divide-y divide-line border-b border-line" aria-label={t("cart.items")}>
          {cart.lines.map((line) => {
            const issue = issues[line.key];
            const next = unitPriceFor(line.pricing, line.quantity).next;
            const room = sharedRoom(cart.lines, { ...line, maxQuantity: issue?.kind === "insufficient" ? issue.available : line.maxQuantity });
            const max = room === undefined ? undefined : Math.max(line.pricing.minQty, room);
            return (
              <li key={line.key} className="grid grid-cols-[5.5rem_1fr] gap-x-4 gap-y-3 py-5 first:pt-0 sm:grid-cols-[8rem_1fr_auto] sm:gap-x-6">
                <Link href={`/products/${line.slug}`} className="block self-start overflow-hidden rounded-card">
                  <ProductImage image={line.image} sizes="128px" />
                </Link>
                <div className="min-w-0">
                  <h2 className="text-h3"><Link href={`/products/${line.slug}`} className="hover:underline underline-offset-2">{line.name}</Link></h2>
                  {line.variantLabel && <p className="text-caption mt-0.5 text-ink-soft">{line.variantLabel}</p>}
                  <Price price={line.unitPrice} compareAt={line.priceKind !== "retail" && line.pricing.retail > line.unitPrice.amount ? { amount: line.pricing.retail, currency: line.unitPrice.currency } : undefined} unit={line.unit} size="sm" className="mt-1.5" />
                  {line.priceKind === "wholesale" && <Badge tone="wholesale" className="mt-2">{t("pricing.wholesaleApplied")}</Badge>}
                  {next && next.saving > 0 && (
                    <p className="text-caption mt-2 font-medium text-ochre-800">{t("pricing.addMore", { more: next.moreNeeded, unit: unitLabel(line.unit, next.moreNeeded), price: formatMoney({ amount: next.unitPrice, currency: line.pricing.currency }, locale) })}</p>
                  )}
                  {line.pricing.minQty > 1 && <p className="text-caption mt-1 text-ink-muted">{t("pricing.minOrder", { qty: line.pricing.minQty, unit: unitLabel(line.unit, line.pricing.minQty) })}</p>}
                  {issue?.kind === "unavailable" && <p role="alert" className="text-caption mt-2 font-medium text-danger-fg">{t("cart.lineUnavailable")}</p>}
                  {issue?.kind === "changed" && <p role="alert" className="text-caption mt-2 font-medium text-warning-fg">{t("cart.lineChanged", { before: formatMoney(issue.before, locale), after: formatMoney(issue.after, locale) })}</p>}
                  {issue?.kind === "insufficient" && <p role="alert" className="text-caption mt-2 font-medium text-danger-fg">{t("cart.lineInsufficient", { count: issue.available, unit: unitLabel(line.unit, issue.available) })}</p>}
                </div>
                <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end sm:justify-between">
                  <QuantityStepper size="sm" label={t("cart.qtyOf", { name: line.name })} value={line.quantity} min={line.pricing.minQty} max={max} onChange={(q) => cart.setQuantity(line.key, q)} />
                  <div className="flex items-center gap-4 sm:flex-col sm:items-end sm:gap-1">
                    <p className="text-price text-[1.125rem]"><span className="sr-only">{t("cart.lineTotal")}</span><MoneyText value={lineTotal(line)} /></p>
                    <button type="button" onClick={() => { cart.remove(line.key); toast.show({ tone: "info", message: t("cart.removedToast", { name: line.name }) }); }} className="text-caption inline-flex min-h-9 items-center gap-1.5 font-medium text-ink-soft hover:text-danger-fg" aria-label={t("cart.removeNamed", { name: line.name })}>
                      <Trash2 aria-hidden className="size-4" /> {t("cart.remove")}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <ButtonLink href="/products" variant="ghost" className="mt-4 -ml-2"><ArrowLeft aria-hidden className="size-4" />{t("cart.continueBrowsing")}</ButtonLink>
      </div>

      {/* The slip: the products per currency, never summed across them. Delivery fees are added at checkout. */}
      <aside aria-labelledby="summary-title" className="ticket h-fit lg:sticky lg:top-32">
        <div className="p-5 sm:p-6">
          <h2 id="summary-title" className="text-h2 mb-5">{t("cart.summary")}</h2>
          {cart.subtotals.length > 0 && <MoneyRows label={t("cart.subtotal")} totals={cart.subtotals} className="text-label gap-3 font-normal text-ink-soft" valueClassName="text-figure text-2xl text-ink" />}
          <p className="text-caption mt-4 text-ink-muted">{t("cart.note")}</p>
          <OrderingClosedNotice className="mt-4" />
          {blocked || !online ? <Button size="lg" full className="mt-5" disabled>{t("cart.reserve")}</Button> : <ButtonLink href="/reserve" size="lg" full className="mt-5">{t("cart.reserve")}</ButtonLink>}
          {!online && <p className="text-caption mt-2 text-center font-medium text-warning-fg">{t("pwa.reserveOffline")}</p>}
        </div>
        <div aria-hidden className="ticket-tear" />
        <ul className="text-caption space-y-3 p-5 text-ink-soft sm:p-6">
          <li className="flex gap-2.5"><Banknote aria-hidden className="mt-px size-4 shrink-0 text-brand-700" /><PaymentNotice /></li>
          <li className="flex gap-2.5"><ShieldCheck aria-hidden className="mt-px size-4 shrink-0 text-brand-700" />{t("cart.guest")}</li>
        </ul>
      </aside>
    </div>
  );
}

function CartSkeleton() {
  const t = useT();
  return (
    <div role="status" aria-label={t("cart.loading")} className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-5">{[0, 1].map((i) => <div key={i} className="flex gap-4"><Skeleton className="size-24" /><div className="flex-1 space-y-3"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-4 w-1/4" /></div></div>)}</div>
      <Skeleton className="h-56" />
      <span className="sr-only">{t("cart.loading")}</span>
    </div>
  );
}
