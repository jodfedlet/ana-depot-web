import { Plus } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { buildCartLine } from "@/lib/cart";
import type { Product } from "@/lib/catalog-types";
import { useCart } from "@/lib/stores/cart-store";

export const cardAction = "text-label inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-brand-700 px-3 font-semibold text-brand-800 transition-colors hover:bg-brand-700 hover:text-white active:translate-y-px";

/** The card's action: add straight to the cart, or go to the product page when options must be chosen. */
export function QuickAdd({ product, withOptions }: { product: Product; withOptions: boolean }) {
  const t = useT();
  const cart = useCart();
  const toast = useToast();

  // A sold-out card says so on its picture: there is nothing to press.
  if (product.availability === "out_of_stock") return null;
  if (withOptions) {
    return <Link href={`/products/${product.slug}`} className={cardAction}>{t("product.chooseOptions")}</Link>;
  }
  return (
    <button
      type="button"
      aria-label={t("product.addNamed", { name: product.name })}
      onClick={() => {
        cart.add(buildCartLine(product, undefined, product.minOrderQty));
        toast.show({ tone: "success", message: t("product.added", { name: product.name }), action: { label: t("product.viewCart"), href: "/cart" } });
      }}
      className={cardAction}
    >
      <Plus aria-hidden className="size-4" />{t("product.addShort")}
    </button>
  );
}
