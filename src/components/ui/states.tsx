
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "@/i18n/provider";
import { cn } from "@/lib/cn";
import { Button } from "./button";

export function EmptyState({
  icon,
  title,
  description,
  children,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto flex max-w-xl flex-col items-center px-4 py-12 text-center sm:py-16", className)}>
      {icon && <div className="mb-5 grid h-16 w-14 place-items-center rounded-b-control rounded-t-full bg-sand-100 text-brand-700 [&_svg]:size-7">{icon}</div>}
      <h2 className="text-h2">{title}</h2>
      {description && <div className="text-body mt-2 max-w-md text-pretty text-ink-soft">{description}</div>}
      {children && <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{children}</div>}
    </div>
  );
}

/** `details` = short diagnostic facts (error code, reference): small, selectable, never the backend's raw text. */
export function ErrorState({ title, message, onRetry, className, details }: { title?: string; message?: string; onRetry?: () => void; className?: string; details?: string[] }) {
  const t = useT();
  return (
    <div role="alert" className={cn("mx-auto flex max-w-lg flex-col items-center rounded-card border border-line border-t-danger-fg border-t-3 bg-surface px-6 py-10 text-center sm:py-12", className)}>
      <div className="mb-4 grid size-12 place-items-center rounded-full bg-danger-bg text-danger-fg">
        <TriangleAlert aria-hidden className="size-6" />
      </div>
      <h2 className="text-h2">{title ?? t("errorPage.title")}</h2>
      <p className="text-body mt-2 text-ink-soft">{message ?? t("errorPage.text")}</p>
      {details && details.length > 0 && (
        <p data-testid="error-details" className="text-caption mt-3 select-all text-ink-muted" translate="no">{details.join(" · ")}</p>
      )}
      {onRetry && (
        <Button className="mt-6" onClick={onRetry}>
          {t("common.tryAgain")}
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton", className)} />;
}
