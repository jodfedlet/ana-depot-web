import { ArrowRight } from "lucide-react";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import type { Category } from "@/lib/catalog-types";
import { cn } from "@/lib/cn";

export const hasOwnPicture = (category: Category) => category.image.src !== PLACEHOLDER_IMAGE;

/** A department without a photograph is a painted sign: its name is the picture. */
const SIGNS = ["bg-brand-700 text-white", "bg-ochre-100 text-ink", "bg-accent-600 text-white", "bg-sand-200 text-ink"];

/** The departments: the category's own photograph when the store gave it one, a painted sign with its name otherwise. The row is always full. */
export function CategoryGrid({ categories }: { categories: Category[] }) {
  const t = useT();
  return (
    <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
      {categories.map((c, i) => {
        const photo = hasOwnPicture(c);
        return (
          <li key={c.slug} className="last:odd:col-span-2 lg:last:odd:col-span-1">
            <Link href={`/products?category=${c.slug}`} className={cn("group relative flex min-h-36 h-full flex-col justify-end overflow-hidden rounded-card p-3.5 sm:min-h-44 sm:p-5", photo ? "bg-sand-100 text-ink" : SIGNS[i % SIGNS.length])}>
              {photo && <Image src={c.image.src} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.04]" />}
              <span className={cn("relative flex items-end justify-between gap-3", photo && "-mx-3.5 -mb-3.5 bg-canvas px-3.5 py-3 sm:-mx-5 sm:-mb-5 sm:px-5")}>
                <span className="min-w-0">
                  <h3 className="font-display break-words text-lg leading-tight underline-offset-4 group-hover:underline sm:text-2xl">{c.name}</h3>
                  {c.productCount !== undefined && <span className="text-caption mt-1 block font-semibold">{t("catalog.count", { count: c.productCount })}</span>}
                </span>
                <ArrowRight aria-hidden className="hidden size-5 shrink-0 sm:block transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
