import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";

/** Compatibility address. Configuration lives in store settings; this route is not in the sidebar. */
export default async function PaymentMethodsPage({ params }: PageProps<"/[locale]/admin/payment-methods">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  redirect(`/${locale}/admin/settings#payment-methods`);
}
