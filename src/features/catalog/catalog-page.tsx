import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { parseCatalogQuery } from "@/lib/catalog-query";
import { CatalogView } from "./catalog-view";

/** URLSearchParams -> the record `parseCatalogQuery` reads (a repeated key such as `attr` stays a list). */
export function searchParamsRecord(params: URLSearchParams): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    out[key] = all.length > 1 ? all : all[0];
  }
  return out;
}

/**
 * Shared catalog page for /products and /search. The URL carries all filter state, so every filtered view is linkable.
 * Catalog data is requested by the browser through the direct Spring Boot API client.
 */
export function CatalogPage({ mode, basePath }: { mode: "browse" | "search"; basePath: string }) {
  const [params] = useSearchParams();
  const key = params.toString();
  const query = useMemo(() => parseCatalogQuery(searchParamsRecord(new URLSearchParams(key))), [key]);
  return <CatalogView query={query} mode={mode} basePath={basePath} />;
}
