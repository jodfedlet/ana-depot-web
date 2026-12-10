import { useT } from "@/i18n/provider";
import { useCardOffered } from "@/lib/api/payment-capabilities";
import { cn } from "@/lib/cn";

/**
 * Order, the store confirms, then pay and collect: the store's real way of selling, set as an order slip. It is the picture of the home page: no staged goods,
 * only what actually happens. `slip` stands beside the headline; `strip` lies across the foot of a hero made of photographs.
 */
export function Steps({ layout }: { layout: "slip" | "strip" }) {
  const t = useT();
  const cardOffered = useCardOffered();
  const items = [
    { title: t("home.strip.reserveTitle"), text: t("home.strip.reserveText") },
    { title: t("home.strip.confirmTitle"), text: t("home.strip.confirmText") },
    { title: t("home.strip.payTitle"), text: t(cardOffered ? "home.strip.payTextCard" : "home.strip.payText") },
  ];
  const slip = layout === "slip";
  return (
    <section aria-labelledby="steps-title" className={slip ? "text-ink" : "container-page relative z-20 -mt-8"}>
      <h2 id="steps-title" className="sr-only">{t("home.strip.label")}</h2>
      <ol aria-label={t("home.strip.label")} className={cn("grid divide-y-2 divide-dashed divide-line-strong rounded-card bg-surface", slip ? "shadow-float lg:rotate-1" : "shadow-raised md:grid-cols-3 md:divide-x-2 md:divide-y-0")}>
        {items.map(({ title, text }, i) => (
          <li key={title} className={cn("flex gap-4 p-5", slip ? "sm:p-6" : "lg:px-7 lg:py-6")}>
            <span aria-hidden className={cn("text-figure grid size-10 shrink-0 place-items-center rounded-t-full text-xl", i === 2 ? "bg-accent-600 text-white" : "bg-brand-100 text-brand-800")}>{i + 1}</span>
            <div className="min-w-0">
              <p className="font-display text-lg leading-tight">{title}</p>
              <p className="text-label mt-1 font-normal text-ink-soft">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
