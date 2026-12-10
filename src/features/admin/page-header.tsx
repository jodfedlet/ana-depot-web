import type { ReactNode } from "react";

/** How every administration screen opens: the page's single <h1>, what it is for, and its main actions on the same line. */
export function AdminPageHeader({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-ink pb-4">
      <div className="min-w-0">
        <h1 className="text-h2 break-words sm:text-[2rem] sm:leading-tight">{title}</h1>
        {description && <p className="text-body mt-1 max-w-2xl text-ink-soft">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
