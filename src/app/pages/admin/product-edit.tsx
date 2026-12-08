import { useParams } from "react-router";
import { ProductEditor } from "@/features/admin/products/product-form";
import { Seo } from "@/components/seo/seo";

export function Component() {
  const id = useParams().id ?? "";
  return (
    <>
      <Seo area="admin" title="Produit / Pwodwi" />
      <ProductEditor key={id} id={id} />
    </>
  );
}
