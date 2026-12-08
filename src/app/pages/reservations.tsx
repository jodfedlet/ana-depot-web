import { Seo } from "@/components/seo/seo";
import { LookupForm } from "@/features/reservations/track-views";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <div className="container-page py-10 sm:py-14">
      <Seo title={t("track.lookup.title")} noindex />
      <LookupForm />
    </div>
  );
}
