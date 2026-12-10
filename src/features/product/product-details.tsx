import { useUnitLabel } from "@/components/ui/price";
import { useT } from "@/i18n/provider";
import { cn } from "@/lib/cn";
import type { Product } from "@/lib/catalog-types";

const section = "border-t border-ink pt-4";

/** Description and specifications (built from the category's attributes). Pickup and payment are said once, beside the purchase buttons. */
export function ProductDetails({ product }: { product: Product }) {
  const t = useT();
  const unitLabel = useUnitLabel();
  const rows = [
    { label: t("product.skuLabel"), value: product.sku },
    { label: t("product.unitLabel"), value: unitLabel(product.unit, 1) + (product.unitNote ? ` — ${product.unitNote}` : "") },
    ...product.specifications,
  ].filter((r) => r.value);
  const described = product.description.length > 0;
  return (
    <div className={cn("grid gap-x-12 gap-y-10", described && "md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]")}>
      {described && (
        <section className={section} aria-labelledby="desc-title">
          <h2 id="desc-title" className="text-h3">{t("product.description")}</h2>
          <div className="text-body mt-2 max-w-prose space-y-3 text-ink-soft">{product.description.map((p, i) => <p key={i}>{p}</p>)}</div>
        </section>
      )}
      <section className={cn(section, !described && "max-w-xl")} aria-labelledby="spec-title">
        <h2 id="spec-title" className="text-h3">{t("product.specifications")}</h2>
        <dl className="mt-2 divide-y divide-line">
          {rows.map((s) => (
            <div key={s.label} className="text-label grid grid-cols-[8rem_minmax(0,1fr)] gap-3 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <dt className="font-normal text-ink-soft">{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
