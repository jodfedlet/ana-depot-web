"use client";

import { Badge } from "@/components/ui/badge";
import { MoneyText, Price, useUnitLabel } from "@/components/ui/price";
import { ProductImage } from "@/components/ui/product-image";
import { Link } from "@/i18n/link";
import { useT } from "@/i18n/provider";
import type { Product } from "@/lib/catalog-types";
import { withPreferredCurrency } from "@/lib/catalog/offers";
import { usePreferredCurrency } from "@/lib/auth/use-app-context";
import { discountPercent } from "@/lib/money";
import { displayPrice, hasVariants } from "@/lib/product";
import { QuickAdd } from "./quick-add";

export const CARD_IMAGE_SIZES = "(min-width:1280px) 22vw, (min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw";

/** Every optional field (compare price, rating, badge, availability) may be absent. */
export function ProductCard({ product: sold, priority = false }: { product: Product; priority?: boolean }) {
  const t = useT();
  // The signed-in person's preferred currency (stored by the API) puts that price first; guests and people without a preference see the product as before.
  const product = withPreferredCurrency(sold, usePreferredCurrency());
  const unitLabel = useUnitLabel();
  const { price, from } = displayPrice(product);
  // The wholesale hint comes from the first currency that has tiers (each currency has its own tiers).
  const tiered = product.offers.find((o) => o.hasWholesale);
  const firstTier = tiered ? [...tiered.pricing.wholesale.tiers].sort((a, b) => a.minQty - b.minQty)[0] : undefined;
  const pct = discountPercent(product.price, product.compareAtPrice);
  const soldOut = product.availability === "out_of_stock";
  const showAvailability = product.availability === "low_stock" || product.availability === "preorder";

  const dot = product.availability === "low_stock" ? "bg-warning-fg" : product.availability === "preorder" ? "bg-info-fg" : "bg-success-fg";

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-ink-muted">
      <div className="relative overflow-hidden">
        <ProductImage image={product.images[0]} sizes={CARD_IMAGE_SIZES} priority={priority} />
        <div className="absolute left-2 top-2 flex flex-col items-start gap-1.5 sm:left-3 sm:top-3">
          {pct > 0 && <Badge tone="accent">{t("product.off", { pct })}</Badge>}
          {product.isNew && <Badge tone="brand" className="bg-surface/95 text-brand-800 shadow-card">{t("product.new")}</Badge>}
        </div>
        {soldOut && (
          <div className="absolute inset-0 grid place-items-center bg-canvas/60">
            <Badge className="bg-surface text-ink shadow-card">{t("product.soldOut")}</Badge>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col border-t border-line p-3 sm:p-4">
        {product.brand && <p className="text-caption text-ink-muted">{product.brand}</p>}
        <h3 className="text-label sm:text-h3 mt-0.5 font-semibold leading-snug">
          {/* Stretched link: the whole card is clickable; the Add button sits above it */}
          <Link href={`/products/${product.slug}`} className="line-clamp-2 underline-offset-2 after:absolute after:inset-0 after:content-[''] hover:underline">
            {product.name}
          </Link>
        </h3>
        <Price price={price} compareAt={from ? undefined : product.compareAtPrice} from={from} unit={product.unit} className="mt-2" />
        {product.offers.slice(1).map((o) => <p key={o.currency} className="text-caption mt-0.5 text-ink-soft">{t("pricing.alsoIn")} <MoneyText value={o.price} /></p>)}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {firstTier && <span className="text-caption inline-flex items-center rounded-control bg-accent-50 px-2 py-0.5 font-semibold text-accent-700">{t("pricing.wholesaleFrom", { qty: firstTier.minQty, unit: unitLabel(product.unit, firstTier.minQty) })}{product.offers.length > 1 && tiered ? ` (${tiered.currency})` : ""}</span>}
          {!soldOut && (
            <span className={`text-caption inline-flex items-center gap-1.5 font-medium ${showAvailability ? "text-warning-fg" : "text-ink-soft"}`}>
              <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />{t(`availability.${product.availability}`)}
            </span>
          )}
        </div>
        <div className="relative z-10 mt-auto pt-3.5">
          <QuickAdd product={product} withOptions={hasVariants(product) || product.offers.length > 1} />
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products, priorityCount = 0 }: { products: Product[]; priorityCount?: number }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 xl:grid-cols-4">
      {products.map((p, i) => (
        <li key={p.id} className="flex">
          <div className="flex w-full flex-col">
            <ProductCard product={p} priority={i < priorityCount} />
          </div>
        </li>
      ))}
    </ul>
  );
}
