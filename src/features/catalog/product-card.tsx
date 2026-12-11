
import { Badge } from "@/components/ui/badge";
import { MoneyText, Price, useUnitLabel } from "@/components/ui/price";
import { ProductImage } from "@/components/ui/product-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import type { Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { cn } from "@/lib/cn";
import { setDisplayCurrency, useDisplayCurrency } from "@/lib/currency/display-currency";
import { discountPercent, isSupportedCurrency } from "@/lib/money";
import { displayPrice, hasVariants } from "@/lib/product";
import { useCatalogIsLive } from "@/lib/pwa/store";
import { cardAction, QuickAdd } from "./quick-add";

export const CARD_IMAGE_SIZES = "(min-width:1280px) 22vw, (min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw";

/** Every optional field (compare price, rating, badge, availability) may be absent. */
export function ProductCard({ product: sold, priority = false, layout = "tile" }: { product: Product; priority?: boolean; layout?: "tile" | "row" }) {
  const row = layout === "row";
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
    <article className={cn("group relative flex h-full", row ? "gap-4 rounded-card border border-line bg-surface p-3 sm:gap-6 sm:p-4" : "flex-col")}>
      <div className={cn("relative", row && "w-28 shrink-0 self-start sm:w-56")}>
        <div className="overflow-hidden rounded-card">
          <ProductImage image={sold.images[0]} sizes={CARD_IMAGE_SIZES} priority={priority} className={cn("transition-transform duration-500 ease-out group-hover:scale-[1.04]", soldOut && "[&_img]:opacity-55")} />
        </div>
        <div className="absolute left-0 top-2 flex flex-col items-start gap-1 sm:top-3">
          {pct > 0 && <Badge tone="accent" className="rounded-l-none">{t("product.off", { pct })}</Badge>}
          {sold.isNew && <Badge tone="plain" className="rounded-l-none">{t("product.new")}</Badge>}
          {soldOut && <Badge tone="solid" className="rounded-l-none">{t("product.soldOut")}</Badge>}
        </div>
      </div>

      <div className={cn("flex min-w-0 flex-1 flex-col", row ? "sm:py-2" : "pt-2.5 sm:pt-3")}>
        {sold.brand && <p className="text-caption text-ink-muted">{sold.brand}</p>}
        <h3 className={cn("leading-snug", row ? "font-display text-lg sm:text-2xl" : "text-label sm:text-[0.9375rem]")}>
          {/* Stretched link: the whole card is clickable; the Add button sits above it */}
          <Link href={`/products/${sold.slug}`} className="line-clamp-2 font-medium underline-offset-4 after:absolute after:inset-0 after:content-[''] group-hover:underline">
            {sold.name}
          </Link>
        </h3>
        {product && priced ? (
          <Price price={priced.price} compareAt={priced.from ? undefined : product.compareAtPrice} from={priced.from} unit={product.unit} badge={false} className="mt-1.5" />
        ) : (
          <p className="text-label mt-1.5 font-normal text-ink-soft">
            {t("pricing.noPrice", { currency })}
            {other && <> {t("pricing.onlyIn", { currency: other.currency })} <MoneyText value={other.price} /></>}
          </p>
        )}
        {firstTier && product && <p className="text-caption mt-1.5 self-start rounded-[0.1875rem] bg-ochre-100 px-1.5 py-0.5 font-semibold text-ochre-800">{t("pricing.wholesaleFrom", { qty: firstTier.minQty, unit: unitLabel(product.unit, firstTier.minQty) })}</p>}
        {!catalogLive && <p className="text-caption mt-1.5 font-medium text-ink-soft" data-testid="availability-unchecked">{t("pwa.availabilityUnchecked")}</p>}
        {catalogLive && !soldOut && (
          <p className={cn("text-caption mt-1.5 inline-flex items-center gap-1.5", showAvailability ? "font-semibold text-warning-fg" : "text-ink-muted")}>
            <span aria-hidden className={cn("size-1.5 rounded-full", dot)} />{t(`availability.${sold.availability}`)}
          </p>
        )}
        {/* Above the stretched link, and at the foot of the card so that the buttons of a row line up. */}
        {!soldOut && (
          <div className={cn("relative z-10 mt-auto pt-3", row && "sm:max-w-56")}>
            {product ? <QuickAdd product={product} withOptions={hasVariants(product)} />
              : other && isSupportedCurrency(other.currency) ? <button type="button" onClick={() => isSupportedCurrency(other.currency) && setDisplayCurrency(other.currency)} className={cardAction}>{t("product.buyIn", { currency: other.currency })}</button> : null}
          </div>
        )}
      </div>
    </article>
  );
}

export function ProductGrid({ products, priorityCount = 0 }: { products: Product[]; priorityCount?: number }) {
  if (products.length <= 3) {
    return (
      <ul className={cn("grid gap-4", products.length > 1 && "xl:grid-cols-2")}>
        {products.map((p, i) => (
          <li key={p.id} className={cn("flex flex-col", products.length > 1 && "xl:last:odd:col-span-2")}>
            <ProductCard product={p} priority={i < priorityCount} layout="row" />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-10 xl:grid-cols-4">
      {products.map((p, i) => (
        <li key={p.id} className="flex flex-col">
          <ProductCard product={p} priority={i < priorityCount} />
        </li>
      ))}
    </ul>
  );
}
