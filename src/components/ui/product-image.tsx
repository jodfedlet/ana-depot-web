import { ImageOff } from "lucide-react";
import Image from "@/components/ui/smart-image";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { cn } from "@/lib/cn";
import type { ProductImage as ProductImageData } from "@/lib/catalog-types";

/** Square product image on a neutral backdrop. `sizes` must reflect the real rendered width. */
export function ProductImage({
  image,
  sizes,
  priority = false,
  className,
}: {
  image: ProductImageData;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  if (!image.src || image.src === PLACEHOLDER_IMAGE) {
    // No photograph yet: the depot door stands empty. Never a picture of something else; the article's name stays its accessible name.
    return (
      <div role="img" aria-label={image.alt} className={cn("relative aspect-square overflow-hidden bg-sand-100", className)}>
        <span aria-hidden className="absolute bottom-0 left-1/2 h-[68%] w-[56%] -translate-x-1/2 rounded-t-full bg-sand-200/70" />
        <ImageOff aria-hidden strokeWidth={1.25} className="absolute bottom-[22%] left-1/2 size-[18%] -translate-x-1/2 text-ink-muted/60" />
      </div>
    );
  }
  return (
    <div className={cn("relative aspect-square overflow-hidden bg-sand-100", className)}>
      <Image
        src={image.src}
        alt={image.alt}
        fill
        sizes={sizes}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        className="object-cover"
      />
    </div>
  );
}
