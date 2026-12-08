import { useParams } from "react-router";
import { CategoryEditor } from "@/features/admin/categories/category-views";
import { Seo } from "@/components/seo/seo";

export function Component() {
  const id = useParams().id ?? "";
  return (
    <>
      <Seo area="admin" title="Catégorie / Kategori" />
      <CategoryEditor key={id} id={id} />
    </>
  );
}
