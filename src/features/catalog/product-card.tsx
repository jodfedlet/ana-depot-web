import { Badge } from "@/components/ui/badge";
import { MoneyText, Price, useUnitLabel } from "@/components/ui/price";
import { hasPhoto, ProductImage } from "@/components/ui/product-image";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import type { Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { cn } from "@/lib/cn";
import { setDisplayCurrency, useDisplayCurrency } from "@/lib/currency/display-currency";
import { discountPercent, isSupportedCurrency } from "@/lib/money";
import { displayPrice, hasVariants } from "@/lib/product";
import { useCatalogIsLive } from "@/lib/pwa/store";
import { QuickAdd, shelfAction } from "./quick-add";

export const CARD_IMAGE_SIZES = "(min-width:1280px) 22vw, (min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw";

/**
 * A product on the shelf. The photograph leads (4:5, the same frame for every card so a row lines up), the purchase action sits ON the photograph — a
 * shopper sees how to buy without reading — and below it the facts in the order a shopper reads them: department, name, price, then only what changes the
 * decision (quantity price, low stock). Every optional field may be absent; the whole card is one stretched link to the product page.
 */
export function ProductCard({ product: sold, priority = false }: { product: Product; priority?: boolean }) {
  const t = useT();
  const currency = useDisplayCurrency();
  // The header currency, looked up by code. Array order is never the displayed price, and nothing is converted.
  const product = inCurrency(sold, currency);
  const other = sold.offers.find((o) => o.currency !== currency);
  const unitLabel = useUnitLabel();
  const priced = product ? displayPrice(product) : null;
  const firstTier = product?.hasWholesale ? [...product.pricing.wholesale.tiers].sort((a, b) => a.minQty - b.minQty)[0] : undefined;
  const pct = product ? discountPercent(product.price, product.compareAtPrice) : 0;
  const soldOut = sold.availability === "out_of_stock";
  const catalogLive = useCatalogIsLive();
  const second = sold.images[1] && hasPhoto(sold.images[1]) && hasPhoto(sold.images[0]) ? sold.images[1] : undefined;
  const flag = sold.availability === "low_stock" || sold.availability === "preorder";

  return (
    <article className="group relative flex h-full flex-col">
      <div className="relative">
        <div className="relative overflow-hidden rounded-card">
          <ProductImage image={sold.images[0]} ratio="portrait" sizes={CARD_IMAGE_SIZES} priority={priority}
            imgClassName={cn("transition-[transform,opacity] duration-700 ease-out group-hover:scale-[1.035]", second && "group-hover:opacity-0", soldOut && "opacity-60 grayscale-[35%]")} />
          {/* a second photograph, shown on hover: another view of the same article, never a different one */}
          {second && <Image src={second.src} alt="" fill sizes={CARD_IMAGE_SIZES} loading="lazy" className="object-cover opacity-0 transition-opacity duration-700 group-hover:opacity-100" />}
        </div>
        <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-col items-start gap-1">
          {pct > 0 && <Badge tone="accent">{t("product.off", { pct })}</Badge>}
          {sold.isNew && !soldOut && <Badge tone="plain">{t("product.new")}</Badge>}
          {soldOut && <Badge tone="solid">{t("product.soldOut")}</Badge>}
        </div>
        {/* Above the stretched link: the purchase action belongs to the photograph. */}
        {!soldOut && (
          <div className="absolute bottom-2.5 right-2.5 z-10">
            {product ? <QuickAdd product={product} withOptions={hasVariants(product)} />
              : other && isSupportedCurrency(other.currency) ? <button type="button" onClick={() => isSupportedCurrency(other.currency) && setDisplayCurrency(other.currency)} className={shelfAction}>{t("product.buyIn", { currency: other.currency })}</button> : null}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col pt-3">
        <p className="text-kicker truncate text-ink-muted">{sold.categoryName}</p>
        <h3 className="mt-1 text-[0.9375rem] leading-snug sm:text-base">
          <Link href={`/products/${sold.slug}`} className="line-clamp-2 font-medium decoration-1 underline-offset-4 after:absolute after:inset-0 after:content-[''] group-hover:underline">
            {sold.name}
          </Link>
        </h3>
        <div className="mt-auto pt-2">
          {product && priced ? (
            <Price price={priced.price} compareAt={priced.from ? undefined : product.compareAtPrice} from={priced.from} unit={product.unit} badge={false} />
          ) : (
            // Sold in the other currency only: that price, stated plainly (never converted), and why it is not in the chosen one
            <div>
              {other && <MoneyText value={other.price} className="text-[1.125rem]" />}
              <p className="text-caption mt-0.5 text-ink-soft">{other ? t("pricing.onlyIn", { currency: other.currency }) : t("pricing.noPrice", { currency })}</p>
            </div>
          )}
          <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1">
            {firstTier && product && <span className="text-caption font-semibold text-ochre-800">{t("pricing.wholesaleFrom", { qty: firstTier.minQty, unit: unitLabel(product.unit, firstTier.minQty) })}</span>}
            {!catalogLive && <span className="text-caption font-medium text-ink-soft" data-testid="availability-unchecked">{t("pwa.availabilityUnchecked")}</span>}
            {catalogLive && flag && (
              <span className="text-caption inline-flex items-center gap-1.5 font-semibold text-warning-fg">
                <span aria-hidden className={cn("size-1.5 rounded-full", sold.availability === "low_stock" ? "bg-warning-fg" : "bg-info-fg")} />{t(`availability.${sold.availability}`)}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * The shelf: a real product grid whose column count follows the width (2 → 3 → 4), whatever the number of products — a short shelf stays a shelf, never a
 * list of wide rows. `variant="rail"` scrolls sideways on phones (home page shelves) and becomes the same grid from `sm` up.
 */
/**
 * The shelf. Its columns follow the number of products as well as the width, so two products are two generous cards rather than two small ones at the start
 * of an empty row: 1–2 products → two columns capped in width; 3 → three; more → up to four on a full-width page (`wide`) or three beside the filters
 * (`aside`); `capped={false}` lets one or two cards fill a column already sized by the page. `rail` scrolls sideways on phones when there are enough products for a rail; with fewer it is the same grid.
 */
export function ProductGrid({ products, priorityCount = 0, variant = "grid", density = "wide", capped = true, className }: { products: Product[]; priorityCount?: number; variant?: "grid" | "rail"; density?: "wide" | "aside"; capped?: boolean; className?: string }) {
  const n = products.length;
  const rail = variant === "rail" && n >= 4;
  const columns =
    n <= 2 ? cn("grid-cols-2", capped && "max-w-3xl")
    : n === 3 ? "grid-cols-2 sm:grid-cols-3"
    : density === "aside" ? "grid-cols-2 md:grid-cols-3"
    : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4";
  return (
    <ul className={cn(
      rail
        ? "no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:snap-none sm:grid-cols-3 sm:gap-x-6 sm:gap-y-12 sm:overflow-visible sm:px-0 lg:grid-cols-4"
        : cn("grid gap-x-3 gap-y-9 sm:gap-x-6 sm:gap-y-12", columns),
      className,
    )}>
      {products.map((p, i) => (
        <li key={p.id} className={cn("flex flex-col", rail && "w-[44vw] max-w-56 shrink-0 snap-start sm:w-auto sm:max-w-none")}>
          <ProductCard product={p} priority={i < priorityCount} />
        </li>
      ))}
    </ul>
  );
}
