import { randomUUID } from "node:crypto";
import type { StaffSession } from "./api";

/**
 * TEST DATA FACTORIES. Each test creates its OWN category and products with unique, recognisable names (prefix `e2e-<run>`), through the staff API, so tests do not depend
 * on the seed, on each other or on the order they run in, and can run in parallel. Cleanup takes created data off the storefront: a product that has reservations cannot be
 * deleted (the reservation keeps its snapshot and the ledger is append-only), so products are set INACTIVE and categories inactive; that is the business's own retirement path.
 */
const RUN = (process.env.E2E_EXECUTION_ID ?? `local-${Date.now().toString(36)}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(-24);
const uid = () => randomUUID().slice(0, 8);

export type Price = { currency: "HTG" | "USD"; retail: string; sale?: string | null; tiers?: { minQuantity: number; unitPrice: string }[] };
export type CreatedProduct = { id: string; slug: string; sku: string; name: { fr: string; ht: string }; categoryId: string; inventoryId: string };

export function catalogFactory(staff: StaffSession) {
  const products: string[] = [];
  const categories: string[] = [];
  let category: Promise<{ id: string; slug: string }> | null = null;

  async function ensureCategory() {
    category ??= (async () => {
      const slug = `e2e-${RUN}-${uid()}`;
      const r = await staff.send("POST", "/admin/categories", { slug, name: { fr: `Essai ${slug}`, ht: `Esè ${slug}` }, description: { fr: "Catégorie de test", ht: "Kategori tès" }, active: true, displayOrder: 900, attributes: [] });
      if (r.status !== 201 && r.status !== 200) throw new Error(`category factory: ${r.status} ${JSON.stringify(r.json)}`);
      categories.push(r.json.id);
      return { id: r.json.id, slug: r.json.slug };
    })();
    return category;
  }

  async function product(opts: { label?: string; prices?: Price[]; stock?: number } = {}): Promise<CreatedProduct> {
    const c = await ensureCategory();
    const id8 = uid();
    const sku = `E2E-${id8}`.toUpperCase();
    const label = opts.label ?? "Lanterne d'essai";
    const name = { fr: `${label} ${id8}`, ht: `${label} ${id8} (ht)` };
    const prices = (opts.prices ?? [{ currency: "HTG", retail: "1250.00" }, { currency: "USD", retail: "9.50" }]).map((p) => ({
      currency: p.currency, retail: p.retail, sale: p.sale ?? null, minOrderQuantity: 1, wholesaleEnabled: !!p.tiers?.length, tiers: p.tiers ?? [], active: true,
    }));
    const r = await staff.send("POST", "/admin/products", { sku, categoryId: c.id, name, description: { fr: "Produit créé par un test.", ht: "Pwodwi yon tès kreye." }, brand: null, unit: "UNIT", status: "ACTIVE", prices, variants: [], attributes: [] });
    if (r.status !== 201 && r.status !== 200) throw new Error(`product factory: ${r.status} ${JSON.stringify(r.json)}`);
    products.push(r.json.id);
    const inv = await staff.send("POST", "/admin/inventory", { productId: r.json.id, tracked: true, initialOnHand: opts.stock ?? 25 }, true);
    if (inv.status !== 201 && inv.status !== 200) throw new Error(`inventory factory: ${inv.status} ${JSON.stringify(inv.json)}`);
    return { id: r.json.id, slug: r.json.slug, sku, name, categoryId: c.id, inventoryId: inv.json.id };
  }

  async function cleanup() {
    for (const id of products.splice(0)) await staff.send("PATCH", `/admin/products/${id}/status`, { status: "INACTIVE", reason: "end of e2e test" });
    for (const id of categories.splice(0)) await staff.send("PATCH", `/admin/categories/${id}/active`, { active: false, reason: "end of e2e test" });
  }
  return { product, category: ensureCategory, cleanup };
}
export type CatalogFactory = ReturnType<typeof catalogFactory>;

/** A unique Haitian mobile number: the server limits pending reservations per guest phone. */
export const guestPhone = () => `37${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
