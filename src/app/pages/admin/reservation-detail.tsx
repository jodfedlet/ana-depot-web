import { useParams } from "react-router";
import { ReservationDetail } from "@/features/admin/reservation-detail";
import { Seo } from "@/components/seo/seo";

export function Component() {
  const reference = useParams().reference ?? "";
  return (
    <>
      <Seo area="admin" title="Réservation / Rezèvasyon" />
      <ReservationDetail key={reference} reference={reference} />
    </>
  );
}
