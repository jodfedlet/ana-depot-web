import type { Product } from "../catalog-types";

/** Currencies the product is sold in, in display order (the first is the primary one). */
export const offerCurrencies = (product: Product): string[] => product.offers.map((o) => o.currency);

/**
 * The product as sold in ONE currency: price, compare-at price, pricing rules, minimum order and the variants' own
 * prices all come from that currency's offer. Returns null when the product is not sold in it — a missing currency is
 * never generated or converted from another one.
 */
export function inCurrency(product: Product, currency: string): Product | null {
  const offer = product.offers.find((o) => o.currency === currency);
  if (!offer) return null;
  return {
    ...product,
    price: offer.price,
    compareAtPrice: offer.compareAtPrice,
    pricing: offer.pricing,
    minOrderQty: offer.minOrderQty,
    hasWholesale: offer.hasWholesale,
    variants: product.variants.map((v) => ({ ...v, price: offer.variantPrices[v.id] })),
  };
}

/**
 * The product with the person's preferred currency FIRST: its price, compare-at price, pricing rules, minimum order and variant prices come from that currency's own offer, and
 * the other offers follow. Nothing is converted or generated: a product that is not sold in the preferred currency (or no preference) is returned unchanged.
 */
export function withPreferredCurrency(product: Product, currency: string | null | undefined): Product {
  if (!currency || product.offers[0]?.currency === currency) return product;
  const priced = inCurrency(product, currency);
  if (!priced) return product;
  return { ...priced, offers: [...product.offers.filter((o) => o.currency === currency), ...product.offers.filter((o) => o.currency !== currency)] };
}
