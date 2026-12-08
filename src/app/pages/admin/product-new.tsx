import { ProductEditor } from "@/features/admin/products/product-form";
import { Seo } from "@/components/seo/seo";

export function Component() {
  return (
    <>
      <Seo area="admin" title="Produit / Pwodwi" />
      <ProductEditor />
    </>
  );
}
