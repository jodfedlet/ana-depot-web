import { useState } from "react";
import Image from "@/components/ui/smart-image";
import { useT } from "@/i18n/provider";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { cn } from "@/lib/cn";
import type { ProductImage as ProductImageData } from "@/lib/catalog-types";

/** Door and wall colours for articles without a photograph, picked from the name so a shelf of them is varied and each article keeps its own. */
const DOORS = [
  { wall: "bg-brand-50", door: "bg-brand-600", letter: "text-brand-50" },
  { wall: "bg-accent-50", door: "bg-accent-600", letter: "text-accent-50" },
  { wall: "bg-ochre-50", door: "bg-ochre-300", letter: "text-ink" },
  { wall: "bg-sand-100", door: "bg-brand-200", letter: "text-brand-900" },
];
const doorFor = (name: string) => DOORS[[...name].reduce((n, c) => n + c.codePointAt(0)!, 0) % DOORS.length];

/**
 * An article without a photograph: the depot's door with the article's initial. Never a picture of something else, and nothing that looks like a failed
 * download; the article's name stays its accessible name. `compact` (thumbnails) drops the caption. `unavailable` is a photograph that exists but did not
 * load: the plain door, with no claim that a photograph is still to come and no initial taken from the photograph's own description.
 */
export function NoPhoto({ name, compact = false, unavailable = false, className }: { name: string; compact?: boolean; unavailable?: boolean; className?: string }) {
  const t = useT();
  const { wall, door, letter } = doorFor(name);
  return (
    <div role="img" aria-label={name} className={cn("@container relative aspect-square overflow-hidden", wall, className)}>
      <span aria-hidden className={cn("absolute bottom-0 left-1/2 grid h-[64%] w-[46%] -translate-x-1/2 place-items-center rounded-t-full", door)}>
        <span className={cn("font-display text-[18cqw] leading-none", letter)}>{unavailable ? "" : [...name.trim()][0]?.toLocaleUpperCase() ?? ""}</span>
      </span>
      {!compact && !unavailable && <span aria-hidden className="text-caption absolute inset-x-0 top-[9%] hidden text-center font-semibold text-ink-soft @[10rem]:block">{t("product.noPhoto")}</span>}
    </div>
  );
}

/** Square product image on a neutral backdrop. `sizes` must reflect the real rendered width. */
export function ProductImage({ image, sizes, priority = false, className }: { image: ProductImageData; sizes: string; priority?: boolean; className?: string }) {
  const [failed, setFailed] = useState<string>();
  if (!image.src || image.src === PLACEHOLDER_IMAGE) return <NoPhoto name={image.alt} className={className} />;
  if (failed === image.src) return <NoPhoto name={image.alt} unavailable className={className} />;
  return (
    <div className={cn("relative aspect-square overflow-hidden bg-sand-100", className)}>
      <Image src={image.src} alt={image.alt} fill sizes={sizes} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} onError={() => setFailed(image.src)} className="object-cover" />
    </div>
  );
}
