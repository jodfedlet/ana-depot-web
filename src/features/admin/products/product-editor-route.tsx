"use client";

import { useRouteParam } from "@/lib/routing/use-route-param";
import { ProductEditor } from "./product-form";

export function ProductEditorRoute() {
  const id = useRouteParam();
  return <ProductEditor id={id} />;
}
