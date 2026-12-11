import { ArrowUpRight } from "lucide-react";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useCatalogPage } from "@/lib/api/catalog-hooks";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import type { Category } from "@/lib/catalog-types";
import { cn } from "@/lib/cn";

export const hasOwnPicture = (category: Category) => category.image.src !== PLACEHOLDER_IMAGE;

/** A department with no photograph at all is a painted sign: its name is the picture. */
const SIGNS = ["bg-brand-700 text-white", "bg-ochre-100 text-ink", "bg-accent-600 text-white", "bg-sand-200 text-ink"];

/** Where each tile sits in the mosaic (large screens, four columns). The first leads; the row is always full up to five categories. */
function span(index: number, count: number): string {
  if (count === 1) return "col-span-2 lg:col-span-4";
  if (count === 2) return "col-span-2 lg:col-span-2";
  if (index === 0) return "col-span-2 row-span-2";
  if (count === 3) return "lg:col-span-2";
  if (count === 4 && index === 1) return "col-span-2";
  return "";
}

/** The departments as a mosaic of photographs. */
export function CategoryGrid({ categories }: { categories: Category[] }) {
  return (
    <ul className="grid auto-rows-[10rem] grid-cols-2 gap-2 sm:auto-rows-[13rem] sm:gap-3 lg:auto-rows-[15rem] lg:grid-cols-4">
      {categories.map((c, i) => <Tile key={c.slug} category={c} index={i} className={span(i, categories.length)} />)}
    </ul>
  );
}

/** The category's own photograph; without one, the newest photograph among its products (so the picture is always something it really holds). */
function Tile({ category, index, className }: { category: Category; index: number; className: string }) {
  const t = useT();
  const own = hasOwnPicture(category);
  const page = useCatalogPage({ category: category.slug, sort: "newest", pageSize: 4 });
  const src = own ? category.image.src : page.result?.products.map((p) => p.images[0].src).find((s) => s !== PLACEHOLDER_IMAGE);
  return (
    <li className={cn("min-w-0", className)}>
      <Link href={`/products?category=${category.slug}`} className={cn("group relative flex size-full flex-col justify-end overflow-hidden rounded-card p-4 sm:p-6", src ? "bg-sand-100 text-white" : SIGNS[index % SIGNS.length])}>
        {src && (
          <>
            <Image src={src} alt="" fill sizes="(min-width:1024px) 50vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
            {/* keeps the name legible over any photograph */}
            <span aria-hidden className="absolute inset-0 bg-linear-to-t from-brand-900/80 via-brand-900/25 to-transparent" />
          </>
        )}
        <span className="relative flex items-end justify-between gap-3">
          <span className="min-w-0">
            <h3 className={cn("font-display break-words font-medium leading-tight", index === 0 ? "text-3xl sm:text-4xl" : "text-xl sm:text-2xl")}>{category.name}</h3>
            {category.productCount !== undefined && <span className="text-caption mt-1 block font-semibold">{t("catalog.count", { count: category.productCount })}</span>}
          </span>
          <ArrowUpRight aria-hidden className="size-5 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </span>
      </Link>
    </li>
  );
}
