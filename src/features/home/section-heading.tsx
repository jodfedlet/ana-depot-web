import { ArrowRight } from "lucide-react";
import { Link } from "@/components/navigation/link";
import { cn } from "@/lib/cn";

/** An editorial section title: an optional kicker, the serif heading and, on the right, where the rest is. */
export function SectionHeading({ id, title, kicker, description, link, className }: { id?: string; title: string; kicker?: string; description?: string; link?: { label: string; href: string }; className?: string }) {
  return (
    <div className={cn("mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-2 sm:mb-10", className)}>
      <div className="min-w-0">
        {kicker && <p className="text-kicker mb-2.5 text-accent-700">{kicker}</p>}
        <h2 id={id} className="text-h1 text-balance">{title}</h2>
        {description && <p className="text-body mt-2 max-w-xl text-ink-soft">{description}</p>}
      </div>
      {link && (
        <Link href={link.href} className="text-label group inline-flex min-h-11 shrink-0 items-center gap-1.5 font-semibold underline decoration-line-strong decoration-2 underline-offset-8 hover:decoration-ink">
          {link.label}<ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-1" />
        </Link>
      )}
    </div>
  );
}
