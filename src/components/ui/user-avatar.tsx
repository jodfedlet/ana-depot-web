"use client";

import { User } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";

/** Up to two initials of a display name (letters only), or null. */
export function initialsOf(name: string | null | undefined): string | null {
  const parts = (name ?? "").split(/\s+/).map((p) => Array.from(p.replace(/[^\p{L}]/gu, ""))[0]).filter(Boolean);
  if (parts.length === 0) return null;
  return (parts.length === 1 ? parts[0] : parts[0] + parts[parts.length - 1]).toUpperCase();
}

/**
 * The signed-in person's picture when the backend returned one (an https URL on a host the API allows), else their initials, else a neutral icon. Decorative: the name is always
 * written next to it. A picture that fails to load falls back to the initials, so a blocked or expired provider link never leaves a broken image.
 */
export function UserAvatar({ name, src, className }: { name?: string | null; src?: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const initials = initialsOf(name);
  const box = cn("grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-100 text-[0.75rem] font-semibold text-brand-800", className);
  if (src && failed !== src) {
    // eslint-disable-next-line @next/next/no-img-element -- a provider-hosted avatar: no resizing pipeline, and referrer is withheld
    return <span className={box}><img src={src} alt="" width={28} height={28} referrerPolicy="no-referrer" loading="lazy" decoding="async" className="size-full object-cover" onError={() => setFailed(src)} /></span>;
  }
  return <span aria-hidden className={box}>{initials ?? <User className="size-4" />}</span>;
}
