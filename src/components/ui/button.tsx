import { Loader2 } from "lucide-react";
import { Link } from "@/components/navigation/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** `inverse` / `inverseGhost` are for the deep brand surface. `ink` is the near-black control of the store header. */
type Variant = "primary" | "secondary" | "outline" | "ghost" | "accent" | "danger" | "ink" | "inverse" | "inverseGhost";
/** `card`: 44px tall like `md`, with tighter padding and text on phones (two product cards per row). */
type Size = "sm" | "md" | "lg" | "card";

const variants: Record<Variant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-900",
  secondary: "bg-sand-100 text-ink hover:bg-sand-200",
  outline: "border border-ink/25 bg-surface text-ink hover:border-ink",
  ghost: "text-ink hover:bg-sand-100",
  accent: "bg-accent-600 text-white hover:bg-accent-700",
  danger: "border border-danger-fg/45 bg-surface text-danger-fg hover:border-danger-fg hover:bg-danger-bg",
  ink: "bg-ink text-white hover:bg-brand-800",
  inverse: "bg-surface text-brand-900 hover:bg-brand-50",
  inverseGhost: "text-white ring-1 ring-inset ring-white/40 hover:bg-white/10",
};
const sizes: Record<Size, string> = {
  sm: "min-h-9 px-3 text-label",
  md: "min-h-11 px-5 text-label", // 44px touch target
  lg: "min-h-13 px-6 text-[0.9375rem]",
  card: "min-h-11 px-2 text-[0.8125rem] leading-tight sm:px-4 sm:text-label",
};

export function buttonClasses({ variant = "primary", size = "md", full = false }: { variant?: Variant; size?: Size; full?: boolean } = {}) {
  return cn(
    "inline-flex select-none items-center justify-center gap-2 rounded-control text-center font-semibold transition-[color,background-color,border-color,transform] active:translate-y-px",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45",
    variants[variant],
    sizes[size],
    full && "w-full",
  );
}

interface StyleProps {
  variant?: Variant;
  size?: Size;
  full?: boolean;
}

export function Button({
  variant,
  size,
  full,
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ComponentProps<"button"> & StyleProps & { loading?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonClasses({ variant, size, full }), className)}
      {...props}
    >
      {loading && <Loader2 aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  full,
  className,
  ...props
}: ComponentProps<typeof Link> & StyleProps) {
  return <Link className={cn(buttonClasses({ variant, size, full }), className)} {...props} />;
}
