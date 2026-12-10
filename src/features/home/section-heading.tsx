import { ArrowRight } from "lucide-react";
import { Link } from "@/components/navigation/link";
import { cn } from "@/lib/cn";

/** A section's title, set on a rule: the page is organized by lines and space, not by boxes. */
export function SectionHeading({ id, title, description, link, className }: { id?: string; title: string; description?: string; link?: { label: string; href: string }; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-1 border-b border-line-strong pb-3 sm:mb-8 sm:pb-4", className)}>
      <div className="min-w-0">
        <h2 id={id} className="text-h1">{title}</h2>
        {description && <p className="text-body mt-1.5 max-w-xl text-ink-soft">{description}</p>}
      </div>
      {link && (
        <Link href={link.href} className="text-label group -mb-2 inline-flex min-h-11 shrink-0 items-center gap-1.5 font-semibold text-brand-700 underline-offset-8 hover:underline">
          {link.label}<ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-1" />
        </Link>
      )}
    </div>
  );
}
