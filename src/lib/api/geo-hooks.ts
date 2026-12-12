import { useQuery } from "@tanstack/react-query";
import type { HaitiDivisions } from "../geo/haiti";
import type { HaitiDivisionsDto } from "./dto";
import { ApiError } from "./http";
import { getHaitiDivisions } from "./public";

/**
 * The answer as the screens use it, or an error: an empty or malformed hierarchy is NOT shown as a short list of places (a customer would then be unable to find theirs
 * without knowing why). Nothing is filled in.
 */
export function toHaitiDivisions(dto: HaitiDivisionsDto): HaitiDivisions {
  const ok = dto && Array.isArray(dto.departments) && dto.departments.length > 0 &&
    dto.departments.every((d) => d.id && d.name && Array.isArray(d.communes) && d.communes.length > 0 && d.communes.every((c) => c.id && c.name && Array.isArray(c.sections)));
  if (!ok) throw new ApiError({ status: 200, code: "invalid_response" });
  return { departments: dto.departments, source: dto.source };
}

/**
 * Haiti's departments, communes and sections, asked once per visit and only when needed (`enabled`): reference data that does not change while the page is open,
 * so it is kept for the whole visit (and the HTTP cache keeps it a day). A failure is shown with a retry, never replaced by invented places.
 */
export function useHaitiDivisions(enabled: boolean) {
  const query = useQuery({
    queryKey: ["api", "geo:haiti"],
    queryFn: async ({ signal }) => toHaitiDivisions(await getHaitiDivisions({ signal })),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return {
    divisions: query.data,
    loading: enabled && query.isPending && query.fetchStatus !== "idle",
    error: enabled && query.isError && !query.isFetching ? query.error : undefined,
    reload: () => void query.refetch(),
  };
}
