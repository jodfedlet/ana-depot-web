
import { Plus } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { buildCartLine } from "@/lib/cart";
import type { Product } from "@/lib/catalog-types";
import { useCart } from "@/lib/stores/cart-store";

/** Card action, on the picture: add straight to the cart, or go to the product page when options must be chosen. */
export function QuickAdd({ product, withOptions }: { product: Product; withOptions: boolean }) {
  const t = useT();
  const cart = useCart();
  const toast = useToast();

  // A sold-out card says so on its picture: there is nothing to press.
  if (product.availability === "out_of_stock") return null;
  if (withOptions) {
    return (
      <Link href={`/products/${product.slug}`} className="text-caption flex min-h-11 items-center rounded-control bg-surface px-3 font-semibold text-ink shadow-raised transition-colors hover:bg-ink hover:text-white">
        {t("product.chooseOptions")}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-label={t("product.addNamed", { name: product.name })}
      onClick={() => {
        cart.add(buildCartLine(product, undefined, product.minOrderQty));
        toast.show({ tone: "success", message: t("product.added", { name: product.name }), action: { label: t("product.viewCart"), href: "/cart" } });
      }}
      className="grid size-11 place-items-center rounded-control bg-surface text-ink shadow-raised transition-colors hover:bg-brand-700 hover:text-white active:translate-y-px"
    >
      <Plus aria-hidden className="size-5" />
    </button>
  );
}
