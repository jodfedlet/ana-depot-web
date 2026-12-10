import { ShoppingBag } from "lucide-react";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useCart } from "@/lib/stores/cart-store";

export function CartLink() {
  const t = useT();
  const { count, ready } = useCart();
  const shown = ready ? count : 0;
  return (
    <Link href="/cart" aria-label={t("cartLink.label", { count: shown })} className="text-label relative inline-flex min-h-11 min-w-11 items-center justify-center gap-3 rounded-control text-ink transition-colors hover:bg-sand-100 lg:bg-ink lg:px-5 lg:text-white lg:hover:bg-brand-800">
      <span className="relative">
        <ShoppingBag aria-hidden className="size-6 lg:size-5" />
        {shown > 0 && (
          // the count is drawn by CSS (not text in the page): the link's visible text is exactly the "Cart" label, so its accessible name can contain it (WCAG 2.5.3)
          <span aria-hidden data-count={shown > 99 ? "99+" : String(shown)} className="absolute -right-2.5 -top-2 grid min-w-5 place-items-center rounded-full bg-accent-600 px-1 text-[0.6875rem] font-bold leading-5 text-white after:content-[attr(data-count)]" />
        )}
      </span>
      <span aria-hidden className="hidden font-semibold lg:inline">{t("nav.cart")}</span>
    </Link>
  );
}
