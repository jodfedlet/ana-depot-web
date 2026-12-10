import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Breadcrumbs, type Crumb } from "./breadcrumbs";

/**
 * How every inner storefront page opens: breadcrumbs, the page's single <h1> set large, a short lead and optional meta/actions on the title's baseline,
 * closed by one ink rule. No tinted band and no card: the rule is the structure. Server-compatible (no hooks); it receives already-translated strings.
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
    <header className={cn("container-page", size === "md" ? "pt-5 sm:pt-8" : "pt-4 sm:pt-6", className)}>
      {crumbs && <Breadcrumbs items={crumbs} />}
      <div className={cn("flex flex-col gap-3 border-b border-ink pb-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8 sm:pb-5", crumbs && "mt-4 sm:mt-6")}>
        <div className="min-w-0 max-w-3xl">
          {eyebrow && <p className="text-eyebrow mb-2 text-ink-muted">{eyebrow}</p>}
          <h1 className="text-h1 text-balance break-words">{title}</h1>
          {description && <div className="text-body mt-2 max-w-2xl text-pretty text-ink-soft">{description}</div>}
        </div>
        {children && <div className="flex shrink-0 flex-wrap items-center gap-3">{children}</div>}
      </div>
    </header>
  );
}

/** A white sheet with an optional titled head. `title` renders an h2 row with an optional action. */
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
    <Tag aria-labelledby={title && headingId ? headingId : undefined} className={cn("rounded-card border border-line bg-surface", className)}>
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
