/**
 * shadcn/ui `input`, copied from the shadcn registry (https://ui.shadcn.com/r/styles/new-york-v4/input.json), which is the registry dependency
 * `input` of the Supabase UI block `password-based-auth-nextjs` (https://supabase.com/ui/r/password-based-auth-nextjs.json).
 * Branding edits (everything else is the registry file): 48px height (`h-12`) and the `rounded-control` token; `bg-surface` instead of transparent; a hover border;
 * 16px text at every width (Ana's form-control rule: smaller text makes iOS zoom the page).
 */
import * as React from "react"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 rounded-control border border-input bg-surface px-3.5 py-1 text-base shadow-xs transition-[color,box-shadow,border-color] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground hover:border-ink-muted disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
