import { type LoaderFunctionArgs, Outlet, useLoaderData } from "react-router";
import { Seo } from "@/components/seo/seo";
import { AdminGate } from "@/features/admin/admin-gate";
import { type Locale, isLocale } from "@/i18n/config";
import { loadMessages } from "@/i18n/dictionaries";
import { I18nProvider } from "@/i18n/provider";
import type { Messages } from "@/i18n/types";

/** The administration's dictionary (the full one) is loaded only here, in its own chunk. */
export async function adminLoader({ params }: LoaderFunctionArgs): Promise<{ locale: Locale; messages: Messages }> {
  const locale = isLocale(params.locale) ? params.locale : "fr";
  return { locale, messages: await loadMessages(locale) };
}

/**
 * Administration area: never indexed. Everything under /admin is hidden until the browser confirms the staff context (`AdminGate`: Supabase identity, then
 * `GET /api/v1/me`). That gate is a UX mechanism, not a security boundary: Spring Boot authorizes every staff request on its own.
 */
export function AdminLayout() {
  const { locale, messages } = useLoaderData<typeof adminLoader>();
  return (
    <I18nProvider locale={locale} messages={messages}>
      <Seo level={0} area="admin" />
      <AdminGate locale={locale}>
        <Outlet />
      </AdminGate>
    </I18nProvider>
  );
}
