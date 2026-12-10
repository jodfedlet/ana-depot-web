/**
 * Campaign imagery: studio still lifes of generic, unbranded goods rendered for the store (scripts/campaign/). It is art direction, never product
 * photography: it depicts no article of the catalog, it is never shown on a product card, and a category or product that has its own photograph shows that.
 */
import beauty400 from "@/assets/campaign/beauty-400.webp";
import beauty730 from "@/assets/campaign/beauty-730.webp";
import footwear400 from "@/assets/campaign/footwear-400.webp";
import footwear730 from "@/assets/campaign/footwear-730.webp";
import furniture400 from "@/assets/campaign/furniture-400.webp";
import furniture730 from "@/assets/campaign/furniture-730.webp";
import general400 from "@/assets/campaign/general-400.webp";
import general730 from "@/assets/campaign/general-730.webp";
import hardware400 from "@/assets/campaign/hardware-400.webp";
import hardware730 from "@/assets/campaign/hardware-730.webp";
import heroTall640 from "@/assets/campaign/hero-640.webp";
import heroTall1140 from "@/assets/campaign/hero-1140.webp";
import heroWide640 from "@/assets/campaign/hero-wide-640.webp";
import heroWide1140 from "@/assets/campaign/hero-wide-1140.webp";
import kitchen400 from "@/assets/campaign/kitchen-400.webp";
import kitchen730 from "@/assets/campaign/kitchen-730.webp";
import offers480 from "@/assets/campaign/offers-480.webp";
import offers912 from "@/assets/campaign/offers-912.webp";
import textiles400 from "@/assets/campaign/textiles-400.webp";
import textiles730 from "@/assets/campaign/textiles-730.webp";
import wholesale640 from "@/assets/campaign/wholesale-640.webp";
import wholesale1216 from "@/assets/campaign/wholesale-1216.webp";
import type { Category } from "@/lib/catalog-types";

export interface Art { src: string; srcSet: string; width: number; height: number }

const art = (small: string, smallWidth: number, large: string, width: number, height: number): Art => ({ src: large, srcSet: `${small} ${smallWidth}w, ${large} ${width}w`, width, height });
const portrait = (small: string, large: string) => art(small, 400, large, 730, 912);

export const HERO_TALL = art(heroTall640, 640, heroTall1140, 1140, 1231);
export const HERO_WIDE = art(heroWide640, 640, heroWide1140, 1140, 855);
export const WHOLESALE_ART = art(wholesale640, 640, wholesale1216, 1216, 912);
export const OFFERS_ART = art(offers480, 480, offers912, 912, 912);

export const CATEGORY_ART = {
  kitchen: portrait(kitchen400, kitchen730),
  textiles: portrait(textiles400, textiles730),
  beauty: portrait(beauty400, beauty730),
  hardware: portrait(hardware400, hardware730),
  furniture: portrait(furniture400, furniture730),
  footwear: portrait(footwear400, footwear730),
  general: portrait(general400, general730),
};
export type CategoryArtKey = keyof typeof CATEGORY_ART;

/** Words (accent-free, fr/ht/en) that tie a category the store created to one of the still lifes. First rule that matches wins. */
const RULES: [CategoryArtKey, string[]][] = [
  ["footwear", ["chaussure", "sandale", "soulye", "sapat", "shoe", "footwear"]],
  ["kitchen", ["cuisine", "vaisselle", "casserole", "kizin", "chodye", "kitchen", "cookware"]],
  ["beauty", ["beaute", "cosmetique", "hygiene", "soin", "bote", "kosmetik", "ijyen", "beauty", "care"]],
  ["hardware", ["quincaillerie", "outil", "construction", "materiaux", "plomberie", "zouti", "konstriksyon", "materyel", "tool", "hardware"]],
  ["textiles", ["linge", "literie", "textile", "drap", "matelas", "vetement", "tissu", "tekstil", "matla", "rad", "bedding", "mattress", "clothing", "clothes"]],
  ["furniture", ["meuble", "mobilier", "maison", "decoration", "meb", "lakay", "dekorasyon", "furniture", "home", "decor"]],
];

const words = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().split(/[^a-z]+/).filter(Boolean);
// Short words match exactly (or as a plural) so that "rad" is not found inside "radio"; longer ones match as a prefix ("outillage").
const matches = (word: string, key: string) => word === key || word === `${key}s` || (key.length >= 5 && word.startsWith(key));

export function categoryArtKey(category: Pick<Category, "slug" | "name">): CategoryArtKey | undefined {
  const found = words(`${category.slug} ${category.name}`);
  return RULES.find(([, keys]) => found.some((w) => keys.some((k) => matches(w, k))))?.[0];
}

/** One still life per category, in order. Categories no rule recognizes get neutral compositions, alternated so that two neighbours differ. */
export function categoryArt(categories: Pick<Category, "slug" | "name">[]): Art[] {
  let unknown = 0;
  return categories.map((c) => {
    const key = categoryArtKey(c);
    if (key) return CATEGORY_ART[key];
    return unknown++ % 2 === 0 ? CATEGORY_ART.general : OFFERS_ART;
  });
}
