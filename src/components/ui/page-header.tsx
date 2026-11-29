import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Breadcrumbs, type Crumb } from "./breadcrumbs";

/**
 * The heading band every storefront page opens with: breadcrumbs, an optional eyebrow, the page's single <h1>, a short lead and optional actions/meta.
 * A warm sand band separated from the content by a hairline, so pages share one hierarchy instead of a bare title on the canvas.
 * Server-compatible (no hooks); it receives already-translated strings.
 */
export function PageHeader({
  title,
  eyebrow,
  description,
  crumbs,
  children,
  className,
  size = "md",
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  crumbs?: Crumb[];
  /** Right-hand meta or actions (count, buttons). Stacks under the title on phones. */
  children?: ReactNode;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <header className={cn("border-b border-line bg-sand-50", className)}>
      <div className={cn("container-page", size === "md" ? "py-7 sm:py-10" : "py-6 sm:py-8")}>
        {crumbs && <Breadcrumbs items={crumbs} />}
        <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", crumbs && "mt-4 sm:mt-5")}>
          <div className="min-w-0 max-w-3xl">
            {eyebrow && <p className="text-eyebrow mb-2 text-brand-700">{eyebrow}</p>}
            <h1 className="text-h1 text-balance">{title}</h1>
            {description && <div className="text-body mt-2 max-w-2xl text-pretty text-ink-soft">{description}</div>}
          </div>
          {children && <div className="flex shrink-0 flex-wrap items-center gap-3">{children}</div>}
        </div>
      </div>
    </header>
  );
}

/** A content card: white surface, hairline border, card radius. `title` renders an h2 header row with an optional action. */
export function Panel({ title, action, children, className, bodyClassName, as: Tag = "section", id }: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: "section" | "div" | "aside";
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <Tag aria-labelledby={title && headingId ? headingId : undefined} className={cn("rounded-card border border-line bg-surface shadow-card", className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id={headingId} className="text-h3">{title}</h2>
          {action}
        </div>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </Tag>
  );
}
