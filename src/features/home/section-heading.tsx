import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * A home shelf's title: an optional kicker, the serif heading, an optional line, and on the right the way to the rest as a real button (44px; on phones the shelf repeats it, full width, under its products), so "see
 * everything" is never a small text link a shopper has to look for.
 */
export function SectionHeading({ id, title, kicker, description, link, tone = "default", className }: { id?: string; title: string; kicker?: string; description?: string; link?: { label: string; href: string }; tone?: "default" | "deep"; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 sm:mb-8", className)}>
      <div className="min-w-0">
        {kicker && <p className={cn("text-kicker mb-2", tone === "deep" ? "text-ochre-300" : "text-accent-700")}>{kicker}</p>}
        <h2 id={id} className={cn("text-h2 text-balance sm:text-[2.25rem]", tone === "deep" && "text-white")}>{title}</h2>
        {description && <p className={cn("text-body mt-1.5 max-w-xl", tone === "deep" ? "text-brand-100" : "text-ink-soft")}>{description}</p>}
      </div>
      {link && (
        <ButtonLink href={link.href} variant={tone === "deep" ? "inverse" : "outline"} className="shrink-0 max-sm:hidden">
          {link.label}<ArrowRight aria-hidden className="size-4" />
        </ButtonLink>
      )}
    </div>
  );
}
