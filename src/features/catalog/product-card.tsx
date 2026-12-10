
import { Badge } from "@/components/ui/badge";
import { MoneyText, Price, useUnitLabel } from "@/components/ui/price";
import { ProductImage } from "@/components/ui/product-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import type { Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { cn } from "@/lib/cn";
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
    <article className="group relative flex h-full flex-col">
      <div className="relative">
        <div className="overflow-hidden rounded-card">
          <ProductImage image={sold.images[0]} sizes={CARD_IMAGE_SIZES} priority={priority} className={cn("transition-transform duration-500 ease-out group-hover:scale-[1.04]", soldOut && "opacity-55")} />
        </div>
        <div className="absolute left-0 top-2 flex flex-col items-start gap-1 sm:top-3">
          {pct > 0 && <Badge tone="accent" className="rounded-l-none">{t("product.off", { pct })}</Badge>}
          {sold.isNew && <Badge className="rounded-l-none bg-surface text-ink">{t("product.new")}</Badge>}
          {soldOut && <Badge className="rounded-l-none bg-ink text-white">{t("product.soldOut")}</Badge>}
        </div>
        {product && !soldOut && (
          <div className="absolute bottom-2 right-2 z-10">
            <QuickAdd product={product} withOptions={hasVariants(product)} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col pt-2.5 sm:pt-3">
        {sold.brand && <p className="text-caption text-ink-muted">{sold.brand}</p>}
        <h3 className="text-label leading-snug sm:text-[0.9375rem]">
          {/* Stretched link: the whole card is clickable; the Add button sits above it */}
          <Link href={`/products/${sold.slug}`} className="line-clamp-2 font-medium underline-offset-4 after:absolute after:inset-0 after:content-[''] group-hover:underline">
            {sold.name}
          </Link>
        </h3>
        {product && priced ? (
          <Price price={priced.price} compareAt={priced.from ? undefined : product.compareAtPrice} from={priced.from} unit={product.unit} className="mt-1.5" />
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
      </div>
    </article>
  );
}

export function ProductGrid({ products, priorityCount = 0 }: { products: Product[]; priorityCount?: number }) {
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
