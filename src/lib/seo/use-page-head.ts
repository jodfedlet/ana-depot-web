"use client";

import { useEffect } from "react";
import type { PageHead } from "./head-tags";

/**
 * Applies a `PageHead` to the document while the component is mounted. Tags Next.js rendered are updated in place and restored afterwards (never removed:
 * React owns those nodes); tags that did not exist are added and removed again.
 */
export function usePageHead(head: PageHead | null): void {
  const serialized = head ? JSON.stringify(head) : null;
  useEffect(() => {
    if (serialized === null) return;
    const { title, tags } = JSON.parse(serialized) as PageHead;
    const undo: (() => void)[] = [];
    if (title !== undefined) {
      const before = document.title;
      document.title = title;
      // restored only if nobody (the next page's own metadata) has changed it since
      undo.push(() => { if (document.title === title) document.title = before; });
    }
    for (const { tag, selector, attrs, text } of tags) {
      const existing = selector ? document.head.querySelector(selector) : null;
      if (existing) {
        const before = Object.keys(attrs).map((name) => [name, existing.getAttribute(name)] as const);
        for (const [name, value] of Object.entries(attrs)) existing.setAttribute(name, value);
        undo.push(() => before.forEach(([name, value]) => { if (value !== null && existing.getAttribute(name) === attrs[name]) existing.setAttribute(name, value); }));
        continue;
      }
      const element = document.createElement(tag);
      for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
      if (text !== undefined) element.textContent = text;
      document.head.appendChild(element);
      undo.push(() => element.remove());
    }
    return () => undo.reverse().forEach((restore) => restore());
  }, [serialized]);
}
