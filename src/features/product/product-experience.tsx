
import { ArrowRight, Banknote, Check, MapPin, ShoppingBag, Truck, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Link } from "@/components/navigation/link";
import { MoneyText, Price, useUnitLabel } from "@/components/ui/price";
import { PriceTiersTable } from "@/components/ui/price-tiers";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { useToast } from "@/components/ui/toast";
import { useAppRouter } from "@/components/navigation/use-app-router";
import { formatMoney } from "@/lib/money";
import { useLocale, useT } from "@/i18n/provider";
import { buildCartLine } from "@/lib/cart";
import { snapshotFor, unitPriceFor } from "@/lib/catalog/pricing";
import { inCurrency } from "@/lib/catalog/offers";
import { setDisplayCurrency, useDisplayCurrency } from "@/lib/currency/display-currency";
import { isSupportedCurrency } from "@/lib/money";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { OrderingClosedNotice, useOrdering } from "@/features/reservations/ordering";
import type { Product } from "@/lib/catalog-types";
import { availabilityTone, findVariant, hasVariants } from "@/lib/product";
import { useCart } from "@/lib/stores/cart-store";
import { cn } from "@/lib/cn";
import { useDeliveryInfo } from "@/lib/api/delivery-hooks";
import { OptionPicker } from "./option-picker";
import { ProductGallery } from "./product-gallery";
import { PaymentNotice } from "@/features/reservations/payment-notice";
import { useCatalogIsLive } from "@/lib/pwa/store";

function initialSelection(product: Product): Record<string, string> {
  if (!hasVariants(product)) return {};
  const first = product.variants.find((v) => v.availability !== "out_of_stock") ?? product.variants[0];
  return { ...first.optionValues };
}

/**
 * Gallery + purchase panel. The unit price follows the chosen quantity (retail → wholesale tiers) and the total
 * updates live. Static sections (description, specs, pickup) arrive as `children`.
 */
