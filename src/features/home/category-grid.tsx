import { ArrowRight } from "lucide-react";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import type { Category } from "@/lib/catalog-types";
import { cn } from "@/lib/cn";
import { type Art, categoryArt } from "./campaign";

/** The category's own photograph when the store gave it one; a still life otherwise. Decorative in both cases: the name beside it labels the link. */
export function CategoryPicture({ category, art, sizes, className }: { category: Category; art: Art; sizes: string; className?: string }) {
  const own = category.image.src !== PLACEHOLDER_IMAGE;
  return <Image src={own ? category.image.src : art.src} {...(own ? {} : { srcSet: art.srcSet })} sizes={sizes} alt="" fill className={cn("object-cover", !own && "object-[50%_68%]", className)} />;
}

/**
 * The shape of the mosaic follows how many categories exist, so that it is always a full rectangle: the first one leads (two by two on wide screens),
 * the others fill around it, and the last one stretches over whatever the final row would leave empty.
 */
export function mosaicSpans(count: number): string[] {
  if (count === 1) return ["col-span-2 row-span-2 lg:col-span-4 lg:row-span-1"]; // a lone category is a banner, not a screenful
  if (count === 2) return ["col-span-2 lg:row-span-2", "col-span-2 lg:row-span-2"];
  return Array.from({ length: count }, (_, i) => {
    const phone = i === 0 ? "col-span-2" : i === count - 1 && (count - 1) % 2 === 1 ? "col-span-2" : "col-span-1";
    if (i === 0) return cn(phone, "lg:col-span-2 lg:row-span-2");
    let wide = 1;
    if (count === 3) wide = 2;
    else if (count === 4) wide = i === 3 ? 2 : 1;
    else if (i === count - 1 && (count - 5) % 4 !== 0) wide = 5 - ((count - 5) % 4);
    return cn(phone, wide === 4 ? "lg:col-span-4" : wide === 3 ? "lg:col-span-3" : wide === 2 ? "lg:col-span-2" : "lg:col-span-1");
  });
}

/** Categories as a mosaic of pictures, each with its name on a tag cut from the page itself. */
export function CategoryGrid({ categories }: { categories: Category[] }) {
  const arts = categoryArt(categories);
  const spans = mosaicSpans(categories.length);
  return (
    <ul className="grid auto-rows-[11rem] grid-cols-2 gap-2 sm:auto-rows-[14rem] sm:gap-3 lg:grid-cols-4 lg:auto-rows-[15rem] xl:auto-rows-[16.5rem]">
      {categories.map((c, i) => (
        <li key={c.slug} className={spans[i]}>
          <Link href={`/products?category=${c.slug}`} className="group relative block h-full overflow-hidden rounded-card bg-studio">
            <CategoryPicture category={c} art={arts[i]} sizes={i === 0 ? "(min-width:1024px) 50vw, 100vw" : "(min-width:1024px) 25vw, 50vw"} className="transition-transform duration-700 ease-out group-hover:scale-[1.04]" />
            <span className="absolute bottom-0 left-0 flex max-w-[92%] items-center gap-3 rounded-tr-card bg-canvas py-2 pr-3 sm:py-3 sm:pr-4">
              <span className="min-w-0">
                <h3 className={cn("font-display leading-tight break-words underline-offset-4 group-hover:underline", i === 0 ? "text-xl sm:text-3xl" : "text-lg sm:text-xl")}>{c.name}</h3>
                {c.description && i === 0 && <p className="text-caption mt-1 line-clamp-1 text-ink-soft">{c.description}</p>}
              </span>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-brand-700 transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
