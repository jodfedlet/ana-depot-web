"use client";

import { useEffect, useState } from "react";
import { getMe } from "@/lib/api/public";
import { canSeeAdminEntry } from "./authorization";
import { useSession } from "./use-session";

/**
 * Should the storefront OFFER the link to the administration to this visitor? True only for a confirmed signed-in session whose backend profile (`GET /api/v1/me`) says
 * team member (or "second factor pending"). Guests cause no request at all. This decides what to show and nothing else: `/admin` is gated on the server for everybody,
 * and the backend authorizes every admin call; hiding the link from customers is a courtesy, never the protection. One answer per signed-in user per page load.
 */
let remembered: { userId: string; answer: Promise<boolean> } | null = null;

function lookup(userId: string): Promise<boolean> {
  if (remembered?.userId !== userId) {
    const entry = { userId, answer: getMe().then((me) => canSeeAdminEntry(me), () => { if (remembered === entry) remembered = null; return false; }) };
    remembered = entry;
  }
  return remembered.answer;
}

export function useAdminEntry(): boolean {
  const { status, session } = useSession();
  const userId = status === "signed_in" ? (session?.id ?? null) : null;
  const [answer, setAnswer] = useState<{ userId: string; visible: boolean } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void lookup(userId).then((visible) => { if (live) setAnswer({ userId, visible }); });
    return () => { live = false; };
  }, [userId]);
  return userId !== null && answer?.userId === userId && answer.visible;
}
