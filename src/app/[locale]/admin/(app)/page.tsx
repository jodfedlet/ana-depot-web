import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";

/**
 * `/admin` is the administration's entry point. The client-side display gate in `(app)/layout.tsx` controls access to the shell; the dashboard itself lives at `/admin/dashboard`.
 */
export default async function AdminEntryPage({ params }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  redirect(`/${locale}/admin/dashboard`);
}
