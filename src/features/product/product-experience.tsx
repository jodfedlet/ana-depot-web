
import { ShieldCheck, ShoppingBag } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import type { Product } from "@/lib/catalog-types";
import { availabilityTone, findVariant, hasVariants } from "@/lib/product";
import { useCart } from "@/lib/stores/cart-store";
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
  const reserveNow = () => { if (add()) router.push("/reserve"); };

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
              {otherOffers.map((o) => <p key={o.currency} className="text-label text-ink-soft">{t("pricing.onlyIn", { currency: o.currency })} <MoneyText value={o.price} /></p>)}
            </div>
          )}
          {allOffers.unitNote && <p className="text-caption mt-1 text-ink-soft">{allOffers.unitNote}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2" aria-live="polite">
            {catalogLive
              ? <Badge tone={availabilityTone[availability]}>{t(`availability.${availability}`)}</Badge>
              : <span data-testid="availability-unchecked"><Badge tone="neutral">{t("pwa.availabilityUnchecked")}</Badge></span>}
            {product && up.kind === "wholesale" && <Badge className="bg-ochre-100 text-ochre-800">{t("pricing.wholesaleApplied")}</Badge>}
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
              <Button size="lg" full variant="outline" disabled={!canBuy} onClick={reserveNow}>{t("product.reserveNow")}</Button>
            </div>
          </div>
        )}

        <ul className="text-label mt-5 grid gap-2.5 rounded-card bg-sand-50 p-4 font-normal text-ink-soft">
          <li className="flex gap-2.5"><PaymentNotice /></li>
          <li className="flex gap-2.5"><ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-700" />{t("product.needsApproval")}</li>
        </ul>
      </div>

      <div className="mt-8 md:col-span-2 lg:mt-14">{children}</div>

      {/* Mobile sticky purchase bar */}
      <div
        aria-hidden={!stickyVisible}
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-ink bg-surface px-4 py-3 shadow-float transition-transform lg:hidden ${stickyVisible ? "translate-y-0" : "translate-y-full"}`}
        inert={!stickyVisible}
      >
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-label truncate">{allOffers.name}</p>
            {product && total && <p className="text-caption text-ink-soft">{quantity} × <MoneyText value={{ amount: up.unitPrice, currency: product.price.currency }} /> = <MoneyText value={total} /></p>}
          </div>
          <Button disabled={!canBuy} onClick={addAndNotify}>{addLabel}</Button>
        </div>
      </div>
    </div>
  );
}
