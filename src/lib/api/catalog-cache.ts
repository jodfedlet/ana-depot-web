import type { CategoryDto } from "./dto";

const CATEGORY_TTL_MS = 60_000;
let categories: { at: number; promise: Promise<CategoryDto[]> } | null = null;
let revision = 0;
const listeners = new Set<() => void>();

export function cachedCategories(load: () => Promise<CategoryDto[]>): Promise<CategoryDto[]> {
  const now = Date.now();
  if (!categories || now - categories.at > CATEGORY_TTL_MS) {
    const promise = load();
    categories = { at: now, promise };
    promise.catch(() => {
      if (categories?.promise === promise) categories = null;
    });
  }
  return categories.promise;
}

export function getCatalogRevision(): number {
  return revision;
}

export function subscribeCatalogInvalidation(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-fetch mounted catalog views and discard the short-lived shared category response after a staff mutation. */
export function invalidateCatalogCache(): void {
  categories = null;
  revision += 1;
  listeners.forEach((listener) => listener());
}
