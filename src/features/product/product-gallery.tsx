import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { useEffect, useRef } from "react";
import Image from "@/components/ui/smart-image";
import { hasPhoto, ProductImage as ProductImageFrame } from "@/components/ui/product-image";
import { useT } from "@/i18n/provider";
import type { ProductImage } from "@/lib/catalog-types";
import { cn } from "@/lib/cn";

const arrow = "grid size-11 place-items-center rounded-control bg-surface/95 text-ink shadow-raised backdrop-blur transition-colors hover:bg-ink hover:text-white";

/**
 * The product's photographs: a large 4:5 frame (the shelf's frame), thumbnails beside it on large screens and under it on phones, swipe and arrows, and a
 * full-screen view (native modal dialog: focus is trapped and Escape closes it). A product without a photograph shows the store's quiet frame, never a stand-in.
 */
export function ProductGallery({ images, index, onIndexChange, name }: { images: ProductImage[]; index: number; onIndexChange: (i: number) => void; name?: string }) {
  const t = useT();
  const touchStart = useRef<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const count = images.length;
  const go = (i: number) => onIndexChange((i + count) % count);
  const current = images[index] ?? images[0];
  const real = hasPhoto(current);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onKey = (e: KeyboardEvent) => { if (count > 1 && e.key === "ArrowRight") go(index + 1); if (count > 1 && e.key === "ArrowLeft") go(index - 1); };
    d.addEventListener("keydown", onKey);
    return () => d.removeEventListener("keydown", onKey);
  });

  const swipe = {
    onTouchStart: (e: React.TouchEvent) => (touchStart.current = e.touches[0].clientX),
    onTouchEnd: (e: React.TouchEvent) => {
      if (touchStart.current === null || count < 2) return;
      const dx = e.changedTouches[0].clientX - touchStart.current;
      if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
      touchStart.current = null;
    },
  };

  return (
    <div className={cn("-mx-4 min-w-0 sm:mx-0 md:self-start lg:sticky lg:top-32", count > 1 && "lg:grid lg:grid-cols-[4.5rem_minmax(0,1fr)] lg:gap-4")}>
      <div className="relative min-w-0 overflow-hidden sm:rounded-panel lg:col-start-2" {...swipe}>
        <ProductImageFrame key={current.src} image={current} ratio="stage" sizes="(min-width:1024px) 50vw, 100vw" priority />
        {real && (
          <button type="button" onClick={() => dialog.current?.showModal()} aria-label={t("product.enlarge")} className={cn(arrow, "absolute right-3 top-3")}>
            <Expand aria-hidden className="size-4.5" />
          </button>
        )}
        {count > 1 && (
          <>
            <button type="button" onClick={() => go(index - 1)} aria-label={t("product.prevImage")} className={cn(arrow, "absolute left-3 top-1/2 -translate-y-1/2")}><ChevronLeft aria-hidden className="size-5" /></button>
            <button type="button" onClick={() => go(index + 1)} aria-label={t("product.nextImage")} className={cn(arrow, "absolute right-3 top-1/2 -translate-y-1/2")}><ChevronRight aria-hidden className="size-5" /></button>
            <p className="text-caption absolute bottom-3 left-1/2 -translate-x-1/2 rounded-control bg-surface/95 px-2.5 py-0.5 font-semibold tabular-nums" role="status">{index + 1} / {count}</p>
          </>
        )}
      </div>
      {count > 1 && (
        <ul aria-label={t("product.images")} className="no-scrollbar mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:px-0 lg:col-start-1 lg:row-start-1 lg:mt-0 lg:max-h-[40rem] lg:flex-col lg:overflow-y-auto lg:pb-0">
          {images.map((img, i) => (
            <li key={img.src} className="shrink-0">
              <button type="button" onClick={() => onIndexChange(i)} aria-label={t("product.showImage", { n: i + 1, total: count })} aria-current={i === index ? "true" : undefined}
                className={cn("relative block aspect-[4/5] w-16 overflow-hidden rounded-control bg-sand-50 ring-offset-2 ring-offset-canvas transition lg:w-[4.5rem]", i === index ? "ring-2 ring-ink" : "opacity-75 hover:opacity-100")}>
                {hasPhoto(img) ? <Image src={img.src} alt="" fill sizes="80px" className="object-cover" /> : null}
              </button>
            </li>
          ))}
        </ul>
      )}

      <dialog ref={dialog} aria-label={name ?? current.alt} className="m-0 h-dvh max-h-none w-screen max-w-none bg-ink/95 p-0 text-white backdrop:bg-ink/80" onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
        <div className="relative grid h-full place-items-center p-4 sm:p-10" {...swipe}>
          {real && <img src={current.src} alt={current.alt} className="max-h-full max-w-full object-contain" />}
          <button type="button" autoFocus onClick={() => dialog.current?.close()} aria-label={t("common.close")} className={cn(arrow, "absolute right-4 top-4")}><X aria-hidden className="size-5" /></button>
          {count > 1 && (
            <>
              <button type="button" onClick={() => go(index - 1)} aria-label={t("product.prevImage")} className={cn(arrow, "absolute left-4 top-1/2 -translate-y-1/2")}><ChevronLeft aria-hidden className="size-5" /></button>
              <button type="button" onClick={() => go(index + 1)} aria-label={t("product.nextImage")} className={cn(arrow, "absolute right-4 top-1/2 -translate-y-1/2")}><ChevronRight aria-hidden className="size-5" /></button>
              <p className="text-label absolute bottom-5 left-1/2 -translate-x-1/2 tabular-nums" role="status">{index + 1} / {count}</p>
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
