"use client";

import { useRouteParam } from "@/lib/routing/use-route-param";
import { CategoryEditor } from "./category-views";

export function CategoryEditorRoute() {
  const id = useRouteParam();
  return <CategoryEditor id={id} />;
}
