import { cn } from "@/lib/cn";
import { EDITORIAL } from "./editorial";

/** A decorative editorial photograph filling its (positioned, sized) box. The text beside it says everything, so it has no alternative text. */
export function EditorialPhoto({ name, sizes, eager = false, className }: { name: keyof typeof EDITORIAL; sizes: string; eager?: boolean; className?: string }) {
  return <img {...EDITORIAL[name]} sizes={sizes} alt="" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" className={cn("absolute inset-0 size-full object-cover", className)} />;
}
