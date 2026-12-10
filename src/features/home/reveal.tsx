import { type ReactNode, useLayoutEffect, useRef } from "react";

/**
 * A scroll-triggered entrance (styles in globals.css, only under `prefers-reduced-motion: no-preference`). Content is visible by default: it is hidden
 * only when it is still below the screen at mount and the browser can tell us when it arrives, so nothing the visitor sees ever disappears.
 */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.reveal = "hidden";
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) show(); }, { rootMargin: "0px 0px -6% 0px" });
    const show = () => { el.dataset.reveal = "shown"; observer.disconnect(); };
    observer.observe(el);
    el.addEventListener("focusin", show); // keyboard users never land on something invisible
    return () => { observer.disconnect(); el.removeEventListener("focusin", show); delete el.dataset.reveal; };
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
