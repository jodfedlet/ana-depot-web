import { toDeliveryInfo } from "./map-checkout";
import { getDelivery } from "./public";
import { useApiResource } from "./use-resource";

/** Where the store delivers, asked once and shared by the pages that mention delivery. A failed call claims nothing. */
export function useDeliveryInfo() {
  const res = useApiResource("store-delivery", async (signal) => toDeliveryInfo(await getDelivery({ signal })));
  return { info: res.data, loading: res.loading, error: res.error, reload: res.reload };
}
