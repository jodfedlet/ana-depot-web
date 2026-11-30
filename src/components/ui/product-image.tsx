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
    return (
      <div className={cn("relative grid aspect-square place-items-center overflow-hidden bg-sand-100 px-4 text-center", className)}>
        <p className="font-display text-lg leading-snug text-brand-800 sm:text-xl">{image.alt}</p>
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