export function ProductExperience({ product: allOffers, children }: { product: Product; children: ReactNode }) {
  const t = useT();
  const unitLabel = useUnitLabel();
  const router = useAppRouter();
  const locale = useLocale();
  const cart = useCart();
  const toast = useToast();
  const currency = useDisplayCurrency();
  const ordering = useOrdering();
  const { view: pickup } = usePickupView();
  const delivers = useDeliveryInfo().info?.enabled === true;
  const place = pickup?.status === "available" && pickup.location.addressLine ? pickup.location : null;
  const product = useMemo(() => inCurrency(allOffers, currency), [allOffers, currency]);
  const otherOffers = allOffers.offers.filter((o) => o.currency !== currency);
  const [selection, setSelection] = useState(() => initialSelection(allOffers));
  const [quantityRaw, setQuantity] = useState(allOffers.minOrderQty);
  const [imageIndex, setImageIndex] = useState(() => findVariant(allOffers, initialSelection(allOffers))?.imageIndex ?? 0);
  const [stickyVisible, setStickyVisible] = useState(false);
  const addRef = useRef<HTMLDivElement>(null);

  const sellable = product ?? allOffers;
  const variant = hasVariants(sellable) ? findVariant(sellable, selection) : undefined;
  const snap = useMemo(() => snapshotFor(sellable.pricing, variant?.price?.amount), [sellable.pricing, variant]);
  const availability = variant?.availability ?? allOffers.availability;
  const catalogLive = useCatalogIsLive(); // offline / saved copy: the stock level shown would not be current, so it is not shown as such
  const canBuy = !!product && availability !== "out_of_stock" && (!hasVariants(sellable) || !!variant);
  const quantity = Math.max(product?.minOrderQty ?? 1, quantityRaw);
  const up = unitPriceFor(snap, quantity);
  const total = product ? { amount: up.unitPrice * quantity, currency: product.price.currency } : null;

  useEffect(() => {
    const el = addRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setStickyVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const select = (name: string, value: string) => {
    const next = { ...selection, [name]: value };
    setSelection(next);
    const match = findVariant(sellable, next);
    if (match?.imageIndex !== undefined) setImageIndex(match.imageIndex);
    setQuantity(Math.max(1, product?.minOrderQty ?? 1));
  };

  const add = () => {
    if (!canBuy) return false;
    if (!product) return false;
    cart.add(buildCartLine(product, variant, quantity));
    return true;
  };
  const addAndNotify = () => {
    if (add()) toast.show({ tone: "success", message: t("product.addedQty", { qty: quantity, unit: unitLabel(allOffers.unit, quantity), name: allOffers.name }), action: { label: t("product.viewCart"), href: "/cart" } });
  };
  // Buy now: the chosen variant and quantity join the cart, then the customer goes straight to checkout, which re-reads price and stock like any other order.
  const buyNow = () => {
    if (!add()) return;
    router.push("/reserve");
  };
  /** What the cart already holds of this exact article (this variant, any currency): said here so nobody adds it twice by doubt. */
  const inCart = cart.lines.filter((l) => l.productId === allOffers.id && l.variantId === variant?.id).reduce((n, l) => n + l.quantity, 0);

  const addLabel = availability === "out_of_stock" ? t("product.outOfStock") : t("product.addToCart");
  const showCompare = product && (up.kind === "sale" ? snap.retail : up.kind === "wholesale" && snap.retail > up.unitPrice ? snap.retail : undefined);

  return (
    <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-x-12 xl:gap-x-16">
      <ProductGallery images={allOffers.images} index={imageIndex} onIndexChange={setImageIndex} />

      <div className="min-w-0">
        {allOffers.brand && <p className="text-label font-semibold text-ink-soft">{allOffers.brand}</p>}
        <h1 className="text-h1 mt-1 text-balance break-words">{allOffers.name}</h1>
        {(variant?.sku || allOffers.sku) && <p className="text-caption mt-2 text-ink-muted">{t("product.sku", { sku: variant?.sku || allOffers.sku })}</p>}

        <div className="mt-4 border-t border-ink pt-4 sm:mt-6 sm:pt-5">
          {product && total ? (
            <Price price={{ amount: up.unitPrice, currency: product.price.currency }} compareAt={showCompare ? { amount: showCompare, currency: product.price.currency } : undefined} unit={product.unit} size="lg" />
          ) : (
            <div className="space-y-1">
              <p className="text-body text-ink">{t("pricing.noPrice", { currency })}</p>
              {otherOffers.map((o) => (
                <div key={o.currency} className="pt-2">
                  <p className="text-label text-ink-soft">{t("pricing.onlyIn", { currency: o.currency })} <MoneyText value={o.price} /></p>
                  {isSupportedCurrency(o.currency) && (
                    <Button size="lg" full className="mt-3" onClick={() => isSupportedCurrency(o.currency) && setDisplayCurrency(o.currency)}>{t("product.buyIn", { currency: o.currency })}<ArrowRight aria-hidden className="size-4" /></Button>
                  )}
                </div>
              ))}
            </div>
          )}
          {allOffers.unitNote && <p className="text-caption mt-1 text-ink-soft">{allOffers.unitNote}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2" aria-live="polite">
            {catalogLive
              ? <Badge tone={availabilityTone[availability]}>{t(`availability.${availability}`)}</Badge>
              : <span data-testid="availability-unchecked"><Badge tone="neutral">{t("pwa.availabilityUnchecked")}</Badge></span>}
            {product && up.kind === "wholesale" && <Badge tone="wholesale">{t("pricing.wholesaleApplied")}</Badge>}
          </div>
          {availability === "preorder" && <p className="text-caption mt-2 text-ink-soft">{t("product.preorderNote")}</p>}
        </div>

        {product && hasVariants(product) && <div className="mt-5 border-t border-line pt-5"><OptionPicker product={product} selection={selection} onSelect={select} /></div>}

        {product && snap.tiers.length > 0 && (
          <div className="mt-5 border-t border-line pt-5">
            <PriceTiersTable snapshot={snap} unit={product.unit} quantity={quantity} />
          </div>
        )}
        {product && snap.minQty > 1 && <p className="text-label mt-3 text-ink">{t("pricing.minOrder", { qty: snap.minQty, unit: unitLabel(product.unit, snap.minQty) })}</p>}

        {product && total && (
          <div ref={addRef} className="mt-5 space-y-3 border-t border-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <QuantityStepper value={quantity} onChange={setQuantity} min={snap.minQty} />
              <p className="text-label text-right font-normal text-ink-soft" aria-live="polite">
                {t("pricing.total")} : <span className="text-h3 ml-1 text-ink"><MoneyText value={total} /></span>
              </p>
            </div>
            {up.next && up.next.saving > 0 && (
              <p role="status" className="text-label border-l-3 border-ochre-800 bg-ochre-50 px-3 py-2 font-medium text-ochre-800">
                {t("pricing.addMore", { more: up.next.moreNeeded, unit: unitLabel(product.unit, up.next.moreNeeded), price: formatMoney({ amount: up.next.unitPrice, currency: product.price.currency }, locale) })}
              </p>
            )}
            <div className="grid gap-2">
              <Button size="lg" full disabled={!canBuy} onClick={addAndNotify}>
                <ShoppingBag aria-hidden className="size-5" />
                {addLabel}
              </Button>
              <Button size="lg" full variant="ink" disabled={!canBuy || ordering.closed} onClick={buyNow}>{t("product.buyNow")}</Button>
            </div>
            {availability === "out_of_stock" && allOffers.categorySlug && (
              <p className="text-label">
                <Link href={`/products?category=${allOffers.categorySlug}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-700 underline underline-offset-4">{t("product.seeCategory")}<ArrowRight aria-hidden className="size-4" /></Link>
              </p>
            )}
            {inCart > 0 && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card bg-success-bg px-4 py-3">
                <p className="text-label inline-flex items-center gap-2 font-semibold text-success-fg"><Check aria-hidden className="size-4" />{t("product.inCart", { qty: `${inCart} ${unitLabel(allOffers.unit, inCart)}` })}</p>
                <ButtonLink href="/cart" variant="ghost">{t("product.viewCart")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
              </div>
            )}
          </div>
        )}

        <OrderingClosedNotice className="mt-5" />

        <ul className="text-label mt-5 grid gap-2.5 rounded-card bg-sand-50 p-4 font-normal text-ink-soft" data-testid="purchase-info">
          {delivers && <li className="flex gap-2.5"><Truck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-700" /><span>{t("product.deliveryInfo")} <Link href="/info/delivery" className="font-semibold text-brand-700 underline underline-offset-2">{t("product.deliveryZones")}</Link></span></li>}
          {place && <li className="flex gap-2.5"><MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-700" /><span><span className="font-semibold text-ink">{t("product.pickupAt", { store: place.storeName })}</span> — {place.addressLine}, {place.city}</span></li>}
          <li className="flex gap-2.5"><Banknote aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-700" /><PaymentNotice /></li>
          <li className="flex gap-2.5"><UserRound aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-700" /><span>{t("cart.guest")} <Link href="/info/how-it-works" className="font-semibold text-brand-700 underline underline-offset-2">{t("announcement.link")}</Link></span></li>
        </ul>
      </div>

      <div className="mt-8 md:col-span-2 lg:mt-14">{children}</div>

      {/* Mobile sticky purchase bar */}
      <div
        aria-hidden={!stickyVisible}
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-ink bg-surface px-4 py-3 shadow-float transition-transform lg:hidden ${stickyVisible ? "translate-y-0" : "translate-y-full"}`}
        inert={!stickyVisible}
      >
        <div className="mx-auto max-w-xl">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-label min-w-0 truncate">{allOffers.name}</p>
            {product && total && <p className="text-caption shrink-0 text-ink-soft">{quantity} × <MoneyText value={{ amount: up.unitPrice, currency: product.price.currency }} /> = <MoneyText value={total} /></p>}
          </div>
          <div className={cn("mt-2 grid gap-2", availability !== "out_of_stock" && product && "grid-cols-2")}>
            <Button full disabled={!canBuy} onClick={addAndNotify}>{addLabel}</Button>
            {availability !== "out_of_stock" && product && <Button full variant="ink" disabled={!canBuy || ordering.closed} onClick={buyNow}>{t("product.buyNow")}</Button>}
          </div>
        </div>
      </div>
    </div>
  );
}
