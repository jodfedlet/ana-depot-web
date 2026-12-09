
import { Badge } from "@/components/ui/badge";
import { MoneyText, Price, useUnitLabel } from "@/components/ui/price";
import { ProductImage } from "@/components/ui/product-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import type { Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import { discountPercent } from "@/lib/money";
import { displayPrice, hasVariants } from "@/lib/product";
import { useCatalogIsLive } from "@/lib/pwa/store";
import { QuickAdd } from "./quick-add";

export const CARD_IMAGE_SIZES = "(min-width:1280px) 22vw, (min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw";

/** Every optional field (compare price, rating, badge, availability) may be absent. */
export function ProductCard({ product: sold, priority = false }: { product: Product; priority?: boolean }) {
  const t = useT();
  const currency = useDisplayCurrency();
  // The header currency, looked up by code. Array order is never the displayed price, and nothing is converted.
  const product = inCurrency(sold, currency);
  const other = sold.offers.find((o) => o.currency !== currency);
  const unitLabel = useUnitLabel();
  const priced = product ? displayPrice(product) : null;
  const tierSource = product?.hasWholesale ? product : null;
  const firstTier = tierSource ? [...tierSource.pricing.wholesale.tiers].sort((a, b) => a.minQty - b.minQty)[0] : undefined;
  const pct = product ? discountPercent(product.price, product.compareAtPrice) : 0;
  const soldOut = sold.availability === "out_of_stock";
  const catalogLive = useCatalogIsLive();
  const showAvailability = sold.availability === "low_stock" || sold.availability === "preorder";

  const dot = sold.availability === "low_stock" ? "bg-warning-fg" : sold.availability === "preorder" ? "bg-info-fg" : "bg-success-fg";

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-ink-muted">
      <div className="relative overflow-hidden">
        <ProductImage image={sold.images[0]} sizes={CARD_IMAGE_SIZES} priority={priority} />
        <div className="absolute left-2 top-2 flex flex-col items-start gap-1.5 sm:left-3 sm:top-3">
          {pct > 0 && <Badge tone="accent">{t("product.off", { pct })}</Badge>}
          {sold.isNew && <Badge tone="brand" className="bg-surface/95 text-brand-800 shadow-card">{t("product.new")}</Badge>}
        </div>
        {soldOut && (
          <div className="absolute inset-0 grid place-items-center bg-canvas/60">
            <Badge className="bg-surface text-ink shadow-card">{t("product.soldOut")}</Badge>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col border-t border-line p-3 sm:p-4">
        {sold.brand && <p className="text-caption text-ink-muted">{sold.brand}</p>}
        <h3 className="text-label sm:text-h3 mt-0.5 font-semibold leading-snug">
          {/* Stretched link: the whole card is clickable; the Add button sits above it */}
          <Link href={`/products/${sold.slug}`} className="line-clamp-2 underline-offset-2 after:absolute after:inset-0 after:content-[''] hover:underline">
            {sold.name}
          </Link>
        </h3>
        {product && priced ? (
          <Price price={priced.price} compareAt={priced.from ? undefined : product.compareAtPrice} from={priced.from} unit={product.unit} className="mt-2" />
        ) : (
          <p className="text-label mt-2 font-normal text-ink-soft">
            {t("pricing.noPrice", { currency })}
            {other && <> {t("pricing.onlyIn", { currency: other.currency })} <MoneyText value={other.price} /></>}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {firstTier && product && <span className="text-caption inline-flex items-center rounded-control bg-accent-50 px-2 py-0.5 font-semibold text-accent-700">{t("pricing.wholesaleFrom", { qty: firstTier.minQty, unit: unitLabel(product.unit, firstTier.minQty) })}</span>}
          {!catalogLive && <span className="text-caption font-medium text-ink-soft" data-testid="availability-unchecked">{t("pwa.availabilityUnchecked")}</span>}
          {catalogLive && !soldOut && (
            <span className={`text-caption inline-flex items-center gap-1.5 font-medium ${showAvailability ? "text-warning-fg" : "text-ink-soft"}`}>
              <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />{t(`availability.${sold.availability}`)}
            </span>
          )}
        </div>
        {product && (
          <div className="relative z-10 mt-auto pt-3.5">
            <QuickAdd product={product} withOptions={hasVariants(product)} />
          </div>
        )}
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
