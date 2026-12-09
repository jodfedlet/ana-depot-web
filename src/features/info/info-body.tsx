
import { Alert } from "@/components/ui/alert";
import { ApiErrorState } from "@/components/ui/api-error";
import { Skeleton } from "@/components/ui/states";
import { type InfoPageSlug, infoPages } from "@/config/site";
import { PickupInfo } from "@/features/reservations/shared";
import { Link } from "@/components/navigation/link";
import { useLText, useT } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/types";
import { useCardOffered } from "@/lib/api/payment-capabilities";
import { usePickupView } from "@/lib/api/pickup-hooks";

const ARTICLES = {
  terms: ["s1", "s2", "s3", "s4", "s5", "s6"],
  privacy: ["s1", "s2", "s3", "s4", "s5"],
  returns: ["s1", "s2", "s3", "s4"],
  reservation: ["s1", "s2", "s3", "s4", "s5"],
  cookies: ["s1", "s2", "s3", "s4"],
} as const;
type ArticleId = keyof typeof ARTICLES;

/** Live store contact when the settings exist. Otherwise the in-app contact page. No invented address or phone. */
function StoreContact() {
  const t = useT();
  const { view, loading, error, reload } = usePickupView();
  if (error != null) return <ApiErrorState error={error} onRetry={reload} />;
  if (loading || !view) return <div role="status" aria-label={t("common.loading")}><Skeleton className="h-24 w-full" /></div>;
  if (view.status !== "available") {
    return (
      <section aria-labelledby="legal-contact" className="mt-8 rounded-card border border-line bg-sand-50 p-5">
        <h2 id="legal-contact" className="text-h3">{t("legal.contactTitle")}</h2>
        <p className="text-label mt-3 font-normal text-ink-soft">
          {t("legal.contactMissing")}{" "}
          <Link href="/info/contact" className="font-semibold text-brand-700 underline underline-offset-2">{t("legal.contactLink")}</Link>
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby="legal-contact" className="mt-8 rounded-card border border-line bg-sand-50 p-5">
      <h2 id="legal-contact" className="text-h3">{t("legal.contactTitle")}</h2>
      <div className="mt-3"><PickupInfo location={view.location} instructions={view.instructions} /></div>
    </section>
  );
}

function PolicyArticle({ article }: { article: ArticleId }) {
  const t = useT();
  const cardOffered = useCardOffered();
  const showCard = cardOffered && (article === "terms" || article === "returns" || article === "reservation");
  return (
    <article className="mt-6 space-y-6">
      <p className="text-caption rounded-control border border-line bg-sand-50 px-3 py-2 text-ink-soft">{t("legal.draftNote")}</p>
      <p className="text-body text-ink-soft">{t(`legal.${article}.lead` as MessageKey)}</p>
      {ARTICLES[article].map((id) => (
        <section key={id}>
          <h2 className="text-h3">{t(`legal.${article}.${id}h` as MessageKey)}</h2>
          <p className="text-body mt-2 text-ink-soft">{t(`legal.${article}.${id}p` as MessageKey)}</p>
        </section>
      ))}
      {showCard && <p className="text-body text-ink-soft">{t("legal.cardLine")}</p>}
      <StoreContact />
    </article>
  );
}

/** Info page content. Policy pages are complete drafts. Pickup and contact show the live store settings. */
export function InfoBody({ slug }: { slug: InfoPageSlug }) {
  const page = infoPages[slug];
  const t = useT();
  const lt = useLText();
  const cardOffered = useCardOffered();
  const { view, loading, error, reload } = usePickupView();

  if (page.kind === "how") {
    return (
      <div className="mt-6">
        <h2 className="text-h2">{t("info.howSteps.title")}</h2>
        <ol className="mt-5 space-y-3">
          {[t("info.howSteps.s1"), t("info.howSteps.s2"), t("info.howSteps.s3"), t("info.howSteps.s4"), t(cardOffered ? "info.howSteps.s5Both" : "info.howSteps.s5")].map((step, i) => (
            <li key={i} className="flex gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-5">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-700 font-display text-base text-white">{i + 1}</span>
              <p className="text-body pt-1 text-ink-soft">{step}</p>
            </li>
          ))}
        </ol>
        <Alert tone="info" className="mt-6">{t(cardOffered ? "info.howSteps.paymentsBoth" : "info.howSteps.payments")}</Alert>
        <p className="text-label mt-4 font-normal text-ink-soft">{t("info.howSteps.expiry")}</p>
        <p className="text-label mt-2 font-normal text-ink-soft">{t("info.howSteps.pricing")}</p>
      </div>
    );
  }

  if (page.kind === "policy") return <PolicyArticle article={page.article} />;

  if (error != null) return <div className="mt-6"><ApiErrorState error={error} onRetry={reload} /></div>;
  if (loading || !view) return <div className="mt-6" role="status" aria-label={t("common.loading")}><Skeleton className="h-48 w-full" /></div>;
  const loc = view.location;
  const instructions = view.instructions;
  return (
    <div className="mt-6 space-y-6">
      <p className="text-body text-ink-soft">{t(cardOffered ? "info.howSteps.paymentsBoth" : "info.howSteps.payments")} {t("info.howSteps.expiry")}</p>
      {view.status === "disabled" && <Alert tone="warning">{lt(view.message) || t("pickup.unavailableDefault")}</Alert>}
      {view.status === "not_configured" && !loc?.addressLine && <Alert tone="info" title={t("pickup.notConfiguredTitle")}>{t("pickup.notConfiguredText")}</Alert>}
      {loc?.addressLine && instructions && (
        <div className="rounded-card border border-line bg-surface p-5 shadow-card">
          <h2 className="text-h3 mb-3">{t("info.pickupLive")}</h2>
          <PickupInfo location={loc} instructions={instructions} />
        </div>
      )}
      {slug === "contact" && !loc?.addressLine && (
        <p className="text-label font-normal text-ink-soft">{t("legal.contactMissing")}</p>
      )}
    </div>
  );
}
