import { useParams } from "react-router";
import { Seo } from "@/components/seo/seo";
import { ConfirmationView } from "@/features/reservations/confirmation-view";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  const reference = (useParams().reference ?? "").toUpperCase();
  return (
    <div className="container-page max-w-4xl py-8 sm:py-12">
      <Seo title={t("reserve.title")} noindex />
      <ConfirmationView reference={reference} />
    </div>
  );
}
