
import { Skeleton } from "@/components/ui/states";
import { useT } from "@/i18n/provider";

/** Mirrors the catalog layout (ruled header, filter column, product cards) so nothing jumps when the results arrive. */
export function CatalogSkeleton({ title }: { title?: string }) {
  const t = useT();
  return (
    <div role="status" aria-label={t("catalog.loading")}>
      <div className="container-page pt-5 sm:pt-8">
        <Skeleton className="h-4 w-48" />
        <div className="mt-4 border-b border-ink pb-4 sm:mt-6 sm:pb-5">
          {title ? <h1 className="text-h1">{title}</h1> : <Skeleton className="h-9 w-72" />}
        </div>
      </div>
      <div className="container-page grid gap-10 py-4 sm:py-6 lg:grid-cols-[14rem_1fr]">
        <Skeleton className="hidden h-96 w-full lg:block" />
        <div>
          <Skeleton className="h-11 w-full" />
          <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-5 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <li key={i}>
                <Skeleton className="aspect-square w-full" />
                <Skeleton className="mt-3 h-4 w-3/4" /><Skeleton className="mt-2 h-5 w-1/3" />
              </li>
            ))}
          </ul>
        </div>
      </div>
      <span className="sr-only">{t("catalog.loading")}</span>
    </div>
  );
}
