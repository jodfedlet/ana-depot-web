import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { cn } from "@/lib/cn";

/**
 * The Ana Dépôt mark: the depot's arched door with a parcel waiting inside it (what a customer comes for). Decorative: the name is always written beside it.
 * `tone="light"` is for the deep brand surface.
 */
export function BrandMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "light" }) {
  const light = tone === "light";
  return (
    <svg viewBox="0 0 32 32" aria-hidden focusable="false" className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="5" className={light ? "fill-canvas" : "fill-brand-700"} />
      <path d="M7 32V15.5a9 9 0 0 1 18 0V32Z" className={light ? "fill-brand-800" : "fill-canvas"} />
      <rect x="11.5" y="22" width="9" height="10" className="fill-accent-600" />
      <path d="M15 22h2v4h-2Z" className="fill-ochre-100" />
    </svg>
  );
}

/** The wordmark: mark + name. The link's visible text is exactly "Ana Dépôt", so its accessible name can contain it (WCAG 2.5.3 Label in Name). */
export function Wordmark({ className, href = "/", tone = "brand", size = "md" }: { className?: string; href?: string; tone?: "brand" | "light"; size?: "md" | "lg" }) {
  const t = useT();
  return (
    <Link href={href} aria-label={t("nav.homeLink")} className={cn("inline-flex min-h-11 items-center gap-2.5", className)}>
      <BrandMark tone={tone} className={size === "lg" ? "size-11" : "size-8"} />
      <span className={cn("whitespace-nowrap font-display font-semibold leading-none tracking-[-0.015em]", size === "lg" ? "text-[2.125rem]" : "text-[1.5rem]", tone === "light" ? "text-white" : "text-ink")}>Ana Dépôt</span>
    </Link>
  );
}
