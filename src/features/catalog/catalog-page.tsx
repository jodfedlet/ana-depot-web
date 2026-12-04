"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import type { Locale } from "@/i18n/config";
import { parseCatalogQuery } from "@/lib/catalog-query";
import { CatalogSkeleton } from "./catalog-skeleton";
import { CatalogView } from "./catalog-view";

interface Props { locale: Locale; mode: "browse" | "search"; basePath: string }

/**
 * Shared catalog page for /products and /search. The URL carries all filter state, so every filtered view is
 * linkable. Catalog data is requested by the browser through the direct Spring Boot API client.
 */
export function CatalogPage({ mode, basePath }: Props) {
  return (
    <Suspense fallback={<CatalogSkeleton />}>
      <Content mode={mode} basePath={basePath} />
    </Suspense>
  );
}

function Content({ mode, basePath }: Pick<Props, "mode" | "basePath">) {
  const searchParams = useSearchParams();
  const params: Record<string, string | string[]> = {};
  searchParams.forEach((value, key) => {
    const previous = params[key];
    params[key] = previous === undefined ? value : Array.isArray(previous) ? [...previous, value] : [previous, value];
  });
  const query = parseCatalogQuery(params);
  return <CatalogView query={query} mode={mode} basePath={basePath} />;
}
