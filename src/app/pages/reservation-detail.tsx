import { useParams } from "react-router";
import { Seo } from "@/components/seo/seo";
import { CustomerReservationDetail } from "@/features/reservations/track-views";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  const reference = useParams().reference ?? "";
  return (
    <div className="container-page max-w-5xl py-8 sm:py-12">
      <Seo title={t("track.lookup.title")} noindex />
      <CustomerReservationDetail key={reference} reference={reference} />
    </div>
  );
}
