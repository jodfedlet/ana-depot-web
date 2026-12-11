import { useState } from "react";
import Image from "@/components/ui/smart-image";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { cn } from "@/lib/cn";
import type { ProductImage as ProductImageData } from "@/lib/catalog-types";

/**
 * The frame proportions used across the store: square for thumbnails and lines, 4:5 (portrait) for the shelf. `stage`: the product page's main frame, portrait
 * for a photograph but a short band on a phone when there is none, so an article without a picture does not spend a whole screen on an empty frame.
 */
export type ImageRatio = "square" | "portrait" | "stage";
const RATIO: Record<ImageRatio, string> = { square: "aspect-square", portrait: "aspect-[4/5]", stage: "aspect-[16/9] md:aspect-[5/4]" };

/**
 * An article without a photograph: a deliberate label rather than an empty frame — the product's initial, set in the display serif inside the arched door of
 * the brand mark, on warm sand. It reads as "this article has no picture yet", never as a product photograph, and a shelf of several still looks composed.
 * Nothing is invented: no stock photo, no "coming soon" promise. The article's name stays its accessible name. Sizes itself to its frame (container units),
 * so the same label works on a 64 px order line and on a product page.
 */
export function NoPhoto({ name, ratio = "square", className }: { name: string; compact?: boolean; unavailable?: boolean; ratio?: ImageRatio; className?: string }) {
  const initial = [...name.trim()][0]?.toLocaleUpperCase() ?? "";
  return (
    <div role="img" aria-label={name} className={cn("@container relative grid place-items-center overflow-hidden bg-sand-100", RATIO[ratio], className)}>
      <div aria-hidden className="grid aspect-[3/4] w-[38%] max-w-56 place-items-center rounded-t-full border border-sand-200 bg-sand-50 shadow-[inset_0_-1px_0_var(--color-sand-200)]">
        <span className="font-display translate-y-[6%] text-[17cqw] leading-none text-brand-700/55">{initial}</span>
      </div>
    </div>
  );
}

/** A product photograph on a neutral backdrop, cropped to the frame. `sizes` must reflect the real rendered width. */
export function ProductImage({ image, sizes, priority = false, ratio = "square", className, imgClassName }: { image: ProductImageData; sizes: string; priority?: boolean; ratio?: ImageRatio; className?: string; imgClassName?: string }) {
  const [failed, setFailed] = useState<string>();
  if (!image.src || image.src === PLACEHOLDER_IMAGE || failed === image.src) return <NoPhoto name={image.alt} ratio={ratio} className={className} />;
  return (
    <div className={cn("relative overflow-hidden bg-sand-50", RATIO[ratio === "stage" ? "portrait" : ratio], className)}>
      <Image src={image.src} alt={image.alt} fill sizes={sizes} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} onError={() => setFailed(image.src)} className={cn("object-cover", imgClassName)} />
    </div>
  );
}

export const hasPhoto = (image: ProductImageData | undefined): image is ProductImageData => !!image?.src && image.src !== PLACEHOLDER_IMAGE;
