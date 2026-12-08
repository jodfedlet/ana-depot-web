import { Seo } from "@/components/seo/seo";
import { EmbedCatalog } from "@/features/embed/catalog";

export function Component() {
  return (
    <>
      <Seo title="Ana Dépôt" absoluteTitle noindex nofollow />
      <EmbedCatalog />
    </>
  );
}
