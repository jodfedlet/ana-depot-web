import { Outlet } from "react-router";
import { Seo } from "@/components/seo/seo";
import { AdminGate } from "@/features/admin/admin-gate";
import { localeStore, useLocaleSnapshot } from "@/i18n/locale-store";
import { I18nProvider } from "@/i18n/provider";

/** The administration's dictionary (the full one) is loaded only here, in its own chunk. */
export async function adminLoader() {
  await localeStore.ensure("admin");
  return null;
}

/**
 * Administration area: never indexed. Everything under /admin is hidden until the browser confirms the staff context (`AdminGate`: Supabase identity, then
 * `GET /api/v1/me`). That gate is a UX mechanism, not a security boundary: Spring Boot authorizes every staff request on its own.
 */
export function AdminLayout() {
  const { locale, messages } = useLocaleSnapshot();
  if (!messages.admin) return null; // the admin loader fills it before the first render
  return (
    <I18nProvider locale={locale} messages={messages.admin}>
      <Seo level={0} area="admin" />
      <AdminGate>
        <Outlet />
      </AdminGate>
    </I18nProvider>
  );
}
