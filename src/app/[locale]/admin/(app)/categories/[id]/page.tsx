import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/states";
import { CategoryEditorRoute } from "@/features/admin/categories/category-editor-route";
import { locales } from "@/i18n/config";

/** One placeholder slug per language so the route has a prerendered shell; real slugs render on demand. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale, id: "category" }));
}

export const metadata: Metadata = { title: "Catégorie / Kategori" };

export default function EditCategoryPage() {
  return <Suspense fallback={<Skeleton className="h-96 w-full" />}><CategoryEditorRoute /></Suspense>;
}
