import { describe, expect, it, vi } from "vitest";
import { type GetJson, getJson, loadCatalogSlugs, sitemapForBuild } from "./build-catalog";

const API = "https://api.example";
const env = { NEXT_PUBLIC_SITE_URL: "https://shop.example", NEXT_PUBLIC_API_BASE_URL: API, NODE_ENV: "production" };
const catalog = (pages: string[][]): GetJson => async (url) => {
  if (url.endsWith("/api/v1/categories")) return [{ slug: "maison" }];
  const page = Number(new URL(url).searchParams.get("page"));
  return { items: (pages[page] ?? []).map((slug) => ({ slug })), totalPages: pages.length };
};

describe("build-time catalog for the sitemap (mocked API)", () => {
  it("reads every page of products, and the categories, without a token", async () => {
    const asked: string[] = [];
    const get = catalog([["a", "b"], ["c"]]);
    const source = await loadCatalogSlugs(API, async (url) => { asked.push(url); return get(url); });
    expect(source).toEqual({ categories: [{ slug: "maison" }], products: [{ slug: "a" }, { slug: "b" }, { slug: "c" }] });
    expect(asked).toEqual([`${API}/api/v1/categories`, `${API}/api/v1/products?page=0&size=100`, `${API}/api/v1/products?page=1&size=100`]);
  });

  it("lists product and category URLs in both languages", async () => {
    const urls = (await sitemapForBuild(env, catalog([["chaise"]]))).map((e) => e.url);
    expect(urls).toEqual(expect.arrayContaining(["https://shop.example/fr/products/chaise", "https://shop.example/ht/products/chaise", "https://shop.example/ht/categories/maison", "https://shop.example/fr/info/terms"]));
  });

  it("fetches nothing and publishes nothing without a site origin", async () => {
    const get = vi.fn();
    expect(await sitemapForBuild({ NEXT_PUBLIC_API_BASE_URL: API, NODE_ENV: "production" }, get)).toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });

  it("fails the build rather than publishing a partial list, unless that is asked for", async () => {
    let call = 0;
    const secondPageFails: GetJson = async (url) => { if (++call === 3) throw new Error("HTTP 503"); return catalog([["a"], ["b"]])(url); };
    await expect(sitemapForBuild(env, secondPageFails)).rejects.toThrow(/Refusing to build.*HTTP 503/);
    await expect(sitemapForBuild(env, async () => ({ unexpected: true }))).rejects.toThrow(/Refusing to build/);
    const warn = vi.fn();
    const urls = (await sitemapForBuild({ ...env, SITEMAP_ALLOW_PARTIAL: "true" }, async () => { throw new Error("down"); }, warn)).map((e) => e.url);
    expect(urls).toContain("https://shop.example/fr/products");
    expect(urls.some((u) => u.includes("/categories/"))).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("retries a failed request a bounded number of times", async () => {
    const once = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce({ ok: 1 });
    expect(await getJson(async () => {}, once)(`${API}/x`)).toEqual({ ok: 1 });
    const always = vi.fn().mockRejectedValue(new Error("timeout"));
    await expect(getJson(async () => {}, always)(`${API}/x`)).rejects.toThrow(/after 3 attempts: timeout/);
    expect(always).toHaveBeenCalledTimes(3);
  });
});
