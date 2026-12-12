
import { useId, type ComponentProps, type ReactNode } from "react";
import { useT } from "@/i18n/provider";
import { cn } from "@/lib/cn";

export const control =
  "w-full min-h-11 rounded-control border bg-surface px-3 text-body text-ink transition-[border-color,box-shadow] placeholder:text-ink-muted " +
  "hover:border-ink-muted focus-visible:border-brand-700 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand-600/20 " +
  "read-only:bg-sand-50 disabled:bg-sand-50 disabled:text-ink-muted";

interface FieldShellProps {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  /** Shows a visible "*" after the label (and `aria-required` on the control): the field must be filled. */
  requiredMark?: boolean;
  className?: string;
}

export function Shell({
  id,
  label,
  hint,
  error,
  optional,
  requiredMark,
  className,
  children,
}: FieldShellProps & { id: string; children: ReactNode }) {
  const t = useT();
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-label font-semibold text-ink">{label}{requiredMark && <span aria-hidden="true" className="ml-0.5 text-danger-fg">*</span>}</label>
        {optional && <span id={`${id}-optional`} className="text-caption text-ink-muted">{t("common.optional")}</span>}
      </div>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-caption mt-1.5 text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-caption mt-1.5 font-medium text-danger-fg">
          {error}
        </p>
      )}
    </div>
  );
}

export const describedBy = (id: string, hint?: string, error?: string, optional?: boolean) =>
  [optional && `${id}-optional`, error ? `${id}-error` : hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;

export function TextField({
  label,
  hint,
  error,
  optional,
  requiredMark,
  className,
  id: idProp,
  ...props
}: FieldShellProps & Omit<ComponentProps<"input">, "className">) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <Shell {...{ id, label, hint, error, optional, requiredMark, className }}>
      <input
        id={id}
        aria-required={requiredMark || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error, optional)}
        className={cn(control, error ? "border-danger-fg" : "border-line-strong")}
        {...props}
      />
    </Shell>
  );
}

export function SelectField({
  label,
  hint,
  error,
  optional,
  requiredMark,
  className,
  children,
  ...props
}: FieldShellProps & Omit<ComponentProps<"select">, "className">) {
  const id = useId();
  return (
    <Shell {...{ id, label, hint, error, optional, requiredMark, className }}>
      <select
        id={id}
        aria-required={requiredMark || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error, optional)}
        className={cn(control, error ? "border-danger-fg" : "border-line-strong")}
        {...props}
      >
        {children}
      </select>
    </Shell>
  );
}

export function Checkbox({
  label,
  description,
  className,
  ...props
}: { label: ReactNode; description?: string; className?: string } & Omit<ComponentProps<"input">, "type" | "className">) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 cursor-pointer rounded border-line-strong accent-brand-700"
        {...props}
      />
      <label htmlFor={id} className="text-label cursor-pointer text-ink">
        {label}
        {description && <span className="text-caption mt-0.5 block font-normal text-ink-muted">{description}</span>}
      </label>
    </div>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  optional,
  requiredMark,
  className,
  rows = 3,
  ...props
}: FieldShellProps & Omit<ComponentProps<"textarea">, "className">) {
  const id = useId();
  return (
    <Shell {...{ id, label, hint, error, optional, requiredMark, className }}>
      <textarea
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error, optional)}
        className={cn(control, "min-h-0 py-2.5 leading-relaxed", error ? "border-danger-fg" : "border-line-strong")}
        {...props}
      />
    </Shell>
  );
}
