"use client";

import { Skeleton } from "@/components/ui/states";
import { useT } from "@/i18n/provider";

/** Mirrors the catalog layout (header band, filter card, product cards) so nothing jumps when the results arrive. */
export function CatalogSkeleton({ title }: { title?: string }) {
  const t = useT();
  return (
    <div role="status" aria-label={t("catalog.loading")}>
      <div className="border-b border-line bg-sand-50">
        <div className="container-page py-7 sm:py-10">
          {title ? <h1 className="text-h1">{title}</h1> : (
            <>
              <Skeleton className="h-4 w-48" />
              <Skeleton className="mt-5 h-3 w-24" />
              <Skeleton className="mt-3 h-9 w-72" />
            </>
          )}
        </div>
      </div>
      <div className="container-page grid gap-8 py-6 sm:py-8 lg:grid-cols-[16rem_1fr]">
        <Skeleton className="hidden h-96 w-full lg:block" />
        <div>
          <Skeleton className="h-[3.75rem] w-full" />
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="overflow-hidden rounded-card border border-line bg-surface">
                <Skeleton className="aspect-square w-full rounded-none" />
                <div className="space-y-2 p-4"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-1/3" /><Skeleton className="mt-3 h-11 w-full" /></div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <span className="sr-only">{t("catalog.loading")}</span>
    </div>
  );
}
