import { JoinTeam } from "@/features/account/join-team";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <h1 className="text-h1 mb-6">{t("adminTeam.join.title")}</h1>
      <JoinTeam />
    </>
  );
}
