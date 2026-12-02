import { afterEach, describe, expect, it, vi } from "vitest";
import { cachedCategories, getCatalogRevision, invalidateCatalogCache } from "./catalog-cache";
import type { CategoryDto } from "./dto";

const category = { id: "c1", slug: "home", name: { fr: "Maison", ht: "Kay" }, description: {}, imageUrl: null, displayOrder: 1, attributes: [], productCount: 0 } satisfies CategoryDto;

afterEach(() => {
  vi.useRealTimers();
  invalidateCatalogCache();
});

describe("catalog cache invalidation", () => {
  it("shares the short-lived category request and does not cache failures", async () => {
    const load = vi.fn().mockResolvedValue([category]);
    await expect(cachedCategories(load)).resolves.toEqual([category]);
    await expect(cachedCategories(load)).resolves.toEqual([category]);
    expect(load).toHaveBeenCalledTimes(1);

    invalidateCatalogCache();
    const failure = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(cachedCategories(failure)).rejects.toThrow("offline");
    const retry = vi.fn().mockResolvedValue([category]);
    await expect(cachedCategories(retry)).resolves.toEqual([category]);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("invalidates the shared response and notifies mounted catalog hooks after writes", async () => {
    const load = vi.fn().mockResolvedValue([category]);
    await cachedCategories(load);
    const previousRevision = getCatalogRevision();
    invalidateCatalogCache();
    expect(getCatalogRevision()).toBe(previousRevision + 1);
    await cachedCategories(load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
