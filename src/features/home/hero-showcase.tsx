
import Image from "@/components/ui/smart-image";
import { MoneyText } from "@/components/ui/price";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import type { Money } from "@/lib/money";

export interface ShowcaseItem { slug: string; name: string; image: { src: string; alt: string }; price: Money }

/**
 * The hero's right side: the newest products' OWN photographs from the catalog (name and price exactly as the API states them, each a link to its page).
 * Plain data props only (it is rendered from a Server Component). The first, larger tile is the LCP image and loads eagerly.
 */
export function HeroShowcase({ items }: { items: ShowcaseItem[] }) {
  const t = useT();
  return (
    <div>
      <p className="text-eyebrow mb-3 text-ink-muted">{t("nav.newArrivals")}</p>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4">
        {items.map((p, i) => (
          <li key={p.slug} className={i === 0 && items.length === 3 ? "row-span-2" : undefined}>
            <Link href={`/products/${p.slug}`} className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-brand-600">
              <div className={`relative flex-1 overflow-hidden bg-sand-100 ${i === 0 && items.length === 3 ? "min-h-48" : "aspect-[4/3]"}`}>
                <Image src={p.image.src} alt={p.image.alt} fill sizes="(min-width:768px) 25vw, 50vw" loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} className="object-cover" />
              </div>
              <div className="border-t border-line px-3 py-2.5">
                <p className="text-label truncate underline-offset-2 group-hover:underline">{p.name}</p>
                <MoneyText value={p.price} className="text-caption text-ink-soft" />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
