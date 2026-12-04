import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/states";
import { ProductEditorRoute } from "@/features/admin/products/product-editor-route";
import { locales } from "@/i18n/config";

/** One placeholder id per language so the route has a prerendered shell; real ids render on demand. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale, id: "p-001" }));
}

export const metadata: Metadata = { title: "Produit / Pwodwi" };

export default function EditProductPage() {
  return <Suspense fallback={<Skeleton className="h-96 w-full" />}><ProductEditorRoute /></Suspense>;
}
