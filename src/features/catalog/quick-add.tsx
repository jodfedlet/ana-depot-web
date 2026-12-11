import { Plus, SlidersHorizontal } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { buildCartLine } from "@/lib/cart";
import type { Product } from "@/lib/catalog-types";
import { useCart } from "@/lib/stores/cart-store";

/** The action on a shelf photograph: a solid square-cornered chip in the paper's white, teal on hover, 44px tall. */
export const shelfAction = "text-label inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-control bg-surface/95 px-3 font-semibold text-ink shadow-raised backdrop-blur transition-colors hover:bg-brand-700 hover:text-white active:translate-y-px";


/** The card's action: add straight to the cart, or go to the product page when options must be chosen. */
export function QuickAdd({ product, withOptions }: { product: Product; withOptions: boolean }) {
  const t = useT();
  const cart = useCart();
  const toast = useToast();

  // A sold-out card says so on its picture: there is nothing to press.
  if (product.availability === "out_of_stock") return null;
  if (withOptions) {
    return <Link href={`/products/${product.slug}`} aria-label={`${t("product.chooseOptions")} : ${product.name}`} className={shelfAction}><SlidersHorizontal aria-hidden className="size-4" /><span className="max-sm:sr-only">{t("product.chooseOptionsShort")}</span></Link>;
  }
  return (
    <button
      type="button"
      aria-label={t("product.addNamed", { name: product.name })}
      onClick={() => {
        cart.add(buildCartLine(product, undefined, product.minOrderQty));
        toast.show({ tone: "success", message: t("product.added", { name: product.name }), action: { label: t("product.viewCart"), href: "/cart" } });
      }}
      className={shelfAction}
    >
      <Plus aria-hidden className="size-4" /><span className="max-sm:sr-only">{t("product.addShort")}</span>
    </button>
  );
}
