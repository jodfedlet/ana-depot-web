import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";

/**
 * `/admin` is the administration's entry point. It sits inside the server-side staff gate (`(app)/layout.tsx`), so this line only ever runs for a verified
 * team member: anyone else was already redirected to sign in or shown the "not available" screen. The dashboard itself lives at `/admin/dashboard`.
 */
export default async function AdminEntryPage({ params }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  redirect(`/${locale}/admin/dashboard`);
}
