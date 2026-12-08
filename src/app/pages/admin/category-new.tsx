import { CategoryEditor } from "@/features/admin/categories/category-views";
import { Seo } from "@/components/seo/seo";

export function Component() {
  return (
    <>
      <Seo area="admin" title="Catégorie / Kategori" />
      <CategoryEditor />
    </>
  );
}
