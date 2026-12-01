"use client";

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
    <div className={cn("mx-auto flex max-w-lg flex-col items-center rounded-panel border border-dashed border-line-strong bg-surface/60 px-6 py-12 text-center sm:py-14", className)}>
      {icon && <div className="mb-5 grid size-16 place-items-center rounded-full bg-brand-50 text-brand-700 [&_svg]:size-7">{icon}</div>}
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
    <div role="alert" className={cn("mx-auto flex max-w-lg flex-col items-center rounded-panel border border-line bg-surface px-6 py-12 text-center shadow-card sm:py-14", className)}>
      <div className="mb-5 grid size-16 place-items-center rounded-full bg-danger-bg text-danger-fg">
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
